import {test} from 'node:test';import assert from 'node:assert/strict';import {PGlite} from '@electric-sql/pglite';import {advanceCRM,conversationStage} from '../apps/api/crm-automation.js';
import {moveToCoverageReview,restoreCoverageQualification} from '../apps/api/coverage-review.js';
test('conversa não presume negociação ou venda',()=>{assert.equal(conversationStage('20 litros'),'qualified');assert.equal(conversationStage('quero fechar o pedido'),'qualified');assert.equal(conversationStage('oi'),'qualified');assert.equal(conversationStage(''),null);});
test('falta de localização permanece em qualificação; cobertura corrigida reabre apenas perda automática',async()=>{
 const db=new PGlite();try{await db.exec(`CREATE SCHEMA crm;CREATE SCHEMA ops;
 CREATE TABLE crm.pipeline_columns(id text,name text,stage text,position int,purpose text,created_at timestamptz DEFAULT now(),deleted_at timestamptz);
 CREATE TABLE crm.opportunities(id text,contact_id text,stage text,column_id text,created_at timestamptz DEFAULT now());
 CREATE TABLE ops.audit_events(id text,actor_id text,action text,record_id text,details jsonb,created_at timestamptz DEFAULT now());
 INSERT INTO crm.pipeline_columns(id,stage,position) VALUES('new','new',0),('qualified','qualified',1),('won','won',2),('lost','lost',3);
 INSERT INTO crm.opportunities VALUES('op','contact','new','new',now());`);
 await moveToCoverageReview(db as any,'contact','conversation','missing_location');assert.equal((await db.query<any>('SELECT stage FROM crm.opportunities')).rows[0].stage,'qualified');
 await moveToCoverageReview(db as any,'contact','conversation','no_coverage');assert.equal((await db.query<any>('SELECT stage FROM crm.opportunities')).rows[0].stage,'lost');
 assert.equal(await restoreCoverageQualification(db as any,'contact','conversation','Luziânia'),true);assert.equal((await db.query<any>('SELECT stage FROM crm.opportunities')).rows[0].stage,'qualified');
 await db.exec(`UPDATE crm.opportunities SET stage='lost',column_id='lost';INSERT INTO ops.audit_events(action,record_id,details,created_at) VALUES('opportunity.stage','op','{"stage":"lost"}',now()+interval '1 second');`);
 assert.equal(await restoreCoverageQualification(db as any,'contact','conversation','Luziânia'),false);
 }finally{await db.close();}
});
test('funil avança de novo para qualificação e encaminhamento ganho; sem cobertura é perdido',async()=>{const db=new PGlite();try{await db.exec(`CREATE SCHEMA crm;CREATE SCHEMA ops;CREATE TABLE crm.pipeline_columns(id text PRIMARY KEY,name text,stage text,position int,purpose text,created_at timestamptz DEFAULT now(),deleted_at timestamptz);CREATE TABLE crm.opportunities(id text PRIMARY KEY,contact_id text,stage text,column_id text,created_at timestamptz DEFAULT now());CREATE TABLE ops.audit_events(id text,actor_id text,action text,record_id text,details jsonb);INSERT INTO crm.pipeline_columns(id,name,stage,position) VALUES('new','Novo','new',0),('qualified','Qualificação','qualified',1),('won','Ganho','won',2),('lost','Perdido','lost',3);INSERT INTO crm.opportunities VALUES('op','contact','new','new',now());`);const run=async(stage:'qualified'|'won'|'lost')=>{await db.exec('BEGIN');try{const result=await advanceCRM(db as any,'contact','conversation',stage,'teste');await db.exec('COMMIT');return result;}catch(e){await db.exec('ROLLBACK');throw e;}};assert.equal(await run('qualified'),true);assert.equal(await run('qualified'),false);assert.equal(await run('won'),true);assert.equal((await db.query<any>('SELECT stage FROM crm.opportunities')).rows[0].stage,'won');assert.equal(await run('qualified'),false);await db.exec("UPDATE crm.opportunities SET stage='qualified',column_id='qualified'");assert.equal(await run('lost'),true);assert.equal((await db.query<any>('SELECT column_id FROM crm.opportunities')).rows[0].column_id,'lost');assert.equal(await run('won'),false);}finally{await db.close();}});

test('migração reduz o funil a quatro colunas sem perder oportunidades',async()=>{
 const {readFile}=await import('node:fs/promises');const db=new PGlite();try{
 await db.exec(`CREATE SCHEMA crm;CREATE SCHEMA attendance;CREATE SCHEMA messaging;
 CREATE TABLE crm.pipeline_columns(id text PRIMARY KEY,name text,stage text,position int,purpose text,deleted_at timestamptz,created_at timestamptz DEFAULT now());
 CREATE TABLE crm.opportunities(id text PRIMARY KEY,contact_id text,stage text,column_id text,created_at timestamptz DEFAULT now()-interval '1 hour');
 CREATE TABLE crm.commercial_requests(contact_id text,created_at timestamptz DEFAULT now(),dispatch_state text,data jsonb);
 CREATE TABLE attendance.conversations(id text,contact_id text);CREATE TABLE messaging.messages(conversation_id text,author text,status text);
 INSERT INTO crm.pipeline_columns(id,name,stage,position,purpose) VALUES('new','Novo','new',0,NULL),('qualified','Em qualificação','qualified',1,NULL),('referred','Encaminhado','referred',2,NULL),('negotiation','Negociação','negotiation',3,NULL),('won','Ganho','won',4,NULL),('coverage-review','Sem viabilidade','qualified',5,'coverage_review'),('lost','Perdido','lost',6,NULL);
 INSERT INTO crm.opportunities(id,contact_id,stage,column_id) VALUES('a','a','new','new'),('b','b','negotiation','negotiation'),('c','c','qualified','coverage-review'),('d','d','referred','referred');
 INSERT INTO crm.commercial_requests(contact_id,dispatch_state,data) VALUES('d','accepted','{}');`);
 await db.exec(await readFile(new URL('../infra/018_simple_funnel.sql',import.meta.url),'utf8'));
 assert.deepEqual((await db.query<any>('SELECT name FROM crm.pipeline_columns WHERE deleted_at IS NULL ORDER BY position')).rows.map(r=>r.name),['Novo','Qualificação','Ganho','Perdido']);
 assert.deepEqual((await db.query<any>('SELECT stage FROM crm.opportunities ORDER BY id')).rows.map(r=>r.stage),['new','qualified','lost','won']);
 assert.equal((await db.query<any>('SELECT count(*)::int n FROM crm.opportunities')).rows[0].n,4);
 }finally{await db.close();}
});
