import {audit,pool,type DB} from '../api/db.js';
import {aiFailureCode} from '../../packages/contracts/ai-status.js';

export async function retryAIJob(db:DB,id:string,token:string,error:unknown){
 const j=(await db.query("SELECT * FROM integration.jobs WHERE id=$1 AND lease_token=$2 AND state='running' FOR UPDATE",[id,token])).rows[0];if(!j)return false;
 const c=(await db.query('SELECT state,state_version,active_cycle_id FROM attendance.conversations WHERE id=$1',[j.conversation_id])).rows[0];
 const latest=(await db.query("SELECT id FROM messaging.messages WHERE cycle_id=$1 AND author='client' ORDER BY created_at DESC LIMIT 1",[j.cycle_id])).rows[0];
 if(!c||c.state!=='ai'||c.state_version!==j.version||c.active_cycle_id!==j.cycle_id||latest?.id!==j.input_id){await db.query("UPDATE integration.jobs SET state='cancelled',lease_token=NULL WHERE id=$1",[id]);return false;}
 const code=aiFailureCode(error),seconds=code==='AI_MEDIA_WAIT'?3:['AI_HTTP_401','AI_HTTP_402','AI_HTTP_403','AI_HTTP_400','AI_HTTP_404','AI_NOT_CONFIGURED'].includes(code)||j.attempts>=3?300:Math.min(120,10*2**Math.max(0,j.attempts-1));
 await db.query("UPDATE integration.jobs SET state='pending',last_error=$2,available_at=now()+($3::int*interval '1 second'),lease_token=NULL,lease_until=NULL WHERE id=$1",[id,code,seconds]);
 if(j.last_error!==code)await audit(db,null,'attendance.ai-retry',j.conversation_id,{code,retrySeconds:seconds});
 return true;
}

/** Only wake the newest unanswered AI request; never replay restored, manual or uncertain sends. */
export async function wakeConfiguredAIJobs(providers:string[],db:DB=pool){
 if(!providers.length||!process.env.EVOLUTION_INSTANCE)return 0;
 const result=await db.query(`UPDATE integration.jobs j SET state='pending',attempts=0,available_at=now(),lease_token=NULL,lease_until=NULL
 FROM attendance.conversations c,messaging.messages input
 WHERE j.conversation_id=c.id AND input.id=j.input_id AND c.state='ai' AND c.state_version=j.version AND c.active_cycle_id=j.cycle_id
 AND j.state IN('pending','failed') AND j.last_error LIKE 'AI_%' AND ($3::timestamptz IS NULL OR input.created_at>=$3::timestamptz)
 AND EXISTS(SELECT 1 FROM ops.ai_agents a WHERE a.active AND a.deleted_at IS NULL AND a.config->'channels' ? $1 AND a.config->>'provider'=ANY($2::text[]))
 AND NOT EXISTS(SELECT 1 FROM messaging.messages newer WHERE newer.cycle_id=j.cycle_id AND newer.author='client' AND newer.created_at>input.created_at)
 AND NOT EXISTS(SELECT 1 FROM messaging.messages reply WHERE reply.cycle_id=j.cycle_id AND reply.author IN('agent','ai') AND reply.status NOT IN('cancelled','failed') AND reply.created_at>=input.created_at)
 AND NOT EXISTS(SELECT 1 FROM integration.outbox o WHERE o.conversation_id=c.id AND o.state='uncertain')`,[process.env.EVOLUTION_INSTANCE,providers,process.env.APP_RESTORED_AT&&Number.isFinite(Date.parse(process.env.APP_RESTORED_AT))?process.env.APP_RESTORED_AT:null]);
 return result.rowCount||0;
}
