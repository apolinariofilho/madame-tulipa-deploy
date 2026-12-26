import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {handoffWithNotice,dispatchStateMatches,needsHumanReply} from '../apps/worker/handoff.js';

test('incerteza e eco da pergunta pedem atendimento humano',()=>{
 assert.equal(needsHumanReply('TEM COMODATO?','Tem comodato?'),true);
 assert.equal(needsHumanReply('[ENCAMINHAR_HUMANO]','Tem comodato?'),true);
 assert.equal(needsHumanReply('Não tenho informação confirmada sobre isso.','Tem comodato?'),true);
 assert.equal(needsHumanReply('O kit inclui a chopeira.','Inclui chopeira?'),false);
});

test('encaminhamento cancela fila e permite apenas um aviso em espera; IA exige reatribuição',async()=>{
 const db=new PGlite();try{
  await db.exec(await readFile(new URL('../infra/001_initial.sql',import.meta.url),'utf8'));
  await db.exec(await readFile(new URL('../infra/002_outbox_input.sql',import.meta.url),'utf8'));
  const contact=randomUUID(),id=randomUUID(),cycle=randomUUID(),input=randomUUID(),old=randomUUID();
  await db.query("INSERT INTO crm.contacts(id,name,phone) VALUES($1,'Cliente','5511999999999')",[contact]);
  await db.query('INSERT INTO attendance.conversations(id,contact_id) VALUES($1,$2)',[id,contact]);
  await db.query('INSERT INTO attendance.cycles(id,conversation_id) VALUES($1,$2)',[cycle,id]);
  await db.query('UPDATE attendance.conversations SET active_cycle_id=$2 WHERE id=$1',[id,cycle]);
  await db.query("INSERT INTO messaging.messages(id,conversation_id,cycle_id,author,body) VALUES($1,$2,$3,'client','Tem desconto?'),($4,$2,$3,'ai','Resposta antiga')",[input,id,cycle,old]);
  await db.query('INSERT INTO integration.jobs(id,conversation_id,cycle_id,version,input_id) VALUES($1,$2,$3,1,$4)',[randomUUID(),id,cycle,input]);
  await db.query("INSERT INTO integration.outbox(id,conversation_id,cycle_id,version,message_id,recipient,body,input_id) VALUES($1,$2,$3,1,$4,'5511999999999','Resposta antiga',$5)",[randomUUID(),id,cycle,old,input]);
  assert.equal(await handoffWithNotice(db as any,{id,active_cycle_id:cycle},'5511999999999','Encaminhei ao representante.',input,'REPRESENTATIVE_FORWARDED'),true);
  assert.equal(await handoffWithNotice(db as any,{id,active_cycle_id:cycle},'5511999999999','Outro aviso',input,'REPRESENTATIVE_FORWARDED'),false);
  assert.equal((await db.query<any>('SELECT state FROM attendance.conversations WHERE id=$1',[id])).rows[0].state,'waiting');
  assert.equal((await db.query<any>('SELECT state FROM integration.jobs')).rows[0].state,'cancelled');
  const pending=(await db.query<any>("SELECT o.*,c.state conversation_state,c.state_version,c.active_cycle_id,m.author,EXISTS(SELECT 1 FROM ops.audit_events e WHERE e.action='attendance.handoff-notice' AND e.record_id=m.id::text) handoff_notice FROM integration.outbox o JOIN attendance.conversations c ON c.id=o.conversation_id JOIN messaging.messages m ON m.id=o.message_id WHERE o.state='pending'")).rows;
  assert.equal(pending.length,1);assert.equal(dispatchStateMatches(pending[0],randomUUID()),true);
  assert.equal(dispatchStateMatches({...pending[0],handoff_notice:false},input),false);
  assert.equal(dispatchStateMatches({...pending[0],conversation_state:'human'},input),false);
  assert.equal(dispatchStateMatches({...pending[0],conversation_state:'ai',handoff_notice:false},input),true);
  assert.equal(dispatchStateMatches({...pending[0],state_version:99},input),false);
 }finally{await db.close();}
});
