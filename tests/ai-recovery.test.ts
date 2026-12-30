import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {retryAIJob,wakeConfiguredAIJobs} from '../apps/worker/ai-recovery.js';
import {AIProviderError} from '../apps/api/ai-providers.js';
import {aiFailureCode,aiFailureMessage} from '../packages/contracts/ai-status.js';
import {understandCustomer} from '../apps/worker/customer-understanding.js';
import {encryptSecret} from '../apps/api/secret-storage.js';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

async function setup(){const db=new PGlite();await db.exec(`
CREATE SCHEMA integration;CREATE SCHEMA attendance;CREATE SCHEMA messaging;CREATE SCHEMA ops;
CREATE TABLE attendance.conversations(id text PRIMARY KEY,state text,state_version int,active_cycle_id text,channel_instance text DEFAULT 'madame');
CREATE TABLE messaging.messages(id text PRIMARY KEY,cycle_id text,author text,status text,created_at timestamptz DEFAULT now());
CREATE TABLE integration.jobs(id text PRIMARY KEY,conversation_id text,cycle_id text,version int,input_id text,state text,attempts int,lease_token text,lease_until timestamptz,last_error text,available_at timestamptz DEFAULT now());
CREATE TABLE integration.outbox(conversation_id text,state text);
CREATE TABLE ops.ai_agents(active boolean,deleted_at timestamptz,config jsonb);
CREATE TABLE ops.audit_events(id text,actor_id text,action text,record_id text,details jsonb);
INSERT INTO ops.ai_agents VALUES(true,NULL,'{"provider":"deepseek","channels":["madame"]}');
`);return db;}
async function seed(db:PGlite,id:string,state='ai',jobState='running'){
 await db.query('INSERT INTO attendance.conversations(id,state,state_version,active_cycle_id) VALUES($1,$2,7,$1)',[id,state]);
 await db.query("INSERT INTO messaging.messages(id,cycle_id,author,status) VALUES($1,$1,'client','received')",[id]);
 await db.query("INSERT INTO integration.jobs(id,conversation_id,cycle_id,version,input_id,state,attempts,lease_token,last_error) VALUES($1,$1,$1,7,$1,$2,3,'lease','AI_UNAVAILABLE')",[id,jobState]);
}
test('401 mantém atribuição à IA, agenda tentativa e explica credencial sem divulgar dados',async()=>{
 const db=await setup();try{await seed(db,'client');assert.equal(await retryAIJob(db as any,'client','lease',new AIProviderError(401)),true);
 const j=(await db.query<any>('SELECT * FROM integration.jobs')).rows[0];assert.equal(j.state,'pending');assert.equal(j.last_error,'AI_HTTP_401');assert.equal(j.lease_token,null);assert.ok(new Date(j.available_at).getTime()>Date.now()+250000);
 assert.equal((await db.query<any>('SELECT state FROM attendance.conversations')).rows[0].state,'ai');assert.match(aiFailureMessage(j.last_error),/API Key/);
 assert.equal(aiFailureCode(Error('secret-token-do-not-display')),'AI_UNAVAILABLE');assert.equal(new AIProviderError(401).status,503);
 }finally{await db.close();}
});
test('erro nunca retoma conversa humana, versão antiga ou mensagem superada',async()=>{
 const db=await setup();try{await seed(db,'human','human');await seed(db,'version');await seed(db,'newest');await db.exec("UPDATE attendance.conversations SET state_version=8 WHERE id='version';INSERT INTO messaging.messages VALUES('new-input','newest','client','received',now()+interval '1 second');");
 for(const id of ['human','version','newest'])assert.equal(await retryAIJob(db as any,id,'lease',new AIProviderError(429)),false);
 assert.ok((await db.query<any>('SELECT state FROM integration.jobs')).rows.every(r=>r.state==='cancelled'));
 }finally{await db.close();}
});
test('nova configuração acorda somente pedido atual da IA, sem duplicar envio ou reproduzir backup',async()=>{
 const db=await setup(),instance=process.env.EVOLUTION_INSTANCE,restored=process.env.APP_RESTORED_AT;process.env.EVOLUTION_INSTANCE='madame';process.env.APP_RESTORED_AT=new Date(Date.now()-1000).toISOString();
 try{for(const [id,state,job] of [['current','ai','pending'],['manual','human','pending'],['cancelled','ai','cancelled'],['uncertain','ai','pending'],['answered','ai','pending'],['old-backup','ai','failed']])await seed(db,id,state,job);
 await db.exec("INSERT INTO integration.outbox VALUES('uncertain','uncertain');INSERT INTO messaging.messages VALUES('reply','answered','ai','accepted',now()+interval '1 second');UPDATE messaging.messages SET created_at=now()-interval '1 day' WHERE id='old-backup';UPDATE integration.jobs SET available_at=now()+interval '1 hour';");
 const adapter={query:async(sql:string,params?:any[])=>{const result=await db.query(sql,params);return {...result,rowCount:result.affectedRows||0};}};
 assert.equal(await wakeConfiguredAIJobs(['deepseek'],adapter as any),1);
 assert.equal((await db.query<any>("SELECT attempts FROM integration.jobs WHERE id='current'")).rows[0].attempts,0);
 assert.ok((await db.query<any>("SELECT attempts FROM integration.jobs WHERE id<>'current'")).rows.every(r=>r.attempts===3));
 assert.equal(await wakeConfiguredAIJobs(['openai'],adapter as any),0);
 }finally{if(instance===undefined)delete process.env.EVOLUTION_INSTANCE;else process.env.EVOLUTION_INSTANCE=instance;if(restored===undefined)delete process.env.APP_RESTORED_AT;else process.env.APP_RESTORED_AT=restored;await db.close();}
});
test('prévia não mascara credencial recusada com resposta local nem divulga corpo do provedor',async()=>{
 const folder=await mkdtemp(join(tmpdir(),'tulipa-provider-failure-')),previous=process.env.LOCAL_CONFIG_PATH,fetcher=globalThis.fetch;
 process.env.LOCAL_CONFIG_PATH=join(folder,'config.json');
 try{const keyEncrypted=await encryptSecret(process.env.LOCAL_CONFIG_PATH,'test-key');await writeFile(process.env.LOCAL_CONFIG_PATH,JSON.stringify({aiProviders:{deepseek:{url:'https://api.deepseek.com/v1',keyEncrypted,model:'test-model'}}}));
 globalThis.fetch=async()=>new Response('remote-private-body',{status:401});
 await assert.rejects(()=>understandCustomer([{author:'client',body:'Quero 30 litros'}],null,{provider:'deepseek',model:'test-model'},''),(error:any)=>error.code==='AI_HTTP_401'&&error.status===503&&error.message.includes('API Key')&&!error.message.includes('remote-private-body'));
 }finally{globalThis.fetch=fetcher;if(previous===undefined)delete process.env.LOCAL_CONFIG_PATH;else process.env.LOCAL_CONFIG_PATH=previous;await rm(folder,{recursive:true,force:true});}
});

test('dúvida de consumo não espera classificação JSON antes da resposta',async()=>{const previous=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;throw Error('Não deve chamar provedor para classificar uma dúvida simples');};try{assert.deepEqual(await understandCustomer([{author:'client',body:'Consegue servir bem 20 pessoas?'}],null,{provider:'missing',model:'missing'},''),{intent:'question'});assert.equal(calls,0);assert.match(aiFailureMessage('AI_TIMEOUT'),/provedor demorou/);}finally{globalThis.fetch=previous;}});
