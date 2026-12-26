import {createHash} from 'node:crypto';
import {z} from 'zod';
import {tx,lock,audit,type DB} from './db.js';
import {AppError,privileged,uuid} from './service.js';
import {visible,type Actor} from '../../packages/contracts/domain.js';

const fingerprint=(phone:string)=>createHash('sha256').update('contact-reset:'+phone.replace(/^\+/, '')).digest('hex');
// A content-free cutoff prevents delayed webhooks and polling from restoring erased history.
export async function erasedMessage(db:DB,phone:string,timestamp:number){return !!(await db.query("SELECT 1 FROM ops.audit_events WHERE action='contact.forgotten' AND record_id=$1 AND created_at>=to_timestamp($2/1000.0) LIMIT 1",[fingerprint(phone),timestamp])).rowCount;}
export async function deleteContact(actor:Actor,id:string,raw:unknown){
 privileged(actor);uuid.parse(id);const b=z.object({confirmation:z.string().min(1).max(120)}).strict().parse(raw);
 return tx(async db=>{
  await lock(db,'active-channel');
  const c=(await db.query('SELECT * FROM crm.contacts WHERE id=$1',[id])).rows[0];
  if(!c||!visible(actor,c.region,c.owner_id))throw new AppError(404,'Contato não encontrado.');
  if(b.confirmation!==c.name)throw new AppError(400,'Digite o nome do contato para confirmar.');
  await lock(db,c.phone);
  const conversations=(await db.query('SELECT id FROM attendance.conversations WHERE contact_id=$1 ORDER BY id',[id])).rows.map(r=>r.id);
  for(const conversation of conversations)await lock(db,conversation);
  const related=[id,...conversations,...(await db.query('SELECT id FROM attendance.cycles WHERE conversation_id=ANY($1::uuid[]) UNION SELECT id FROM messaging.messages WHERE conversation_id=ANY($1::uuid[]) UNION SELECT id FROM crm.opportunities WHERE contact_id=$2 UNION SELECT id FROM crm.sales WHERE contact_id=$2 UNION SELECT id FROM crm.commercial_requests WHERE contact_id=$2 UNION SELECT id FROM crm.post_sale_runs WHERE contact_id=$2',[conversations,id])).rows.map(r=>r.id)];
  await db.query('DELETE FROM crm.commercial_requests WHERE contact_id=$1',[id]);
  await db.query('DELETE FROM integration.followups WHERE sale_id IN(SELECT id FROM crm.sales WHERE contact_id=$1)',[id]);
  await db.query('DELETE FROM crm.sale_items WHERE sale_id IN(SELECT id FROM crm.sales WHERE contact_id=$1)',[id]);
  await db.query('DELETE FROM crm.sales WHERE contact_id=$1',[id]);
  await db.query('DELETE FROM crm.opportunities WHERE contact_id=$1',[id]);
  for(const table of ['integration.jobs','integration.outbox','identity.conversation_reads'])await db.query(`DELETE FROM ${table} WHERE conversation_id=ANY($1::uuid[])`,[conversations]);
  for(const table of ['messaging.attachments','integration.media_fetch'])await db.query(`DELETE FROM ${table} WHERE message_id IN(SELECT id FROM messaging.messages WHERE conversation_id=ANY($1::uuid[]))`,[conversations]);
  await db.query('DELETE FROM messaging.messages WHERE conversation_id=ANY($1::uuid[])',[conversations]);
  await db.query('UPDATE attendance.conversations SET active_cycle_id=NULL WHERE contact_id=$1',[id]);
  await db.query('DELETE FROM attendance.cycles WHERE conversation_id=ANY($1::uuid[])',[conversations]);
  await db.query('DELETE FROM attendance.conversations WHERE contact_id=$1',[id]);
  await db.query("DELETE FROM integration.webhook_events WHERE regexp_replace(payload->>'phone','^\\+','')=$1",[c.phone]);
  const patterns=[...related,c.phone].map(v=>'%'+v+'%');
  await db.query('DELETE FROM ops.idempotency WHERE response::text LIKE ANY($1::text[])',[patterns]);
  await db.query('DELETE FROM ops.audit_events WHERE record_id=ANY($1::text[]) OR details::text LIKE ANY($2::text[])',[related,patterns]);
  await db.query('DELETE FROM crm.contacts WHERE id=$1',[id]);
  await audit(db,actor.id,'contact.forgotten',fingerprint(c.phone));
  return {ok:true};
 });
}
