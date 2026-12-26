import {randomUUID} from 'node:crypto';
import {audit,type DB} from '../api/db.js';

/** Caller holds the conversation lock and transaction. Only this notice may leave waiting. */
export async function handoffWithNotice(db:DB,c:{id:string;active_cycle_id:string},phone:string,body:string,inputId:string,reason:string){
 const current=(await db.query("UPDATE attendance.conversations SET state='waiting',assigned_user_id=NULL,state_version=state_version+1 WHERE id=$1 AND state='ai' RETURNING state_version",[c.id])).rows[0];
 if(!current)return false;
 await db.query("UPDATE integration.jobs SET state='cancelled',lease_token=NULL WHERE conversation_id=$1 AND state IN('pending','running')",[c.id]);
 await db.query("UPDATE messaging.messages SET status='cancelled' WHERE id IN(SELECT message_id FROM integration.outbox WHERE conversation_id=$1 AND state='pending')",[c.id]);
 await db.query("UPDATE integration.outbox SET state='cancelled' WHERE conversation_id=$1 AND state='pending'",[c.id]);
 const mid=randomUUID();
 await db.query("INSERT INTO messaging.messages(id,conversation_id,cycle_id,author,body,status) VALUES($1,$2,$3,'ai',$4,'pending')",[mid,c.id,c.active_cycle_id,body]);
 await audit(db,null,'attendance.handoff-notice',mid,{conversationId:c.id,reason});
 await db.query('INSERT INTO integration.outbox(id,conversation_id,cycle_id,version,message_id,recipient,body,input_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[randomUUID(),c.id,c.active_cycle_id,current.state_version,mid,phone,body,inputId]);
 return true;
}

export function dispatchStateMatches(o:any,latestInput?:string){
 if(o.state_version!==o.version||o.active_cycle_id!==o.cycle_id)return false;
 if(o.author!=='ai')return o.conversation_state==='human';
 return o.handoff_notice||o.post_sale_notice?o.conversation_state==='waiting':o.conversation_state==='ai'&&latestInput===o.input_id;
}

export function needsHumanReply(body:string,latest:string){
 const normalize=(s:string)=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 return body.includes('[ENCAMINHAR_HUMANO]')||normalize(body)===normalize(latest)||/não (?:tenho|temos|sei|consigo).{0,55}(?:certeza|informação|informações|confirmar)|preciso (?:confirmar|conferir|verificar).{0,45}(?:representante|equipe)/i.test(body);
}
