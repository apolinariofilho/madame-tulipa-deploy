import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {pool} from '../apps/api/db.js';
import {saveReferenceBatch} from '../apps/api/configuration.js';
import {responseWindow} from '../packages/contracts/response-timing.js';
import {planAIResponses,expireAIResponses} from '../apps/worker/response-timing.js';
import {agentInput} from '../apps/api/agents.js';
import {createDefaultAgent} from '../packages/contracts/default-agent.js';
async function withDB(run:(db:PGlite,actor:any)=>Promise<void>){const db=new PGlite(),query=pool.query,connect=pool.connect;const keys=['LOCAL_CONFIG_PATH','EVOLUTION_URL','EVOLUTION_LEGACY_SERVER_URL','EVOLUTION_DISABLED','EVOLUTION_DISABLED_INSTANCES'];const env=Object.fromEntries(keys.map(key=>[key,process.env[key]]));try{delete process.env.LOCAL_CONFIG_PATH;process.env.EVOLUTION_URL='https://example.test';process.env.EVOLUTION_LEGACY_SERVER_URL=process.env.EVOLUTION_URL;process.env.EVOLUTION_DISABLED='false';process.env.EVOLUTION_DISABLED_INSTANCES='[]';const folder=new URL('../infra/',import.meta.url);for(const file of (await readdir(folder)).filter(file=>/^\d+_.*\.sql$/.test(file)).sort())await db.exec(await readFile(new URL(file,folder),'utf8'));const sql=async(text:string,args?:any[])=>{if(/pg_advisory/.test(text))return {rows:[],rowCount:1};const result=await db.query(text,args);return {...result,rowCount:result.affectedRows??result.rows.length};};(pool as any).query=sql;(pool as any).connect=async()=>({query:sql,release(){}});const id=randomUUID();await db.query("INSERT INTO identity.users(id,name,email,password_hash,role) VALUES($1,'Admin','test@example.test','hash','admin')",[id]);await run(db,{id,name:'Admin',role:'admin',regions:[]});}finally{pool.query=query;pool.connect=connect;for(const key of keys){if(env[key]===undefined)delete process.env[key];else process.env[key]=env[key];}await db.close();}}

test('tabela salva todos os campos e reverte o lote inteiro em conflito ou duplicação',async()=>withDB(async(db,actor)=>{
 const first={name:'Barril 30 L',region:'Centro',price:350,consultantName:'Ana Silva',consultantPhone:'5561999991111'};
 const second={...first,region:'Norte',price:380};const result=await saveReferenceBatch(actor,{rows:[first,second]});assert.equal(result.ids.length,2);
 const changed=result.ids.map((id,index)=>({...first,id,version:1,name:'Barril 50 L',region:index?'Sul':'Leste',price:index?500:480,consultantName:'Maria Souza',consultantPhone:'5561999992222'}));
 await saveReferenceBatch(actor,{rows:changed});const rows=(await db.query<any>('SELECT * FROM crm.products ORDER BY region')).rows;assert.equal(rows.length,2);assert.ok(rows.every(row=>row.consultant_name==='Maria Souza'&&row.consultant_phone==='5561999992222'&&row.name==='Barril 50 L'&&row.version===2));
 await assert.rejects(()=>saveReferenceBatch(actor,{rows:[{...changed[0],version:2,price:999},{...changed[1],version:1}]}),/alterado por outra pessoa/);assert.equal(Number((await db.query<any>('SELECT price FROM crm.products WHERE id=$1',[result.ids[0]])).rows[0].price),480);
 await assert.rejects(()=>saveReferenceBatch(actor,{rows:[first,first]}),/Já existe um preço/);assert.equal((await db.query<any>('SELECT count(*)::int n FROM crm.products')).rows[0].n,2);
 await assert.rejects(()=>saveReferenceBatch({...actor,role:'agent'},{rows:[first]}),/Permissão insuficiente/);
}));

test('intervalo sorteado inclui os limites e rejeita mínimo maior que máximo',()=>{
 const start=Date.now();assert.equal(responseWindow({responseDelayMin:2,responseDelayMax:7},start,()=>0).dueAt.getTime(),start+2000);assert.equal(responseWindow({responseDelayMin:2,responseDelayMax:7},start,()=>.9999).dueAt.getTime(),start+7000);assert.equal(responseWindow({responseDelayMin:5,responseDelayMax:5},start).dueAt.getTime(),start+5000);
 const agent=createDefaultAgent();assert.throws(()=>agentInput.parse({...agent,config:{...agent.config,responseDelayMin:15,responseDelayMax:5}}));assert.equal(agentInput.parse(agent).config.responseDelayMax,10);
});

test('prazo persiste sem novo sorteio e provedor lento encaminha uma vez sem interferir em atendimento humano',async()=>withDB(async(db)=>{
 await db.query("INSERT INTO ops.audit_events(id,action,record_id,details) VALUES($1,'connection.created','canal',$2)",[randomUUID(),JSON.stringify({serverUrl:process.env.EVOLUTION_URL})]);
 await db.query("INSERT INTO ops.ai_agents(id,name,active,config) VALUES($1,'Agente',true,$2)",[randomUUID(),JSON.stringify({channels:['canal'],responseDelayMin:2,responseDelayMax:5})]);
 const seed=async(phone:string)=>{const contact=randomUUID(),conversation=randomUUID(),cycle=randomUUID(),input=randomUUID(),job=randomUUID();await db.query("INSERT INTO crm.contacts(id,name,phone) VALUES($1,'Cliente',$2)",[contact,phone]);await db.query("INSERT INTO attendance.conversations(id,contact_id,channel_instance) VALUES($1,$2,'canal')",[conversation,contact]);await db.query('INSERT INTO attendance.cycles(id,conversation_id) VALUES($1,$2)',[cycle,conversation]);await db.query('UPDATE attendance.conversations SET active_cycle_id=$2 WHERE id=$1',[conversation,cycle]);await db.query("INSERT INTO messaging.messages(id,conversation_id,cycle_id,author,body) VALUES($1,$2,$3,'client','Olá')",[input,conversation,cycle]);await db.query('INSERT INTO integration.jobs(id,conversation_id,cycle_id,version,input_id) VALUES($1,$2,$3,1,$4)',[job,conversation,cycle,input]);return {conversation,job};};
 const first=await seed('5511999999999'),second=await seed('5511888888888');await planAIResponses();const planned=(await db.query<any>('SELECT response_due_at,response_deadline_at FROM integration.jobs WHERE id=$1',[first.job])).rows[0];await planAIResponses();const again=(await db.query<any>('SELECT response_due_at FROM integration.jobs WHERE id=$1',[first.job])).rows[0];assert.equal(new Date(planned.response_due_at).getTime(),new Date(again.response_due_at).getTime());assert.ok(new Date(planned.response_due_at)<=new Date(planned.response_deadline_at));
 await db.query("UPDATE attendance.conversations SET state='waiting',state_version=2 WHERE id=$1",[second.conversation]);await db.exec("UPDATE integration.jobs SET response_deadline_at=now()-interval '1 second'");await expireAIResponses();await expireAIResponses();assert.equal((await db.query<any>("SELECT count(*)::int n FROM integration.outbox WHERE state='pending'")).rows[0].n,1);assert.equal((await db.query<any>('SELECT state FROM attendance.conversations WHERE id=$1',[first.conversation])).rows[0].state,'waiting');assert.equal((await db.query<any>('SELECT state FROM integration.jobs WHERE id=$1',[first.job])).rows[0].state,'cancelled');
}));
