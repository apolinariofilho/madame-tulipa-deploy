import {pool,tx,lock} from '../api/db.js';
import {activeChannelAgent} from '../api/channel-agent.js';
import {responseWindow} from '../../packages/contracts/response-timing.js';
import {handoffWithNotice} from './handoff.js';
/** Persist one draw per input. Model processing starts immediately, without sleeping a worker. */
export async function planAIResponses(){
 const jobs=(await pool.query("SELECT j.id,c.channel_instance,input.created_at FROM integration.jobs j JOIN attendance.conversations c ON c.id=j.conversation_id JOIN messaging.messages input ON input.id=j.input_id WHERE j.state='pending' AND j.response_due_at IS NULL AND c.state='ai' AND c.state_version=j.version AND c.active_cycle_id=j.cycle_id ORDER BY j.available_at LIMIT 100")).rows;
 for(const job of jobs){const agent=await activeChannelAgent(pool,job.channel_instance);const timing=responseWindow(agent?.config||{},job.created_at);await pool.query('UPDATE integration.jobs SET response_due_at=$2,response_deadline_at=$3 WHERE id=$1 AND response_due_at IS NULL',[job.id,timing.dueAt,timing.deadlineAt]);}
}
/** A slow provider does not leave the customer waiting through repeated minute-long retries. */
export async function expireAIResponses(){
 const jobs=(await pool.query("SELECT j.id,j.conversation_id FROM integration.jobs j WHERE j.state IN('pending','running') AND j.response_deadline_at<=now() ORDER BY j.response_deadline_at LIMIT 20")).rows;
 for(const job of jobs)await tx(async db=>{await lock(db,'ai-agents');await lock(db,job.conversation_id);
  const current=(await db.query("SELECT c.*,p.phone,j.input_id,j.version,j.cycle_id FROM integration.jobs j JOIN attendance.conversations c ON c.id=j.conversation_id JOIN crm.contacts p ON p.id=c.contact_id WHERE j.id=$1 AND j.state IN('pending','running') AND j.response_deadline_at<=now() FOR UPDATE OF j,c",[job.id])).rows[0];if(!current)return;
  const latest=(await db.query("SELECT id FROM messaging.messages WHERE cycle_id=$1 AND author='client' ORDER BY created_at DESC LIMIT 1",[current.cycle_id])).rows[0];
  if(current.state!=='ai'||current.state_version!==current.version||current.active_cycle_id!==current.cycle_id||latest?.id!==current.input_id)return;
  if(!await activeChannelAgent(db,current.channel_instance))return;
  await handoffWithNotice(db,current,current.phone,'Vou encaminhar sua mensagem para um representante continuar o atendimento com você.',current.input_id,'AI_RESPONSE_DEADLINE');
 });
}
