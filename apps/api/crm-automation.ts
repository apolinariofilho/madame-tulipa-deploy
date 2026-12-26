import {audit,lock,type DB} from './db.js';
const rank:Record<string,number>={new:0,qualified:1,won:2,lost:2};
export function conversationStage(text:string):'qualified'|null{return text.trim()?'qualified':null;}
export async function advanceCRM(db:DB,contactId:string,conversationId:string,stage:'qualified'|'referred'|'negotiation'|'won'|'lost',reason:string,inputId?:string){
 const next=stage==='referred'||stage==='negotiation'?'qualified':stage;
 await lock(db,'pipeline-config');
 const opportunity=(await db.query("SELECT o.* FROM crm.opportunities o WHERE o.contact_id=$1 AND o.stage NOT IN('won','lost') ORDER BY o.created_at DESC LIMIT 1 FOR UPDATE OF o",[contactId])).rows[0];
 if(!opportunity||(rank[opportunity.stage]??0)>=rank[next])return false;
 const target=(await db.query('SELECT id FROM crm.pipeline_columns WHERE stage=$1 AND deleted_at IS NULL AND purpose IS NULL ORDER BY position,created_at,id LIMIT 1 FOR SHARE',[next])).rows[0];if(!target)return false;
 await db.query('UPDATE crm.opportunities SET stage=$2,column_id=$3 WHERE id=$1',[opportunity.id,next,target.id]);
 await audit(db,null,'opportunity.auto-stage',opportunity.id,{from:opportunity.column_id,to:target.id,stage:next,reason,conversationId,inputId:inputId||null});return true;
}
