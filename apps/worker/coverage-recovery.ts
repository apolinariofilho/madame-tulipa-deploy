import {randomUUID} from 'node:crypto';
import {pool,tx,lock,audit} from '../api/db.js';
import {activeChannelAgent} from '../api/channel-agent.js';
import {regionCandidates} from './region-match.js';
let nextCheck=0;
/** Repair obsolete pending location reviews once, without touching human or already sent cases. */
export async function queueCoverageRecovery(force=false){
 if(!force&&Date.now()<nextCheck)return false;nextCheck=Date.now()+30000;
 const agent=await activeChannelAgent();if(!agent)return false;
 const regions=(await pool.query("SELECT DISTINCT region FROM crm.products WHERE active AND consultant_name<>'' AND regexp_replace(consultant_phone,'[^0-9]','','g')~'^[0-9]{10,15}$'")).rows.map(r=>String(r.region));
 const candidates=(await pool.query("SELECT r.id,r.conversation_id,p.region FROM crm.commercial_requests r JOIN attendance.conversations c ON c.id=r.conversation_id JOIN crm.contacts p ON p.id=c.contact_id WHERE r.dispatch_state='pending' AND r.data ? 'review' AND c.state='ai' AND c.active_cycle_id=r.cycle_id AND r.agent_id=$1 AND NOT EXISTS(SELECT 1 FROM ops.audit_events a WHERE a.record_id=r.id::text AND a.action='commercial.coverage-recovery-queued') ORDER BY r.created_at LIMIT 10",[agent.id])).rows;
 for(const candidate of candidates){if(regionCandidates(candidate.region||'',regions).length!==1)continue;
  await tx(async db=>{await lock(db,candidate.conversation_id);
   const c=(await db.query("SELECT c.* FROM attendance.conversations c JOIN crm.commercial_requests r ON r.conversation_id=c.id WHERE r.id=$1 AND c.state='ai' AND c.active_cycle_id=r.cycle_id AND r.dispatch_state='pending' AND r.data ? 'review' FOR UPDATE OF c",[candidate.id])).rows[0];if(!c)return;
   if((await db.query("SELECT 1 FROM ops.audit_events WHERE record_id=$1 AND action='commercial.coverage-recovery-queued'",[candidate.id])).rows.length)return;
   if((await db.query("SELECT 1 FROM integration.outbox WHERE conversation_id=$1 AND state='uncertain'",[c.id])).rows.length)return;
   const last=(await db.query("SELECT id FROM messaging.messages WHERE cycle_id=$1 AND author='client' ORDER BY created_at DESC LIMIT 1",[c.active_cycle_id])).rows[0];if(!last)return;
   const queued=await db.query("INSERT INTO integration.jobs(id,conversation_id,cycle_id,version,input_id) VALUES($1,$2,$3,$4,$5) ON CONFLICT(input_id) DO UPDATE SET state='pending',version=EXCLUDED.version,attempts=0,lease_token=NULL,lease_until=NULL,last_error=NULL,available_at=now() WHERE integration.jobs.state IN('done','cancelled','failed') RETURNING id",[randomUUID(),c.id,c.active_cycle_id,c.state_version,last.id]);
   if(queued.rows.length)await audit(db,null,'commercial.coverage-recovery-queued',candidate.id,{conversationId:c.id,inputId:last.id});
  });
 }
 return true;
}
