import {enabledInstanceNames,sendingInstanceNames,deferInstance,conversationInstance} from '../api/channel-routing.js';
import {representativeLanguage} from '../../packages/contracts/commercial-language.js';
import {regionCandidates} from './region-match.js';
import {advanceCRM} from '../api/crm-automation.js';
import {handoffWithNotice} from './handoff.js';
import {nextCommercialDetail} from './commercial-details.js';
import {randomUUID} from 'node:crypto';
import {pool,audit} from '../api/db.js';
import {activeChannelAgent} from '../api/channel-agent.js';
import {guardedFetch} from '../api/network-policy.js';
import {consultantSummary,reviewSummary} from './commercial-flow.js';
import {validPlan} from './barrel-plan.js';
export async function dispatchConsultant(){
 if(process.env.EVOLUTION_DISABLED==='true'||process.env.ENABLE_EXTERNAL_SENDS!=='true'||!process.env.EVOLUTION_URL||!process.env.EVOLUTION_API_KEY)return false;
 const reviewSettings=(await pool.query("SELECT review_name name,review_phone phone FROM ops.ai_preferences WHERE id='assistant'")).rows[0];
 const reviewConfigured=!!reviewSettings?.name&&/^\d{10,15}$/.test(reviewSettings?.phone||'');
 const available=await sendingInstanceNames();if(!available.length)return false;
 const candidate=(await pool.query("SELECT id,conversation_id FROM crm.commercial_requests WHERE dispatch_state='pending' AND EXISTS(SELECT 1 FROM attendance.conversations route WHERE route.id=conversation_id AND route.channel_instance=ANY($3::text[])) AND (NOT(data ? 'review') OR $1::boolean) AND ($2::timestamptz IS NULL OR confirmed_input_id IN(SELECT id FROM messaging.messages WHERE created_at >= $2::timestamptz)) ORDER BY created_at LIMIT 1",[reviewConfigured,process.env.APP_LOCAL_AI_ACTIVATED_AT||null,available])).rows[0];if(!candidate)return false;
 const instance=await conversationInstance(candidate.conversation_id);if(!(await enabledInstanceNames()).includes(instance))return false;
 const db=await pool.connect();let locked=false,agents=false,claimed=false;
 try{
  await db.query("SELECT pg_advisory_lock_shared(hashtextextended('ai-agents',0))");agents=true;
  await db.query('SELECT pg_advisory_lock(hashtextextended($1,0))',[candidate.conversation_id]);locked=true;await db.query('BEGIN');
  const r=(await db.query("SELECT r.*,c.state,c.state_version,c.active_cycle_id,p.phone,p.region contact_region,p.name contact_name FROM crm.commercial_requests r JOIN attendance.conversations c ON c.id=r.conversation_id JOIN crm.contacts p ON p.id=r.contact_id WHERE r.id=$1 AND r.dispatch_state='pending' FOR UPDATE OF r",[candidate.id])).rows[0];
  if(!r){await db.query('COMMIT');return false;}
  const agent=await activeChannelAgent(db,instance);
  if(r.state!=='ai'||r.active_cycle_id!==r.cycle_id||!agent||agent.id!==r.agent_id){await db.query("UPDATE crm.commercial_requests SET dispatch_state='cancelled',updated_at=now() WHERE id=$1",[r.id]);await audit(db,null,'commercial.forward-cancelled',r.id,{reason:'ATTENDANCE_OR_AGENT_CHANGED'});await db.query('COMMIT');return true;}
  const catalog=(await db.query('SELECT id,name,region,price,consultant_name,consultant_phone FROM crm.products WHERE active FOR SHARE')).rows;
  const isReview=!!r.data.review;if(isReview&&regionCandidates(r.contact_region||'',[...new Set(catalog.filter(p=>p.consultant_name&&/^\d{10,15}$/.test((p.consultant_phone||'').replace(/\D/g,''))).map(p=>String(p.region)))]).length===1){await db.query('COMMIT');return false;}const isDiscount=!!r.data.discountRequest&&r.phase==='discount-review';
  const live=isReview?{phone:reviewSettings.phone,consultant:reviewSettings.name,region:r.data.review.location,total:null}:r.data.plan;
  if(!live||(!isReview&&(!validPlan(live,catalog)||(!isDiscount&&nextCommercialDetail(r.data)!=='confirm')||!r.confirmed_input_id))){await db.query("UPDATE crm.commercial_requests SET dispatch_state='cancelled',updated_at=now() WHERE id=$1",[r.id]);await db.query("UPDATE attendance.conversations SET state='waiting',state_version=state_version+1 WHERE id=$1",[r.conversation_id]);await audit(db,null,'commercial.forward-cancelled',r.id,{reason:'REFERENCE_CHANGED_REQUIRES_REVIEW'});await db.query('COMMIT');return true;}
  await db.query('COMMIT');
  const headers={apikey:process.env.EVOLUTION_API_KEY!};
  const status=await guardedFetch(process.env.EVOLUTION_URL+'/instance/connectionState/'+encodeURIComponent(instance),{headers,signal:AbortSignal.timeout(5000)});
  if(!status.ok||(await status.json() as any).instance?.state!=='open'){deferInstance(instance);return false;}
  // Persist uncertainty before sending. A timeout/crash must never send the same customer's details twice.
  await db.query("UPDATE crm.commercial_requests SET dispatch_state='uncertain',updated_at=now() WHERE id=$1",[r.id]);claimed=true;
  const response=await guardedFetch(process.env.EVOLUTION_URL+'/message/sendText/'+encodeURIComponent(instance),{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({number:live.phone,text:representativeLanguage(isReview?reviewSummary(r.data,{name:r.contact_name,phone:r.phone},r.id):consultantSummary(r.data,r.phone,r.id,r.contact_name))}),signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error('CONSULTANT_SEND_UNCERTAIN');const result=await response.json() as any;if(!result.key?.id)throw Error('CONSULTANT_SEND_UNCERTAIN');
  await db.query('BEGIN');await db.query("UPDATE crm.commercial_requests SET dispatch_state='accepted',external_id=$2,phase=CASE WHEN data ? 'review' THEN 'review-forwarded' ELSE 'forwarded' END,data=CASE WHEN data ? 'review' THEN jsonb_set(data,'{reviewExternalId}',to_jsonb($2::text)) ELSE data END,updated_at=now() WHERE id=$1 AND dispatch_state='uncertain'",[r.id,result.key.id]);
  const last=(await db.query("SELECT id FROM messaging.messages WHERE cycle_id=$1 AND author='client' ORDER BY created_at DESC LIMIT 1",[r.cycle_id])).rows[0];
  const text=isDiscount?'Encaminhei seu pedido de avaliação de desconto ao representante. Ele vai analisar e continuar com você pelo WhatsApp. O valor cadastrado permanece válido, sem desconto confirmado.':isReview?'Obrigado pelo contato! Seus dados foram encaminhados ao responsável pela avaliação de atendimento. Ele verificará a possibilidade de atender você; ainda não há cobertura ou prazo confirmados.':'Registro feito, '+r.data.name.split(/\s+/)[0]+'! Seus dados foram enviados. Em alguns instantes, um dos nossos representantes vai dar continuidade com você. Obrigado!';
  if(!isReview)await advanceCRM(db,r.contact_id,r.conversation_id,'won','Encaminhamento confirmado ao representante',r.confirmed_input_id);
  await handoffWithNotice(db,{id:r.conversation_id,active_cycle_id:r.cycle_id},r.phone,text,last.id,'REPRESENTATIVE_FORWARDED');
  await audit(db,null,isReview?'commercial.review-accepted':'commercial.consultant-accepted',r.id,{externalId:result.key.id,contactId:r.contact_id,conversationId:r.conversation_id,total:live.total});await db.query('COMMIT');
 }catch{deferInstance(instance);await db.query('ROLLBACK').catch(()=>{});console.error(JSON.stringify({event:claimed?'commercial.send_uncertain':'commercial.dispatch_deferred'}));}
 finally{if(locked)await db.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',[candidate.conversation_id]).catch(()=>{});if(agents)await db.query("SELECT pg_advisory_unlock_shared(hashtextextended('ai-agents',0))").catch(()=>{});db.release();}
 return true;
}
