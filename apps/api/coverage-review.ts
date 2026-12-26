import {advanceCRM} from './crm-automation.js';
import {z} from 'zod';
import {pool,tx,audit,lock,type DB} from './db.js';
import {privileged} from './service.js';
import type {Actor} from '../../packages/contracts/domain.js';
export const reviewSettings=z.object({name:z.string().trim().max(120),phone:z.string().regex(/^(?:|\d{10,15})$/),waitMinutes:z.number().int().min(5).max(1440)}).strict().refine(b=>!b.phone||b.name.length>=2,{message:'Informe o nome do responsável.'});
export async function coverageSettings(actor:Actor){privileged(actor);const {rows:[r]}=await pool.query("SELECT review_name name,review_phone phone,review_wait_minutes AS \"waitMinutes\" FROM ops.ai_preferences WHERE id='assistant'");const pending=Number((await pool.query("SELECT count(*) FROM crm.commercial_requests WHERE dispatch_state='pending' AND data ? 'review'")).rows[0].count);return {...r,pending};}
export async function saveCoverageSettings(actor:Actor,raw:unknown){privileged(actor,true);const b=reviewSettings.parse(raw);await tx(async db=>{await lock(db,'coverage-review-settings');await db.query("UPDATE ops.ai_preferences SET review_name=$1,review_phone=$2,review_wait_minutes=$3 WHERE id='assistant'",[b.name,b.phone,b.waitMinutes]);await audit(db,actor.id,'coverage-review.settings','assistant',{configured:!!b.phone,waitMinutes:b.waitMinutes});});return {ok:true};}
export async function moveToCoverageReview(db:DB,contactId:string,conversationId:string,reason:string){return advanceCRM(db,contactId,conversationId,reason==='no_coverage'?'lost':'qualified',reason==='no_coverage'?'Sem localização ou viabilidade: '+reason:'Localização ainda em qualificação');}
export async function restoreCoverageQualification(db:DB,contactId:string,conversationId:string,region:string,inputId?:string){
 await lock(db,'pipeline-config');
 const opportunity=(await db.query("SELECT * FROM crm.opportunities WHERE contact_id=$1 ORDER BY created_at DESC LIMIT 1 FOR UPDATE",[contactId])).rows[0];if(opportunity?.stage!=='lost')return false;
 const last=(await db.query("SELECT action,details FROM ops.audit_events WHERE record_id=$1 AND action IN('opportunity.auto-stage','opportunity.stage','opportunity.coverage-recovered') ORDER BY created_at DESC LIMIT 1",[opportunity.id])).rows[0];
 if(last?.action!=='opportunity.auto-stage'||last.details?.stage!=='lost'||!String(last.details?.reason||'').startsWith('Sem localização ou viabilidade:'))return false;
 const target=(await db.query("SELECT id FROM crm.pipeline_columns WHERE stage='qualified' AND deleted_at IS NULL AND purpose IS NULL ORDER BY position,created_at,id LIMIT 1 FOR SHARE")).rows[0];if(!target)return false;
 await db.query("UPDATE crm.opportunities SET stage='qualified',column_id=$2 WHERE id=$1",[opportunity.id,target.id]);
 await audit(db,null,'opportunity.coverage-recovered',opportunity.id,{from:opportunity.column_id,to:target.id,stage:'qualified',region,conversationId,inputId:inputId||null});return true;
}
