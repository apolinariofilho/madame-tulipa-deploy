import {restorePortableSettings} from '../apps/api/portable-settings.js';
// Restore only into a NEW, EMPTY database. Never overwrites an existing installation.
import 'dotenv/config';
import pg from 'pg';
import {readFile,unlink} from 'node:fs/promises';
import {readSnapshot,verifySnapshot,migrationManifest,TABLES} from '../apps/api/snapshot.js';
const [file,keyFile]=process.argv.slice(2);
if(!file||!keyFile||!process.env.RESTORE_DATABASE_URL)throw Error('Use RESTORE_DATABASE_URL para um banco novo e npm run restore:database -- arquivo.mtbackup recovery.key');
const key=await readFile(keyFile);await verifySnapshot(file,key);
const client=new pg.Client({connectionString:process.env.RESTORE_DATABASE_URL});await client.connect();let settingsWritten=false;const settingsPath=process.env.RESTORE_CONFIG_PATH;
try{
 const existing=await client.query("SELECT 1 FROM information_schema.tables WHERE table_schema IN('identity','crm','attendance','messaging','integration','ops') LIMIT 1");if(existing.rowCount)throw Error('O destino deve ser um banco novo e vazio.');
 await client.query('BEGIN');let expected:any=null;let applied:any[]=[];let portable:any=null;const migrations=await migrationManifest();
 for await(const record of readSnapshot(file,key)){
  if(record.kind==='manifest'){
   if(!Array.isArray(record.migrations)||!record.migrations.length||JSON.stringify(record.migrations)!==JSON.stringify(migrations.slice(0,record.migrations.length)))throw Error('Use uma versão compatível do código registrada no backup.');
   applied=record.migrations;for(const m of applied)await client.query(await readFile(new URL('./'+m.name,import.meta.url),'utf8'));
   await client.query('SET CONSTRAINTS ALL DEFERRED');if(applied.some(m=>m.name==='015_default_agent.sql'))await client.query('DELETE FROM ops.ai_agents');if(applied.some(m=>m.name==='004_pipeline_columns.sql'))await client.query('DELETE FROM crm.pipeline_columns');if(applied.some(m=>m.name==='019_post_sales.sql'))await client.query('DELETE FROM ops.post_sale_settings');if(applied.some(m=>m.name==='005_settings.sql'))await client.query('DELETE FROM ops.ai_preferences');
  }else if(record.kind==='settings'){portable=record.data;}else if(record.kind==='row'){
   if(!TABLES.includes(record.table))throw Error('Tabela inválida.');
   // Session/reset state is intentionally not resurrected.
   if(['identity.sessions','identity.login_attempts'].includes(record.table))continue;
   if(record.table==='crm.pipeline_columns')await client.query('INSERT INTO crm.pipeline_columns SELECT (json_populate_record(NULL::crm.pipeline_columns,$1::json)).* ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,stage=EXCLUDED.stage,position=EXCLUDED.position,deleted_at=EXCLUDED.deleted_at,created_at=EXCLUDED.created_at',[record.data]);
   else await client.query(`INSERT INTO ${record.table} SELECT (json_populate_record(NULL::${record.table},$1::json)).*`,[record.data]);
  }else if(record.kind==='complete')expected=record.counts;
 }
 if(!expected)throw Error('Arquivo incompleto.');
 await client.query("UPDATE integration.jobs SET state='cancelled',lease_token=NULL WHERE state IN('pending','running')");
 await client.query("UPDATE integration.outbox SET state='uncertain' WHERE state='pending'");
 if(applied.some(m=>m.name==='016_commercial_requests.sql'))await client.query("UPDATE crm.commercial_requests SET dispatch_state='uncertain' WHERE dispatch_state='pending'");
 await client.query("UPDATE ops.backup_runs SET status='metadata-restored',verified_at=NULL");
 for(const table of TABLES){if(!(table in expected)||['identity.sessions','identity.login_attempts'].includes(table))continue;const n=Number((await client.query(`SELECT count(*) n FROM ${table}`)).rows[0].n);if(n!==expected[table])throw Error('Contagem divergente: '+table);}
 await client.query('CREATE TABLE IF NOT EXISTS public.schema_migrations(version text PRIMARY KEY,applied_at timestamptz NOT NULL DEFAULT now())');for(const m of applied)await client.query('INSERT INTO public.schema_migrations(version) VALUES($1)',[m.name.slice(0,3)]);
 if(portable){if(!settingsPath)throw Error('Defina RESTORE_CONFIG_PATH para um arquivo privado novo; o backup inclui configurações e credenciais.');await restorePortableSettings(portable,settingsPath);settingsWritten=true;}
 await client.query('COMMIT');console.log('Banco restaurado. Sessões revogadas e envios bloqueados para conciliação. Configure as roles e permissões antes de iniciar a aplicação.');
}catch(e){await client.query('ROLLBACK');if(settingsWritten&&settingsPath)await unlink(settingsPath).catch(()=>{});throw e;}finally{await client.end();}
