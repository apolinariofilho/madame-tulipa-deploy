import {enabledInstanceNames,sendingInstanceNames,deferInstance,conversationInstance} from '../api/channel-routing.js';
import {dispatchStateMatches} from './handoff.js';
import {activeChannelAgent} from '../api/channel-agent.js';
import {guardedFetch} from '../api/network-policy.js';
import {advanceCRM} from '../api/crm-automation.js';
import {pool} from '../api/db.js';
export async function dispatch(humanOnly=false){
 if(process.env.EVOLUTION_DISABLED==='true')return false;
 if(process.env.ENABLE_EXTERNAL_SENDS!=='true'||!process.env.EVOLUTION_URL||!process.env.EVOLUTION_API_KEY)return false;
 const available=await sendingInstanceNames();if(!available.length)return false;
 const {rows:[candidate]}=await pool.query("SELECT o.id,o.conversation_id FROM integration.outbox o JOIN messaging.messages outgoing ON outgoing.id=o.message_id WHERE o.state='pending' AND o.available_at<=now() AND EXISTS(SELECT 1 FROM attendance.conversations route WHERE route.id=o.conversation_id AND route.channel_instance=ANY($2::text[])) AND ($1::boolean=false OR outgoing.author='agent') AND NOT EXISTS(SELECT 1 FROM integration.outbox uncertain WHERE uncertain.conversation_id=o.conversation_id AND uncertain.state='uncertain') ORDER BY o.created_at LIMIT 1",[humanOnly,available]);if(!candidate)return false;
 const instance=await conversationInstance(candidate.conversation_id);if(!(await enabledInstanceNames()).includes(instance))return false;
 const db=await pool.connect();let locked=false;let agentLocked=false;
 try{
 await db.query("SELECT pg_advisory_lock_shared(hashtextextended('ai-agents',0))");agentLocked=true;
 await db.query('SELECT pg_advisory_lock(hashtextextended($1,0))',[candidate.conversation_id]);locked=true;
 await db.query('BEGIN');
 const {rows:[o]}=await db.query("SELECT o.*,c.contact_id,c.state conversation_state,c.state_version,c.active_cycle_id,m.author,EXISTS(SELECT 1 FROM ops.audit_events e WHERE e.action='attendance.handoff-notice' AND e.record_id=m.id::text) handoff_notice,EXISTS(SELECT 1 FROM ops.audit_events e WHERE e.action='post-sale.message' AND e.record_id=m.id::text) post_sale_notice,a.data attachment_data,a.name attachment_name,a.mime attachment_mime,a.kind attachment_kind FROM integration.outbox o JOIN attendance.conversations c ON c.id=o.conversation_id JOIN messaging.messages m ON m.id=o.message_id LEFT JOIN messaging.attachments a ON a.message_id=m.id WHERE o.id=$1 AND o.state='pending' FOR UPDATE OF o",[candidate.id]);
 if(!o){await db.query('COMMIT');return true;}
 if(o.post_sale_notice){const allowed=(await db.query("SELECT 1 FROM crm.post_sale_runs f JOIN ops.post_sale_settings s ON s.id='default' WHERE s.enabled AND f.last_message_id=$1 AND f.state IN('active','completed')",[o.message_id])).rows[0];if(!allowed){await db.query("UPDATE integration.outbox SET state='cancelled' WHERE id=$1",[o.id]);await db.query("UPDATE messaging.messages SET status='cancelled' WHERE id=$1",[o.message_id]);await db.query('COMMIT');return true;}}
 if(o.author==='ai'&&!o.handoff_notice&&!o.post_sale_notice&&!(await activeChannelAgent(db,instance))){await db.query("UPDATE integration.outbox SET state='cancelled' WHERE id=$1",[o.id]);await db.query("UPDATE messaging.messages SET status='cancelled' WHERE id=$1",[o.message_id]);await db.query('COMMIT');return true;}
 const latest=o.author==='ai'?(await db.query("SELECT id FROM messaging.messages WHERE cycle_id=$1 AND author='client' ORDER BY created_at DESC LIMIT 1",[o.cycle_id])).rows[0]:null;
 const uncertain=(await db.query("SELECT 1 FROM integration.outbox WHERE conversation_id=$1 AND state='uncertain'",[o.conversation_id])).rowCount;
 if(uncertain){await db.query('COMMIT');return false;}
 if(!dispatchStateMatches(o,latest?.id)){await db.query("UPDATE integration.outbox SET state='cancelled' WHERE id=$1",[o.id]);await db.query("UPDATE messaging.messages SET status='cancelled' WHERE id=$1",[o.message_id]);await db.query('COMMIT');return true;}
 // Verify channel before changing the durable dispatch state.
 await db.query('COMMIT');
 const status=await guardedFetch(`${process.env.EVOLUTION_URL}/instance/connectionState/${encodeURIComponent(instance)}`,{headers:{apikey:process.env.EVOLUTION_API_KEY!},signal:AbortSignal.timeout(5000)});
 if(!status.ok||(await status.json() as any).instance?.state!=='open'){deferInstance(instance);return false;}
 // A crash after this commit remains uncertain; never blindly retry it.
 await db.query("UPDATE integration.outbox SET state='uncertain',attempts=attempts+1 WHERE id=$1",[o.id]);
 try{const isAudio=o.attachment_data&&o.attachment_kind==='audio';const payload=isAudio?{number:o.recipient,audio:o.attachment_data.toString('base64'),encoding:true}:o.attachment_data?{number:o.recipient,mediatype:o.attachment_kind,mimetype:o.attachment_mime,fileName:o.attachment_name,caption:o.body,media:o.attachment_data.toString('base64')}:{number:o.recipient,text:o.body};const endpoint=isAudio?'sendWhatsAppAudio':o.attachment_data?'sendMedia':'sendText';const response=await guardedFetch(`${process.env.EVOLUTION_URL}/message/${endpoint}/${encodeURIComponent(instance)}`,{method:'POST',headers:{apikey:process.env.EVOLUTION_API_KEY!,'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(o.attachment_data?60000:10000)});
 if(!response.ok)throw Error('SEND_UNCERTAIN');const data=await response.json() as any;
 await db.query('BEGIN');await db.query("UPDATE integration.outbox SET state='accepted',external_id=$2 WHERE id=$1",[o.id,data.key?.id||null]);await db.query("UPDATE messaging.messages SET status='accepted' WHERE id=$1",[o.message_id]);if(!o.handoff_notice&&!o.post_sale_notice)await advanceCRM(db,o.contact_id,o.conversation_id,'qualified','Primeira resposta de atendimento enviada',o.input_id);await db.query('COMMIT');
 }catch{await db.query('ROLLBACK').catch(()=>{});await db.query("UPDATE messaging.messages SET status='uncertain' WHERE id=$1",[o.message_id]);}
 }catch{deferInstance(instance);await db.query('ROLLBACK').catch(()=>{});console.error('{"event":"dispatch.failed"}');}
 finally{if(agentLocked)await db.query("SELECT pg_advisory_unlock_shared(hashtextextended('ai-agents',0))").catch(()=>{});if(locked)await db.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',[candidate.conversation_id]).catch(()=>{});db.release();}
 return true;
}
