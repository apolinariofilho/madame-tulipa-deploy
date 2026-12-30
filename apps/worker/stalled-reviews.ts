import {conversationInstance} from '../api/channel-routing.js';
import {pool,tx,lock,audit} from '../api/db.js';
import {moveToCoverageReview} from '../api/coverage-review.js';
import {activeChannelAgent} from '../api/channel-agent.js';
import {reviewDraft} from './commercial-flow.js';
let lastCheck=0;
const eligible=`r.phase='quote' AND r.dispatch_state='draft' AND NOT(r.data ? 'plan') AND NOT(r.data ? 'review') AND c.state='ai' AND c.active_cycle_id=r.cycle_id AND c.last_message_at<=r.updated_at AND r.updated_at<now()-(p.review_wait_minutes*interval '1 minute') AND NOT EXISTS(SELECT 1 FROM crm.products product WHERE product.active AND product.region=contact.region AND product.consultant_name<>'' AND regexp_replace(product.consultant_phone,'[^0-9]','','g')~'^[0-9]{10,15}$')`;
const joined=`FROM crm.commercial_requests r JOIN attendance.conversations c ON c.id=r.conversation_id JOIN ops.ai_preferences p ON p.id='assistant' JOIN crm.contacts contact ON contact.id=c.contact_id`;
export async function queueStalledReviews(force=false){
 if(!force&&Date.now()-lastCheck<30000)return;lastCheck=Date.now();
 const candidates=(await pool.query(`SELECT r.id,r.conversation_id ${joined} WHERE ${eligible} ORDER BY r.updated_at LIMIT 10`)).rows;
 for(const candidate of candidates)await tx(async db=>{
  await lock(db,'ai-agents');await lock(db,candidate.conversation_id);
  const r=(await db.query(`SELECT r.* ${joined} WHERE r.id=$1 AND ${eligible} AND NOT EXISTS(SELECT 1 FROM integration.jobs j WHERE j.conversation_id=c.id AND j.state IN('pending','running')) FOR UPDATE OF r`,[candidate.id])).rows[0];if(!r)return;
  const agent=await activeChannelAgent(db,await conversationInstance(r.conversation_id,db));if(!agent||agent.id!==r.agent_id)return;
  const messages=(await db.query("SELECT author,body FROM (SELECT author,body,created_at FROM messaging.messages WHERE cycle_id=$1 ORDER BY created_at DESC LIMIT 24) h ORDER BY created_at",[r.cycle_id])).rows;
  const draft=reviewDraft(r,'missing_location','',messages);
  await db.query("UPDATE crm.commercial_requests SET phase='review',data=$2,dispatch_state='pending',updated_at=now() WHERE id=$1",[r.id,draft.data]);
  await moveToCoverageReview(db,r.contact_id,r.conversation_id,'missing_location_timeout');await audit(db,null,'commercial.review-timeout',r.id,{conversationId:r.conversation_id});
 });
}
