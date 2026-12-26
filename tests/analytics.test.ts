import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {analytics} from '../apps/api/analytics.js';
import {inInbox,inChatInbox} from '../packages/contracts/inbox.js';
test('caixa de entrada mantém finalizados apenas no arquivo; pendente inclui fila e atendente',()=>{assert.equal(inInbox('closed','all'),false);assert.equal(inInbox('closed','archived'),true);assert.equal(inInbox('human','pending'),true);assert.equal(inInbox('waiting','pending'),true);assert.equal(inInbox('ai','pending'),false);assert.equal(inInbox('human','archived'),false);});
test('indicadores agregam além de 200 registros, distinguem ciclos e respeitam a carteira',async()=>{const db=new PGlite();try{await db.exec(await readFile(new URL('../infra/001_initial.sql',import.meta.url),'utf8'));await db.exec(await readFile(new URL('../infra/004_pipeline_columns.sql',import.meta.url),'utf8'));
 await db.exec('CREATE TABLE crm.post_sale_runs(contact_id uuid,state text,scheduled_at timestamptz);CREATE TABLE crm.commercial_requests(id uuid,contact_id uuid,data jsonb,dispatch_state text,updated_at timestamptz DEFAULT now())');
 const uid=randomUUID(),contact=randomUUID(),conversation=randomUUID(),cycle=randomUUID();
 await db.query("INSERT INTO identity.users(id,name,email,password_hash,role,regions) VALUES($1,'Ana','ana@example.test','hash','agent',ARRAY['SP'])",[uid]);
 await db.query("INSERT INTO crm.contacts(id,name,phone,region) VALUES($1,'Contato','5511999999999','SP')",[contact]);
 await db.query("INSERT INTO attendance.conversations(id,contact_id,state) VALUES($1,$2,'closed')",[conversation,contact]);
 await db.query("INSERT INTO attendance.cycles(id,conversation_id,opened_at,closed_at,closed_by) VALUES($1,$2,now()-interval '1 hour',now(),$3)",[cycle,conversation,uid]);
 for(let i=0;i<205;i++)await db.query("INSERT INTO crm.opportunities(id,contact_id,title,stage,source) VALUES($1,$2,'Interesse',$3,'WhatsApp')",[randomUUID(),contact,i===0?'won':i===1?'lost':'new']);
 // An old contact with a recently closed cycle checks the distinction between cohorts and closures.
 const oldContact=randomUUID(),oldConversation=randomUUID();await db.query("INSERT INTO crm.contacts(id,name,phone,region,created_at) VALUES($1,'Antigo','5511888888888','SP',now()-interval '100 days')",[oldContact]);await db.query("INSERT INTO attendance.conversations(id,contact_id,state) VALUES($1,$2,'closed')",[oldConversation,oldContact]);await db.query("INSERT INTO attendance.cycles(id,conversation_id,opened_at,closed_at) VALUES($1,$2,now()-interval '100 days',now())",[randomUUID(),oldConversation]);
 const adapter={query:async(sql:string,args:unknown[])=>db.query(sql,args)} as any;
 const actor={id:uid,name:'Ana',role:'agent' as const,regions:['SP']};
 await db.query("INSERT INTO crm.commercial_requests(id,contact_id,data,dispatch_state) VALUES($1,$2,'{\"plan\":{\"total\":470}}','accepted'),($3,$2,'{\"plan\":{\"total\":590}}','pending')",[randomUUID(),contact,randomUUID()]);
 const r=await analytics(adapter,actor,7);assert.equal(Number(r.totals.forwardedValue),470);assert.equal(Number(r.totals.forwardedCount),1);assert.equal(Number(r.totals.revenue),0);
 assert.equal(r.totals.opportunities,205);assert.equal(r.totals.openOpportunities,203);assert.equal(r.totals.won,1);assert.equal(r.totals.lost,1);assert.equal(r.totals.cyclesFinished,2);assert.equal(r.totals.cyclesStarted,1);assert.equal(r.totals.cohortCompleted,1);assert.equal(r.totals.newContacts,1);assert.equal(r.daily.length,7);assert.equal(r.funnel.find((x:any)=>x.stage==='new').count,203);
 const all=await analytics(adapter,actor,null);assert.equal(all.daily.length,90);assert.equal(all.totals.contacts,2);
 const forbidden=await analytics(adapter,{...actor,regions:['RJ']},7);assert.equal(Number(forbidden.totals.forwardedValue),0);assert.equal(forbidden.totals.contacts,0);assert.equal(forbidden.totals.cyclesFinished,0);assert.deepEqual(forbidden.sources,[]);
 }finally{await db.close();}});

test('filtros do chat separam pendentes equipe e meus sem mostrar finalizados',()=>{assert.equal(inChatInbox('ai','pending',null,'a'),true);assert.equal(inChatInbox('waiting','pending',null,'a'),true);assert.equal(inChatInbox('human','pending','a','a'),false);assert.equal(inChatInbox('human','mine','a','a'),true);assert.equal(inChatInbox('human','mine','b','a'),false);assert.equal(inChatInbox('human','attending','b','a'),true);assert.equal(inChatInbox('human','attending','a','a'),false);assert.equal(inChatInbox('closed','mine','a','a'),false);});
