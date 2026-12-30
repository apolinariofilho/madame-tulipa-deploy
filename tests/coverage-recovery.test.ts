import {test} from 'node:test';import assert from 'node:assert/strict';import {PGlite} from '@electric-sql/pglite';
import {pool} from '../apps/api/db.js';import {queueCoverageRecovery} from '../apps/worker/coverage-recovery.js';
test('recupera uma única vez avaliação pendente com cobertura, sem reabrir humano, envio incerto ou região externa',async()=>{
 const db=new PGlite(),connect=pool.connect,query=pool.query,instance=process.env.EVOLUTION_INSTANCE;process.env.EVOLUTION_INSTANCE='madame';
 try{await db.exec(`CREATE SCHEMA crm;CREATE SCHEMA attendance;CREATE SCHEMA messaging;CREATE SCHEMA integration;CREATE SCHEMA ops;
 CREATE TABLE crm.products(region text,active boolean,consultant_name text,consultant_phone text);INSERT INTO crm.products VALUES('Luziânia',true,'Representante Exemplo','5561999991111');
 CREATE TABLE crm.contacts(id text,region text);
 CREATE TABLE attendance.conversations(id text,state text,active_cycle_id text,state_version int,contact_id text,channel_instance text DEFAULT 'madame');
 CREATE TABLE crm.commercial_requests(id text,conversation_id text,cycle_id text,agent_id text,dispatch_state text,data jsonb,created_at timestamptz DEFAULT now());
 CREATE TABLE ops.ai_agents(id text,name text,active boolean,deleted_at timestamptz,config jsonb,updated_at timestamptz DEFAULT now(),created_at timestamptz DEFAULT now());INSERT INTO ops.ai_agents(id,name,active,config) VALUES('agent','Agente',true,'{"channels":["madame"]}');
 CREATE TABLE ops.audit_events(id text,actor_id text,action text,record_id text,details jsonb,created_at timestamptz DEFAULT now());
 CREATE TABLE messaging.messages(id text,cycle_id text,author text,created_at timestamptz DEFAULT now());
 CREATE TABLE integration.outbox(conversation_id text,state text);
 CREATE TABLE integration.jobs(id text,conversation_id text,cycle_id text,version int,input_id text UNIQUE,state text DEFAULT 'pending',attempts int DEFAULT 0,lease_token text,lease_until timestamptz,last_error text,available_at timestamptz DEFAULT now());`);
 for(const [id,state,region] of [['current','ai','Luziânia'],['human','waiting','Luziânia'],['external','ai','Sem cobertura'],['uncertain','ai','Luziânia']]){
 await db.query('INSERT INTO crm.contacts VALUES($1,$2)',[id,region]);await db.query('INSERT INTO attendance.conversations(id,state,active_cycle_id,state_version,contact_id) VALUES($1,$2,$1,1,$1)',[id,state]);await db.query("INSERT INTO crm.commercial_requests(id,conversation_id,cycle_id,agent_id,dispatch_state,data) VALUES($1,$1,$1,'agent','pending','{\"review\":{\"reason\":\"missing_location\"}}')",[id]);await db.query("INSERT INTO messaging.messages(id,cycle_id,author) VALUES($1,$1,'client')",[id]);await db.query("INSERT INTO integration.jobs(id,conversation_id,cycle_id,version,input_id,state) VALUES($1,$1,$1,1,$1,'done')",[id]);}
 await db.exec("INSERT INTO integration.outbox VALUES('uncertain','uncertain');");
 const sql=async(text:string,args?:any[])=>/pg_advisory_xact_lock/.test(text)?{rows:[],rowCount:1}:db.query(text,args);(pool as any).query=sql;(pool as any).connect=async()=>({query:sql,release(){}});
 await queueCoverageRecovery(true);assert.equal((await db.query<any>("SELECT state FROM integration.jobs WHERE id='current'")).rows[0].state,'pending');
 assert.ok((await db.query<any>("SELECT state FROM integration.jobs WHERE id<>'current'")).rows.every(row=>row.state==='done'));
 await db.exec("UPDATE integration.jobs SET state='done' WHERE id='current'");await queueCoverageRecovery(true);assert.equal((await db.query<any>("SELECT state FROM integration.jobs WHERE id='current'")).rows[0].state,'done');
 assert.equal((await db.query<any>("SELECT count(*)::int n FROM ops.audit_events WHERE action='commercial.coverage-recovery-queued'")).rows[0].n,1);
 }finally{pool.connect=connect;pool.query=query;if(instance===undefined)delete process.env.EVOLUTION_INSTANCE;else process.env.EVOLUTION_INSTANCE=instance;await db.close();}
});
