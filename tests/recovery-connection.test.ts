import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resumeRestoredConnection} from '../apps/api/recovery-connection.js';
import {resumeConnectedRecovery} from '../apps/api/recovery-connection.js';
import {pool} from '../apps/api/db.js';
import {PGlite} from '@electric-sql/pglite';
import {createServer} from 'node:http';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const restored={recoveryPaused:true,enableExternalSends:false,restoredAt:'2026-12-23T19:00:00Z',evolution:{url:'https://evolution.example.com',instance:'madame',keyEncrypted:'stored-secret'}};
test('restauração aguarda conexão e depois retoma processamento do canal próprio',async()=>{
 let state='connecting',activations=0;
 const deps={read:async()=>restored,owned:async()=>true,state:async()=>state,activate:async(target:any)=>{assert.equal(target.instance,'madame');activations++;return true;}};
 assert.equal(await resumeRestoredConnection(deps),false);assert.equal(activations,0);
 state='open';assert.equal(await resumeRestoredConnection(deps),true);assert.equal(activations,1);
});
test('retomada não libera canal alheio, desconectado, desativado ou instalação sem restauração',async()=>{
 let activations=0,probes=0;const deps={read:async()=>restored,owned:async()=>false,state:async()=>{probes++;return 'open';},activate:async()=>{activations++;return true;}};
 assert.equal(await resumeRestoredConnection(deps),false);assert.equal(probes,0);
 for(const config of [{...restored,restoredAt:undefined},{...restored,recoveryPaused:false},{...restored,evolution:{...restored.evolution,disabled:true}},{...restored,evolution:{...restored.evolution,keyEncrypted:''}}])assert.equal(await resumeRestoredConnection({...deps,read:async()=>config}),false);
 assert.equal(activations,0);
});
test('falha da Evolution mantém pausa e próxima verificação pode retomar; troca concorrente não é forçada',async()=>{
 const deps={read:async()=>restored,owned:async()=>true,state:async()=>{throw Error('OFFLINE');},activate:async()=>{throw Error('SHOULD_NOT_ACTIVATE');}};
 await assert.rejects(resumeRestoredConnection(deps),/OFFLINE/);
 assert.equal(await resumeRestoredConnection({...deps,state:async()=>'open',activate:async()=>false}),false);
 assert.equal(await resumeRestoredConnection({...deps,state:async()=>'open',activate:async()=>true}),true);
});
test('retomada real persiste configuração, audita e não reabre outbox cancelada do backup',async()=>{
 const prior={...process.env},connect=pool.connect,query=pool.query;
 const folder=await mkdtemp(join(tmpdir(),'tulipa-reconnect-')),db=new PGlite();let state='connecting',requests=0;
 const server=createServer((req,res)=>{requests++;assert.equal(req.url,'/instance/connectionState/madame');assert.equal(req.headers.apikey,'test-only-key');res.setHeader('content-type','application/json');res.end(JSON.stringify({instance:{state}}));});
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  (process.env as Record<string,string|undefined>).NODE_ENV='test';process.env.LOCAL_CONFIG_PATH=join(folder,'config.json');
  const url='http://127.0.0.1:'+(server.address() as {port:number}).port;
  await writeFile(process.env.LOCAL_CONFIG_PATH,JSON.stringify({...restored,evolution:{url,instance:'madame',key:'test-only-key'},untouched:'preserved'}));
  await db.exec("CREATE SCHEMA ops;CREATE SCHEMA integration;CREATE TABLE ops.audit_events(id text,actor_id text,action text,record_id text,details jsonb);CREATE TABLE integration.outbox(id text,state text);INSERT INTO integration.outbox VALUES('old','cancelled'),('uncertain','uncertain');");
  await db.query("INSERT INTO ops.audit_events(action,record_id,details) VALUES('connection.created','madame',$1)",[JSON.stringify({serverUrl:url})]);
  const sql=async(text:string,args?:any[])=>/pg_advisory_xact_lock/.test(text)?{rows:[],rowCount:1}:db.query(text,args);
  (pool as any).query=sql;(pool as any).connect=async()=>({query:sql,release(){}});
  assert.equal(await resumeConnectedRecovery(),false);assert.equal(JSON.parse(await readFile(process.env.LOCAL_CONFIG_PATH,'utf8')).recoveryPaused,true);
  state='open';assert.equal(await resumeConnectedRecovery(),true);
  const config=JSON.parse(await readFile(process.env.LOCAL_CONFIG_PATH,'utf8'));assert.equal(config.recoveryPaused,false);assert.equal(config.enableExternalSends,true);assert.equal(config.untouched,'preserved');assert.ok(config.recoveryResumedAt);assert.ok(!JSON.stringify(config).includes('test-only-key'));
  assert.deepEqual((await db.query('SELECT state FROM integration.outbox ORDER BY id')).rows,[{state:'cancelled'},{state:'uncertain'}]);
  assert.equal((await db.query<{n:number}>("SELECT count(*)::int n FROM ops.audit_events WHERE action='backup.restore-auto-resume'")).rows[0].n,1);
  const before=requests;assert.equal(await resumeConnectedRecovery(),false);assert.equal(requests,before);
 }finally{
  pool.connect=connect;pool.query=query;for(const key of Object.keys(process.env))if(!(key in prior))delete process.env[key];Object.assign(process.env,prior);
  await new Promise<void>(resolve=>server.close(()=>resolve()));await db.close();await rm(folder,{recursive:true,force:true});
 }
});
