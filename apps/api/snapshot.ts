import {exportPortableSettings,portableSettingsSchema} from './portable-settings.js';
import {createCipheriv,createDecipheriv,randomBytes,createHash} from 'node:crypto';
import {createReadStream,createWriteStream} from 'node:fs';
import {readFile,open,appendFile} from 'node:fs/promises';
import {Readable,Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {createGzip,createGunzip} from 'node:zlib';
import {createInterface} from 'node:readline';
import pg from 'pg';
export const TABLES=['identity.users','identity.role_permissions','identity.sessions','identity.login_attempts','crm.contacts','crm.products','crm.consultants','ops.ai_preferences','crm.pipeline_columns','crm.opportunities','attendance.conversations','attendance.cycles','identity.conversation_reads','messaging.messages','messaging.attachments','integration.media_fetch','messaging.media_understanding','integration.evolution_sync','integration.webhook_events','integration.jobs','integration.outbox','crm.sales','crm.sale_items','integration.followups','ops.audit_events','ops.idempotency','ops.backup_runs','ops.ai_agents','crm.commercial_requests','ops.post_sale_settings','crm.post_sale_runs'] as const;
export const MIGRATIONS=['001_initial.sql','002_outbox_input.sql','003_user_archive.sql','004_pipeline_columns.sql','005_settings.sql','006_price_references.sql','007_evolution_sync.sql','008_attachments.sql','009_incoming_media.sql','010_contact_location.sql','011_ai_agents.sql','012_security_performance.sql','013_role_permissions.sql','014_conversation_reads.sql','015_default_agent.sql','016_commercial_requests.sql','017_coverage_review.sql','018_simple_funnel.sql','019_post_sales.sql','020_user_avatar.sql','021_default_qualification.sql','022_essential_qualification.sql','023_streamlined_qualification.sql','024_seven_step_qualification.sql','025_human_conversation.sql','026_contextual_conversation.sql','027_event_options.sql','028_media_understanding.sql','029_multiple_channels.sql','030_response_timing.sql'];
const MAGIC=Buffer.from('MTDBv1\n');
export async function checksum(path:string){const h=createHash('sha256');for await(const chunk of createReadStream(path))h.update(chunk);return h.digest('hex');}
export async function migrationManifest(){return Promise.all(MIGRATIONS.map(async name=>({name,sha256:createHash('sha256').update(await readFile(new URL('../../infra/'+name,import.meta.url))).digest('hex')})));}
export async function createSnapshot(path:string,key:Buffer,connectionString:string){
 const client=new pg.Client({connectionString,connectionTimeoutMillis:5000,statement_timeout:30000});await client.connect();const counts:Record<string,number>={};
 const manifest={kind:'manifest',format:2,createdAt:new Date().toISOString(),migrations:await migrationManifest(),scope:'application-full'};
 async function* records(){
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  try{yield JSON.stringify(manifest)+'\n';yield JSON.stringify({kind:'settings',data:await exportPortableSettings()})+'\n';
   for(const table of TABLES){if(table==='identity.sessions'){counts[table]=0;continue;}await client.query(`DECLARE backup_cursor NO SCROLL CURSOR FOR SELECT row_to_json(t)::text AS data FROM ${table} t`);counts[table]=0;
    while(true){const {rows}=await client.query('FETCH FORWARD 500 FROM backup_cursor');if(!rows.length)break;for(const row of rows){counts[table]++;yield JSON.stringify({kind:'row',table,data:row.data})+'\n';}}
    await client.query('CLOSE backup_cursor');
   }
   yield JSON.stringify({kind:'complete',counts})+'\n';await client.query('COMMIT');
  }catch(e){await client.query('ROLLBACK');throw e;}
 }
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);const output=createWriteStream(path,{flags:'wx',mode:0o600});output.write(Buffer.concat([MAGIC,iv]));let size=0;
 try{await pipeline(Readable.from(records()),createGzip(),cipher,new Transform({transform(chunk,_encoding,callback){size+=chunk.length;callback(size>512*1024*1024?new Error('BACKUP_SIZE_LIMIT'):null,chunk);}}),output);await appendFile(path,cipher.getAuthTag());return {counts,createdAt:manifest.createdAt};}finally{await client.end();}
}
export async function* readSnapshot(path:string,key:Buffer):AsyncGenerator<any>{
 const file=await open(path,'r');let size:number,header:Buffer,tag:Buffer;
 try{size=(await file.stat()).size;if(size<MAGIC.length+12+16)throw Error('Arquivo incompleto.');header=Buffer.alloc(MAGIC.length+12);await file.read(header,0,header.length,0);if(!header.subarray(0,MAGIC.length).equals(MAGIC))throw Error('Formato inválido.');tag=Buffer.alloc(16);await file.read(tag,0,16,size-16);}finally{await file.close();}
 const decipher=createDecipheriv('aes-256-gcm',key,header!.subarray(MAGIC.length));decipher.setAuthTag(tag!);
 const output=createGunzip();const done=pipeline(createReadStream(path,{start:MAGIC.length+12,end:size!-17}),decipher,output);done.catch(()=>{});
 const lines=createInterface({input:output,crlfDelay:Infinity});
 try{for await(const line of lines){if(line.length>16*1024*1024)throw Error('Registro acima do limite.');yield JSON.parse(line);}await done;}finally{lines.close();output.destroy();}
}
export async function verifySnapshot(path:string,key:Buffer){
 const counts:Record<string,number>={};let manifest=false,format=1,settings=false,footer:any=null;
 for await(const record of readSnapshot(path,key)){
  if(footer)throw Error('Dados após o fim do arquivo.');
  if(record.kind==='manifest'){if(manifest||![1,2].includes(record.format))throw Error('Manifesto inválido.');manifest=true;format=record.format;}
  else if(record.kind==='settings'){if(!manifest||format!==2||settings)throw Error('Configuração inválida.');portableSettingsSchema.parse(record.data);settings=true;}
  else if(record.kind==='row'){if(!manifest||!TABLES.includes(record.table)||typeof record.data!=='string')throw Error('Tabela inválida.');JSON.parse(record.data);counts[record.table]=(counts[record.table]||0)+1;}
  else if(record.kind==='complete')footer=record;else throw Error('Registro inválido.');
 }
 if(format===2&&!settings)throw Error('Configurações ausentes.');if(!manifest||!footer||typeof footer.counts!=='object'||!('identity.users' in footer.counts))throw Error('Cópia incompleta.');for(const table of Object.keys(footer.counts))if(!TABLES.includes(table as typeof TABLES[number])||(counts[table]||0)!==footer.counts[table])throw Error('Contagem divergente.');for(const table of Object.keys(counts))if(!(table in footer.counts))throw Error('Tabela sem contagem.');return footer.counts;
}
