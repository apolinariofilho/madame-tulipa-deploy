import {deleteContact} from '../apps/api/delete-contact.js';
import {queueStalledReviews} from '../apps/worker/stalled-reviews.js';
// Runs only against the isolated integration database and mock Evolution server.
import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import {pool} from '../apps/api/db.js';import {loadLocalSettings} from '../apps/api/settings.js';
import {inbound} from '../apps/api/service.js';import {aiJob} from '../apps/worker/ai-job.js';import {dispatchConsultant} from '../apps/worker/consultant-dispatch.js';import {mirrorWhatsAppOutgoing} from '../apps/worker/outgoing-sync.js';
if(process.env.NODE_ENV!=='test'||!process.env.DATABASE_URL?.includes('/tulipa_test'))throw Error('ISOLATED_TEST_ONLY');
try{
 await loadLocalSettings();await pool.query("UPDATE integration.jobs SET state='cancelled' WHERE state IN('pending','running')");
 await pool.query("UPDATE ops.ai_preferences SET enabled=true WHERE id='assistant'");
 const region='Teste Comercial',phone='5561999001100',consultant='5561999002200';
 for(const [size,price] of [[30,470],[50,590]])await pool.query('INSERT INTO crm.products(id,name,region,price,consultant_name,consultant_phone) VALUES($1,$2,$3,$4,$5,$6)',[randomUUID(),'Teste Barril '+size+' L',region,price,'Consultor teste',consultant]);
 const say=async(text:string)=>{const id=randomUUID();await inbound({eventId:id,messageId:id,phone,name:'Cliente teste',text,timestamp:Date.now()});await aiJob();const r=(await pool.query('SELECT r.* FROM crm.commercial_requests r JOIN crm.contacts p ON p.id=r.contact_id WHERE p.phone=$1',[phone])).rows[0];assert.ok(r,'draft persisted');return r;};
 let r=await say('Quero 80 litros em '+region);assert.equal(r.phase,'name');assert.equal(r.data.plan.total,1060);
 r=await say('João da Silva');assert.equal(r.phase,'cpf');
 r=await say('52998224725');assert.equal(r.phase,'eventType');
 r=await say('Aniversário para 40 pessoas');assert.equal(r.phase,'date');
 r=await say('22/12/2030 às 18h');assert.equal(r.phase,'address');
 r=await say('Rua do Teste, 123, Centro https://maps.app.goo.gl/EventoTeste');assert.equal(r.phase,'paymentPreference');assert.equal(r.dispatch_state,'draft');assert.equal(await dispatchConsultant(),false,'no send before required payment preference');
 r=await say('Pix');assert.equal(r.dispatch_state,'pending');
 await dispatchConsultant();r=(await pool.query('SELECT * FROM crm.commercial_requests WHERE id=$1',[r.id])).rows[0];assert.equal(r.dispatch_state,'accepted');assert.ok(r.external_id);assert.equal((await pool.query('SELECT state FROM attendance.conversations WHERE id=$1',[r.conversation_id])).rows[0].state,'waiting','representative forwarding pauses AI');
 const before=(await pool.query('SELECT count(*) FROM crm.contacts')).rows[0].count;assert.equal(await mirrorWhatsAppOutgoing({key:{id:r.external_id,remoteJid:consultant+'@s.whatsapp.net',fromMe:true},message:{conversation:'Resumo'},messageTimestamp:Math.floor(Date.now()/1000)},process.env.EVOLUTION_INSTANCE!),false);assert.equal((await pool.query('SELECT count(*) FROM crm.contacts')).rows[0].count,before,'notification echo must not create consultant lead');
 assert.equal(await dispatchConsultant(),false,'no duplicate forward');
 // A deliberate return to AI answers follow-up questions without restarting qualification or forwarding twice.
 await pool.query("UPDATE attendance.conversations SET state='ai',state_version=state_version+1 WHERE id=$1",[r.conversation_id]);
 const dispatchId=r.external_id;r=await say('Olá, pode me ajudar?');assert.equal(r.phase,'forwarded');assert.equal(r.dispatch_state,'accepted');assert.equal(r.external_id,dispatchId);assert.equal(await dispatchConsultant(),false);
 const followup=(await pool.query("SELECT body FROM messaging.messages WHERE conversation_id=$1 AND author='ai' ORDER BY created_at DESC LIMIT 1",[r.conversation_id])).rows[0];assert.match(followup.body,/Como posso ajudar/);assert.doesNotMatch(followup.body,/nome completo|CPF|já foi enviado/);
 const p=(await pool.query('SELECT * FROM crm.contacts WHERE id=$1',[r.contact_id])).rows[0];assert.equal(p.name,'João da Silva');assert.ok(p.location.includes('Rua do Teste'));
 assert.equal((await pool.query('SELECT stage FROM crm.opportunities WHERE contact_id=$1',[r.contact_id])).rows[0].stage,'won');
 assert.equal((await pool.query('SELECT count(*) FROM crm.sales WHERE contact_id=$1',[r.contact_id])).rows[0].count,'0','no invented completed sale');
 await pool.query("UPDATE ops.ai_preferences SET review_name='',review_phone='',review_wait_minutes=30 WHERE id='assistant'");
 const reviewPhone='5561999003300';
 async function reviewSay(text:string){const id=randomUUID();await inbound({eventId:id,messageId:id,phone:reviewPhone,name:'Cliente sem cobertura',text,timestamp:Date.now()});await aiJob();return (await pool.query('SELECT r.* FROM crm.commercial_requests r JOIN crm.contacts p ON p.id=r.contact_id WHERE p.phone=$1',[reviewPhone])).rows[0];}
 let review=await reviewSay('Moro em Cidade Sem Cobertura, quero 50 litros');assert.equal(review.phase,'review');assert.equal(review.dispatch_state,'pending');assert.equal(await dispatchConsultant(),false,'missing recipient does not send customer data');
 const column=(await pool.query('SELECT c.* FROM crm.pipeline_columns c JOIN crm.opportunities o ON o.column_id=c.id WHERE o.contact_id=$1',[review.contact_id])).rows[0];assert.equal(column.stage,'lost');
 await pool.query("UPDATE ops.ai_preferences SET review_name='Avaliação teste',review_phone='5561999004400' WHERE id='assistant'");await dispatchConsultant();review=(await pool.query('SELECT * FROM crm.commercial_requests WHERE id=$1',[review.id])).rows[0];assert.equal(review.dispatch_state,'accepted');assert.ok(review.data.reviewExternalId);assert.equal(await dispatchConsultant(),false,'review forwarded only once');
 // Explicit reassignment is required after a representative receives the request.
 await pool.query("UPDATE attendance.conversations SET state='ai',state_version=state_version+1 WHERE id=$1",[review.conversation_id]);
 review=await reviewSay('Na verdade quero 50 litros em Teste Comercial');assert.equal(review.phase,'name');assert.equal(review.data.review,undefined);assert.equal(review.dispatch_state,'draft');assert.equal((await pool.query('SELECT c.purpose FROM crm.pipeline_columns c JOIN crm.opportunities o ON o.column_id=c.id WHERE o.contact_id=$1',[review.contact_id])).rows[0].purpose,null);
 const stalledPhone='5561999005500',stalledInput=randomUUID();await inbound({eventId:stalledInput,messageId:stalledInput,phone:stalledPhone,text:'oi',timestamp:Date.now()});await aiJob();let stalled=(await pool.query('SELECT r.* FROM crm.commercial_requests r JOIN crm.contacts p ON p.id=r.contact_id WHERE p.phone=$1',[stalledPhone])).rows[0];assert.equal(stalled.phase,'quote');await pool.query("UPDATE crm.commercial_requests SET updated_at=now()-interval '31 minutes' WHERE id=$1",[stalled.id]);await pool.query("UPDATE attendance.conversations SET last_message_at=now()-interval '32 minutes' WHERE id=$1",[stalled.conversation_id]);await queueStalledReviews(true);stalled=(await pool.query('SELECT * FROM crm.commercial_requests WHERE id=$1',[stalled.id])).rows[0];assert.equal(stalled.phase,'review');assert.equal(stalled.data.review.reason,'missing_location');assert.equal(stalled.dispatch_state,'pending');await pool.query("UPDATE crm.commercial_requests SET dispatch_state='cancelled' WHERE id=$1",[stalled.id]);

 // A deleted contact cannot leak its old identity, state or commercial memory into a new cycle.
 const admin=(await pool.query("SELECT id FROM identity.users WHERE role='admin' AND active LIMIT 1")).rows[0];
 const oldContact=r.contact_id,oldConversation=r.conversation_id,oldCycle=r.cycle_id;
 const oldTimestamp=Date.now()-10000;
 await deleteContact({...admin,role:'admin'} as any,oldContact,{confirmation:'João da Silva'});
 for(const [table,field,value] of [['crm.contacts','id',oldContact],['attendance.conversations','id',oldConversation],['attendance.cycles','id',oldCycle],['messaging.messages','conversation_id',oldConversation],['integration.jobs','conversation_id',oldConversation],['integration.outbox','conversation_id',oldConversation],['crm.commercial_requests','contact_id',oldContact],['crm.opportunities','contact_id',oldContact]])assert.equal((await pool.query('SELECT count(*) FROM '+table+' WHERE '+field+'=$1',[value])).rows[0].count,'0',table+' erased');
 const stale=randomUUID();assert.equal((await inbound({eventId:stale,messageId:stale,phone,text:'30 litros em '+region,timestamp:oldTimestamp}) as any).ignored,true,'old incoming history remains erased');
 assert.equal(await mirrorWhatsAppOutgoing({key:{id:randomUUID(),remoteJid:phone+'@s.whatsapp.net',fromMe:true},message:{conversation:'Histórico antigo'},messageTimestamp:Math.floor(oldTimestamp/1000)},process.env.EVOLUTION_INSTANCE!),false,'old outgoing history remains erased');
 for(const greeting of ['opa!!','oii']){
  const input=randomUUID();await inbound({eventId:input,messageId:input,phone,text:greeting,timestamp:Date.now()+1500});
  const fresh=(await pool.query('SELECT c.*,p.region FROM attendance.conversations c JOIN crm.contacts p ON p.id=c.contact_id WHERE p.phone=$1',[phone])).rows[0];
  assert.notEqual(fresh.contact_id,oldContact);assert.notEqual(fresh.id,oldConversation);assert.notEqual(fresh.active_cycle_id,oldCycle);assert.equal(fresh.region,null);assert.equal(fresh.state,'ai');
  await pool.query("UPDATE integration.jobs SET state='cancelled' WHERE conversation_id<>$1 AND state IN('pending','running')",[fresh.id]);await aiJob();
  const response=(await pool.query("SELECT body FROM messaging.messages WHERE cycle_id=$1 AND author='ai'",[fresh.active_cycle_id])).rows;
  assert.equal(response.length,1);assert.match(response[0].body,/cidade será a entrega/);assert.doesNotMatch(response[0].body,/representante|João|1.060/);
  assert.equal((await pool.query('SELECT stage FROM crm.opportunities WHERE contact_id=$1',[fresh.contact_id])).rows[0].stage,'new');
  const resetDraft=(await pool.query('SELECT data FROM crm.commercial_requests WHERE cycle_id=$1',[fresh.active_cycle_id])).rows[0];assert.deepEqual(resetDraft.data,{});
  const freshContact=(await pool.query('SELECT name FROM crm.contacts WHERE id=$1',[fresh.contact_id])).rows[0];await deleteContact({...admin,role:'admin'} as any,fresh.contact_id,{confirmation:freshContact.name});
 }
 console.log('CONTACT_RESET_OK');
 console.log('COVERAGE_REVIEW_OK');console.log('COMMERCIAL_FLOW_OK');
}finally{await pool.end();}

