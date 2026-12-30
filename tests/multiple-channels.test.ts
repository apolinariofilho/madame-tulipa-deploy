import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {PGlite} from '@electric-sql/pglite';
import {pool} from '../apps/api/db.js';
import {inbound} from '../apps/api/service.js';
import {activeChannelAgent} from '../apps/api/channel-agent.js';
import {enabledInstanceNames,conversationInstance} from '../apps/api/channel-routing.js';
import {normalizeEvolution} from '../packages/contracts/evolution.js';
import {dispatch} from '../apps/worker/dispatch.js';

test('dois WhatsApps recebem o mesmo cliente sem misturar conversa, agente ou rota de resposta',async()=>{
 const db=new PGlite();const query=pool.query,connect=pool.connect;
 const keys=['LOCAL_CONFIG_PATH','NODE_ENV','ENABLE_EXTERNAL_SENDS','EVOLUTION_API_KEY','EVOLUTION_URL','EVOLUTION_LEGACY_SERVER_URL','EVOLUTION_DISABLED','EVOLUTION_DISABLED_INSTANCES','EVOLUTION_INSTANCE'];
 const before=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
 const sent:string[]=[];const server=createServer((req,res)=>{res.setHeader('Content-Type','application/json');if(req.url?.startsWith('/message/')){sent.push(req.url);res.end(JSON.stringify({key:{id:randomUUID()}}));}else res.end(JSON.stringify({instance:{state:'open'}}));});await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));const port=(server.address() as {port:number}).port;
 try{
  delete process.env.LOCAL_CONFIG_PATH;Object.assign(process.env,{NODE_ENV:'test'});process.env.ENABLE_EXTERNAL_SENDS='true';process.env.EVOLUTION_API_KEY='test-key';process.env.EVOLUTION_URL='http://127.0.0.1:'+port;process.env.EVOLUTION_LEGACY_SERVER_URL=process.env.EVOLUTION_URL;process.env.EVOLUTION_DISABLED='false';process.env.EVOLUTION_DISABLED_INSTANCES='[]';process.env.EVOLUTION_INSTANCE='primeiro';
  const folder=new URL('../infra/',import.meta.url);for(const name of (await readdir(folder)).filter(name=>/^\d+_.*\.sql$/.test(name)).sort())await db.exec(await readFile(new URL(name,folder),'utf8'));
  const sql=async(text:string,args?:any[])=>{if(/pg_advisory/.test(text))return {rows:[],rowCount:1};const result=await db.query(text,args);return {...result,rowCount:result.affectedRows??result.rows.length};};
  (pool as any).query=sql;(pool as any).connect=async()=>({query:sql,release(){}});
  for(const name of ['primeiro','segundo'])await db.query("INSERT INTO ops.audit_events(id,action,record_id,details) VALUES($1,'connection.created',$2,$3)",[randomUUID(),name,JSON.stringify({serverUrl:process.env.EVOLUTION_URL})]);
  assert.deepEqual((await enabledInstanceNames()).sort(),['primeiro','segundo']);
  const agents=[randomUUID(),randomUUID()];for(const [index,name] of ['primeiro','segundo'].entries())await db.query('INSERT INTO ops.ai_agents(id,name,active,config) VALUES($1,$2,true,$3)',[agents[index],name,JSON.stringify({channels:[name]})]);
  const event=(instance:string,id='mesmo-id')=>normalizeEvolution({event:'messages.upsert',instance,data:{key:{id,remoteJid:'5511999999999@s.whatsapp.net',fromMe:false},messageTimestamp:Date.now(),message:{conversation:'Olá'}}},instance)!;
  await inbound(event('primeiro'));await inbound(event('segundo'));assert.deepEqual(await inbound(event('segundo')),{duplicate:true});
  const contacts=(await db.query<{id:string}>('SELECT id FROM crm.contacts')).rows;assert.equal(contacts.length,1);
  const conversations=(await db.query<any>('SELECT id,channel_instance FROM attendance.conversations ORDER BY channel_instance')).rows;assert.equal(conversations.length,2);
  assert.notEqual(conversations[0].id,conversations[1].id);
  for(const [index,c] of conversations.entries()){
   assert.equal(await conversationInstance(c.id),c.channel_instance);
   assert.equal((await activeChannelAgent(pool,c.channel_instance))?.id,agents[index]);
   const messages=(await db.query<any>('SELECT external_id FROM messaging.messages WHERE conversation_id=$1',[c.id])).rows;assert.deepEqual(messages.map(m=>m.external_id),['whatsapp:'+c.channel_instance+':mesmo-id']);
  }
  await assert.rejects(()=>db.query('INSERT INTO attendance.conversations(id,contact_id,channel_instance) VALUES($1,$2,$3)',[randomUUID(),contacts[0].id,'segundo']));
  process.env.EVOLUTION_INSTANCE='segundo';assert.equal(await conversationInstance(conversations[0].id),'primeiro');
  for(const c of conversations){const current=(await db.query<any>('SELECT * FROM attendance.conversations WHERE id=$1',[c.id])).rows[0];const input=(await db.query<any>("SELECT id FROM messaging.messages WHERE conversation_id=$1 AND author='client'",[c.id])).rows[0];const mid=randomUUID();await db.query("INSERT INTO messaging.messages(id,conversation_id,cycle_id,author,body,status) VALUES($1,$2,$3,'ai','Resposta','pending')",[mid,c.id,current.active_cycle_id]);await db.query("INSERT INTO integration.outbox(id,conversation_id,cycle_id,version,message_id,recipient,body,input_id) VALUES($1,$2,$3,$4,$5,'5511999999999','Resposta',$6)",[randomUUID(),c.id,current.active_cycle_id,current.state_version,mid,input.id]);}
  await db.query("UPDATE integration.outbox SET available_at=now()+interval '60 seconds' WHERE conversation_id=$1",[conversations[0].id]);assert.equal(await dispatch(),true);assert.deepEqual(sent,['/message/sendText/segundo']);await db.query("UPDATE integration.outbox SET available_at=now() WHERE state='pending'");assert.equal(await dispatch(),true);assert.deepEqual(sent.sort(),['/message/sendText/primeiro','/message/sendText/segundo']);assert.equal((await db.query<any>("SELECT count(*)::int n FROM integration.outbox WHERE state='accepted'")).rows[0].n,2);
  process.env.EVOLUTION_DISABLED_INSTANCES='["primeiro"]';assert.deepEqual(await enabledInstanceNames(),['segundo']);assert.equal(await activeChannelAgent(pool,'primeiro'),null);
  assert.deepEqual(await inbound(event('primeiro','desativado')),{ignored:true});assert.deepEqual(await inbound(event('estranho','nao-autorizado')),{ignored:true});
  assert.equal((await db.query<any>("SELECT count(*)::int n FROM messaging.messages WHERE author='client'")).rows[0].n,2);
 }finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));pool.query=query;pool.connect=connect;for(const key of keys){if(before[key]===undefined)delete process.env[key];else process.env[key]=before[key];}await db.close();}
});

test('migração preserva o WhatsApp de origem do histórico existente',async()=>{
 const db=new PGlite();try{
  await db.exec(await readFile(new URL('../infra/001_initial.sql',import.meta.url),'utf8'));
  const contact=randomUUID(),conversation=randomUUID();await db.query("INSERT INTO crm.contacts(id,name,phone) VALUES($1,'Cliente','5511888888888')",[contact]);await db.query('INSERT INTO attendance.conversations(id,contact_id) VALUES($1,$2)',[conversation,contact]);
  await db.query("INSERT INTO messaging.messages(id,conversation_id,external_id,author,body) VALUES($1,$2,'whatsapp:original:abc','client','Olá')",[randomUUID(),conversation]);
  await db.exec(await readFile(new URL('../infra/029_multiple_channels.sql',import.meta.url),'utf8'));
  assert.equal((await db.query<any>('SELECT channel_instance FROM attendance.conversations')).rows[0].channel_instance,'original');
  await db.query("INSERT INTO attendance.conversations(id,contact_id,channel_instance) VALUES($1,$2,'outro')",[randomUUID(),contact]);assert.equal((await db.query<any>('SELECT count(*)::int n FROM attendance.conversations')).rows[0].n,2);
 }finally{await db.close();}
});
