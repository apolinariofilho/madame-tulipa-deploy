import pg from 'pg';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {readFile,writeFile,mkdir,access,copyFile,rename,unlink,chmod,readdir,stat} from 'node:fs/promises';
import {dirname,join,resolve,relative} from 'node:path';
import {z} from 'zod';
import {AppError} from './service.js';
import {pool,audit} from './db.js';
import {makeBackup} from './backups.js';
import {readSnapshot,verifySnapshot,migrationManifest,TABLES,checksum} from './snapshot.js';
import {restorePortableSettings} from './portable-settings.js';
import {loadLocalSettings,updateLocalSettings} from './settings.js';
import {RESTORE_LOCK} from './maintenance.js';
import type {Actor} from '../../packages/contracts/domain.js';
const multer=createRequire(import.meta.url)('multer');
const schemas=['identity','crm','attendance','messaging','integration','ops'];
const quote=(value:string)=>'"'+value.replaceAll('"','""')+'"';
function folder(){if(!process.env.LOCAL_CONFIG_PATH)throw new AppError(409,'Defina LOCAL_CONFIG_PATH no servidor para recuperar pelo painel.');return join(dirname(resolve(process.env.LOCAL_CONFIG_PATH)),'restore-work');}
function connection(){const value=process.env.RESTORE_DATABASE_URL||process.env.BACKUP_DATABASE_URL;if(!value)throw new AppError(409,'Configure a credencial de recuperação do banco no servidor.');const target=new URL(value),current=new URL(process.env.DATABASE_URL!);if(target.hostname!==current.hostname||(target.port||'5432')!==(current.port||'5432')||target.pathname!==current.pathname)throw new AppError(409,'A conexão de recuperação deve apontar para o banco desta instalação.');return value;}
function admin(actor:Actor){if(actor.role!=='admin')throw new AppError(403,'Somente administradores podem restaurar o sistema.');}
async function capable(db:pg.Client){const {rows}=await db.query("SELECT nspname,pg_has_role(nspowner,'USAGE') OR (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) allowed FROM pg_namespace WHERE nspname=ANY($1::text[])",[schemas]);if(rows.length!==6||rows.some(r=>!r.allowed)||(await db.query("SELECT has_database_privilege(current_database(),'CREATE') allowed")).rows[0].allowed!==true)throw new AppError(409,'A credencial de recuperação precisa administrar os schemas da aplicação neste banco.');}
async function atomicCopy(from:string,to:string){const temporary=to+'.restore-'+randomUUID()+'.tmp';await copyFile(from,temporary);await chmod(temporary,0o600);await rename(temporary,to);}
async function exists(path:string){try{await access(path);return true;}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return false;throw e;}}
async function clearFiles(dir:string){for(const name of ['backup','key','preview.json','config.new','config.new.secrets.key','config.previous','key.previous'])await unlink(join(dir,name)).catch(()=>{});}
export async function recoveryState(){if(!process.env.LOCAL_CONFIG_PATH)return {available:false,paused:false};const c=JSON.parse(await readFile(process.env.LOCAL_CONFIG_PATH,'utf8'));return {available:!!(process.env.RESTORE_DATABASE_URL||process.env.BACKUP_DATABASE_URL),paused:c.recoveryPaused===true,restoredAt:c.restoredAt||null};}
export async function resumeRecovery(actor:Actor,raw:unknown){admin(actor);z.object({confirmation:z.literal('RETOMAR')}).strict().parse(raw);await updateLocalSettings(c=>{c.recoveryPaused=false;c.enableExternalSends=true;});await audit(pool,actor.id,'backup.restore-resume','application');return {ok:true};}
export async function recoverInterruptedRestore(){if(!process.env.LOCAL_CONFIG_PATH)return;const journalPath=join(folder(),'journal.json');if(!await exists(journalPath))return;const journal=JSON.parse(await readFile(journalPath,'utf8'));const db=new pg.Client({connectionString:connection()});await db.connect();try{const table=(await db.query("SELECT to_regclass('public.tulipa_restore_commits') present")).rows[0].present;const committed=table&&(await db.query('SELECT 1 FROM public.tulipa_restore_commits WHERE id=$1',[z.string().uuid().parse(journal.id)])).rowCount;const target=resolve(process.env.LOCAL_CONFIG_PATH);for(const item of journal.files){if(![target,target+'.secrets.key'].includes(resolve(item.target))||relative(folder(),resolve(item.previous)).startsWith('..'))throw Error('INVALID_RECOVERY_JOURNAL');if(!committed){if(item.existed)await atomicCopy(item.previous,item.target);else await unlink(item.target).catch(()=>{});}}await unlink(journalPath);await clearFiles(join(folder(),journal.id));}finally{await db.end();}}
export async function prepareRestore(actor:Actor,req:any,res:any){
 admin(actor);const db=new pg.Client({connectionString:connection(),connectionTimeoutMillis:5000});await db.connect();try{await capable(db);}finally{await db.end();}
 await mkdir(folder(),{recursive:true,mode:0o700});
 for(const entry of await readdir(folder(),{withFileTypes:true})){if(!entry.isDirectory()||!z.string().uuid().safeParse(entry.name).success)continue;const old=join(folder(),entry.name);if(Date.now()-(await stat(old)).mtimeMs>3600000)await clearFiles(old);}
 const id=randomUUID(),dir=join(folder(),id);await mkdir(dir,{mode:0o700});
 const upload=multer({storage:multer.diskStorage({destination:(_q:any,_f:any,cb:any)=>cb(null,dir),filename:(_q:any,f:any,cb:any)=>cb(null,f.fieldname)}),limits:{files:2,fileSize:512*1024*1024,fields:0,parts:2},fileFilter:(_q:any,f:any,cb:any)=>cb(null,['backup','key'].includes(f.fieldname))}).fields([{name:'backup',maxCount:1},{name:'key',maxCount:1}]);
 try{await new Promise<void>((done,reject)=>upload(req,res,(error:unknown)=>error?reject(error):done()));if(!req.files?.backup?.[0]||!req.files?.key?.[0])throw new AppError(400,'Selecione o backup e a chave de recuperação.');await chmod(join(dir,'key'),0o600);const key=await readFile(join(dir,'key'));if(key.length!==32)throw new AppError(400,'Chave de recuperação inválida.');const counts=await verifySnapshot(join(dir,'backup'),key);let manifest:any=null,settings=false;for await(const record of readSnapshot(join(dir,'backup'),key)){if(record.kind==='manifest')manifest=record;if(record.kind==='settings')settings=true;}
 const migrations=await migrationManifest();
 const expected=Array.isArray(manifest?.migrations)?manifest.migrations:null;
 const installed=expected?migrations.slice(0,expected.length):null;
 if(!expected||JSON.stringify(expected)!==JSON.stringify(installed)){
  let mismatchIndex=-1;
  if(expected&&installed){
   const limit=Math.max(expected.length,installed.length);
   for(let i=0;i<limit;i++){
    if(JSON.stringify(expected[i])!==JSON.stringify(installed[i])){mismatchIndex=i;break;}
   }
  }
  const expectedName=expected&&mismatchIndex>=0&&typeof expected[mismatchIndex]?.name==='string'?expected[mismatchIndex].name:null;
  const installedName=installed&&mismatchIndex>=0&&typeof installed[mismatchIndex]?.name==='string'?installed[mismatchIndex].name:null;
  console.warn(JSON.stringify({event:'backup.restore-version-mismatch',index:mismatchIndex,expectedName,installedName}));
  throw new AppError(400,'Este backup exige outra versão do sistema.');
 }
 if((counts['identity.users']||0)<1)throw new AppError(400,'O backup não contém usuários para acessar o sistema.');
 const preview={id,actor:actor.id,expires:Date.now()+30*60000,checksum:await checksum(join(dir,'backup')),createdAt:manifest.createdAt,settings,counts};await writeFile(join(dir,'preview.json'),JSON.stringify(preview),{flag:'wx',mode:0o600});return {id,createdAt:preview.createdAt,settings,counts};
 }catch(e){await clearFiles(dir);if(e instanceof AppError)throw e;throw new AppError(400,'Backup ou chave inválidos. Nenhuma informação foi alterada.');}
}
export async function confirmRestore(actor:Actor,raw:unknown){
 admin(actor);const {id}=z.object({id:z.string().uuid(),confirmation:z.literal('RESTAURAR')}).strict().parse(raw),dir=join(folder(),id);
 let preview:any;try{preview=JSON.parse(await readFile(join(dir,'preview.json'),'utf8'));}catch{throw new AppError(404,'Valide o backup novamente.');}
 if(preview.actor!==actor.id||preview.expires<Date.now())throw new AppError(403,'A validação expirou ou pertence a outro usuário.');
 const file=join(dir,'backup'),key=await readFile(join(dir,'key'));await verifySnapshot(file,key);if(await checksum(file)!==preview.checksum)throw new AppError(400,'O arquivo foi alterado. Envie o backup novamente.');
 const owner=new pg.Client({connectionString:connection(),connectionTimeoutMillis:5000,statement_timeout:600000});await owner.connect();let acquired=false,transaction=false,journal:any=null,committed=false,commitAttempted=false,safetyId='';let portable:any=null;
 try{
 await owner.query("SET lock_timeout='120s'");await owner.query('SELECT pg_advisory_lock($1)',[RESTORE_LOCK]);acquired=true;await capable(owner);if(!await exists(join(dir,'preview.json')))throw new AppError(409,'Esta recuperação já foi processada. Valide o arquivo novamente.');const live=(await owner.query("SELECT role,active FROM identity.users WHERE id=$1 AND deleted_at IS NULL",[actor.id])).rows[0];if(!live?.active||live.role!=='admin')throw new AppError(403,'A autorização administrativa foi alterada. Entre novamente.');const permission=(await owner.query("SELECT permissions FROM identity.role_permissions WHERE role='admin'")).rows[0]?.permissions;if(permission?.backups?.edit===false)throw new AppError(403,'A permissão de recuperação foi revogada.');
 const safety=await makeBackup(actor);safetyId=safety.id;const safetyRow=(await owner.query('SELECT * FROM ops.backup_runs WHERE id=$1',[safety.id])).rows[0];
 const prefix='mtr_'+id.replaceAll('-','').slice(0,12)+'_',previous='mtp_'+id.replaceAll('-','').slice(0,12)+'_';
 const mapSQL=(sql:string)=>sql.replace(/\b(identity|crm|attendance|messaging|integration|ops)\b/g,name=>prefix+name);const mapTable=(table:string)=>prefix+table;
 await owner.query('BEGIN');transaction=true;await owner.query("SET LOCAL lock_timeout='30s'");let applied:any[]=[],expected:any=null;const migrations=await migrationManifest();
 for await(const record of readSnapshot(file,key)){
  if(record.kind==='manifest'){applied=record.migrations;for(const migration of applied)await owner.query(mapSQL(await readFile(new URL('../../infra/'+migration.name,import.meta.url),'utf8')));await owner.query('SET CONSTRAINTS ALL DEFERRED');if(applied.some(m=>m.name==='015_default_agent.sql'))await owner.query('DELETE FROM '+mapTable('ops.ai_agents'));if(applied.some(m=>m.name==='004_pipeline_columns.sql'))await owner.query('DELETE FROM '+mapTable('crm.pipeline_columns'));if(applied.some(m=>m.name==='019_post_sales.sql'))await owner.query('DELETE FROM '+mapTable('ops.post_sale_settings'));if(applied.some(m=>m.name==='005_settings.sql'))await owner.query('DELETE FROM '+mapTable('ops.ai_preferences'));}
  else if(record.kind==='settings')portable=record.data;
  else if(record.kind==='row'){if(!TABLES.includes(record.table))throw Error('INVALID_TABLE');if(['identity.sessions','identity.login_attempts'].includes(record.table))continue;const table=mapTable(record.table);await owner.query('INSERT INTO '+table+' SELECT (json_populate_record(NULL::'+table+',$1::json)).*',[record.data]);}
  else if(record.kind==='complete')expected=record.counts;
 }
 if(!expected)throw Error('INCOMPLETE_BACKUP');for(const table of TABLES){if(!(table in expected)||['identity.sessions','identity.login_attempts'].includes(table))continue;if(Number((await owner.query('SELECT count(*) n FROM '+mapTable(table))).rows[0].n)!==expected[table])throw Error('ROW_COUNT_MISMATCH');}
 for(const migration of migrations.slice(applied.length))await owner.query(mapSQL(await readFile(new URL('../../infra/'+migration.name,import.meta.url),'utf8')));await owner.query("UPDATE "+mapTable('crm.commercial_requests')+" SET dispatch_state='uncertain' WHERE dispatch_state='pending'");if(!(await owner.query("SELECT 1 FROM "+mapTable('identity.users')+" WHERE role='admin' AND active AND deleted_at IS NULL LIMIT 1")).rowCount)throw new AppError(400,'O backup não possui administrador ativo para acessar o sistema.');
 await owner.query("UPDATE "+mapTable('integration.jobs')+" SET state='cancelled',lease_token=NULL WHERE state IN('pending','running')");await owner.query("UPDATE "+mapTable('integration.outbox')+" SET state='cancelled' WHERE state='pending'");await owner.query("UPDATE "+mapTable('messaging.messages')+" SET status='cancelled' WHERE status='pending'");await owner.query("UPDATE "+mapTable('ops.backup_runs')+" SET status='metadata-restored',verified_at=NULL");
 const configPath=resolve(process.env.LOCAL_CONFIG_PATH!),current=JSON.parse(await readFile(configPath,'utf8')),staged=join(dir,'config.new');
 if(portable)await restorePortableSettings(portable,staged);else await writeFile(staged,JSON.stringify(current),{flag:'wx',mode:0o600});
 const restored=JSON.parse(await readFile(staged,'utf8'));const base={...current};if(portable)for(const key of ['evolution','aiProviders','activeAI','webhookSecret','legacyAI'])delete base[key];const merged=portable?{...base,...restored}:current;merged.recoveryPaused=true;merged.enableExternalSends=false;merged.restoredAt=new Date().toISOString();await writeFile(staged,JSON.stringify(merged),{mode:0o600});
 const files=[{target:configPath,source:staged,previous:join(dir,'config.previous'),existed:true}];if(portable&&await exists(staged+'.secrets.key'))files.push({target:configPath+'.secrets.key',source:staged+'.secrets.key',previous:join(dir,'key.previous'),existed:await exists(configPath+'.secrets.key')});
 for(const item of files)if(item.existed)await copyFile(item.target,item.previous);journal={id,files};await writeFile(join(folder(),'journal.json'),JSON.stringify(journal),{flag:'wx',mode:0o600});
 for(const schema of schemas){await owner.query('ALTER SCHEMA '+quote(schema)+' RENAME TO '+quote(previous+schema));await owner.query('ALTER SCHEMA '+quote(prefix+schema)+' RENAME TO '+quote(schema));}
 const appRole=decodeURIComponent(new URL(process.env.DATABASE_URL!).username);for(const schema of schemas){await owner.query('GRANT USAGE ON SCHEMA '+quote(schema)+' TO '+quote(appRole));await owner.query('GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA '+quote(schema)+' TO '+quote(appRole));await owner.query('ALTER DEFAULT PRIVILEGES IN SCHEMA '+quote(schema)+' GRANT SELECT,INSERT,UPDATE,DELETE ON TABLES TO '+quote(appRole));}
 await owner.query("INSERT INTO ops.backup_runs(id,status,manifest,verified_at,created_at) VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO UPDATE SET status=EXCLUDED.status,manifest=EXCLUDED.manifest,verified_at=EXCLUDED.verified_at",[safetyRow.id,safetyRow.status,safetyRow.manifest,safetyRow.verified_at,safetyRow.created_at]);
 await owner.query('CREATE TABLE IF NOT EXISTS public.schema_migrations(version text PRIMARY KEY,applied_at timestamptz NOT NULL DEFAULT now())');for(const migration of migrations)await owner.query('INSERT INTO public.schema_migrations(version) VALUES($1) ON CONFLICT DO NOTHING',[migration.name.slice(0,3)]);
 await owner.query('CREATE TABLE IF NOT EXISTS public.tulipa_restore_commits(id uuid PRIMARY KEY,created_at timestamptz NOT NULL DEFAULT now())');await owner.query('INSERT INTO public.tulipa_restore_commits(id) VALUES($1)',[id]);
 await audit(owner,null,'backup.restore',id,{sourceCreatedAt:preview.createdAt,safetyBackupId:safety.id});
 for(const item of files)await atomicCopy(item.source,item.target);
 commitAttempted=true;await owner.query('COMMIT');transaction=false;committed=true;await unlink(join(folder(),'journal.json'));await loadLocalSettings();await clearFiles(dir);return {ok:true,restored:true,paused:true,safetyBackupId:safety.id};
 }catch(e){if(transaction)await owner.query('ROLLBACK').catch(()=>{});
 if(commitAttempted&&!committed){const probe=new pg.Client({connectionString:connection(),connectionTimeoutMillis:5000});let known=false;try{await probe.connect();const table=(await probe.query("SELECT to_regclass('public.tulipa_restore_commits') present")).rows[0].present;committed=!!(table&&(await probe.query('SELECT 1 FROM public.tulipa_restore_commits WHERE id=$1',[id])).rowCount);known=true;}catch{}finally{await probe.end().catch(()=>{});}if(!known)throw new AppError(503,'A recuperação foi interrompida. O sistema permanece pausado até a verificação ao reiniciar.');}
 if(committed){try{await unlink(join(folder(),'journal.json')).catch(()=>{});await loadLocalSettings();await clearFiles(dir);return {ok:true,restored:true,paused:true,safetyBackupId:safetyId};}catch{throw new AppError(503,'Dados recuperados. Reinicie o serviço para concluir a recuperação.');}}
 if(journal&&!committed){for(const item of journal.files){if(item.existed)await atomicCopy(item.previous,item.target);else await unlink(item.target).catch(()=>{});}await unlink(join(folder(),'journal.json')).catch(()=>{});for(const name of ['config.new','config.new.secrets.key','config.previous','key.previous'])await unlink(join(dir,name)).catch(()=>{});}if(e instanceof AppError)throw e;console.error(JSON.stringify({event:'backup.restore-failed',code:(e as any)?.code||'RESTORE_FAILED'}));throw new AppError(500,'Não foi possível concluir a recuperação. Os dados anteriores foram preservados.');
 }finally{if(acquired)await owner.query('SELECT pg_advisory_unlock($1)',[RESTORE_LOCK]).catch(()=>{});await owner.end();}
}
