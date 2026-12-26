import {z} from 'zod';
import {pool,tx,audit} from './db.js';
import {AppError,uuid,privileged} from './service.js';
import {visible,type Actor} from '../../packages/contracts/domain.js';
export async function contactOrders(actor:Actor,id:string,cursor:unknown){
 const contactId=uuid.parse(id),after=z.string().uuid().optional().parse(cursor);
 const {rows:[contact]}=await pool.query('SELECT id,name,phone,region,location,owner_id FROM crm.contacts WHERE id=$1',[contactId]);if(!contact||!visible(actor,contact.region,contact.owner_id))throw new AppError(404,'Contato não encontrado.');
 if(after&&!(await pool.query('SELECT 1 FROM crm.sales WHERE id=$1 AND contact_id=$2',[after,contactId])).rowCount)throw new AppError(400,'Página de pedidos inválida.');
 const {rows}=await pool.query(`SELECT s.id,s.total,s.currency,s.status,s.cancel_reason,s.created_at,COALESCE((SELECT jsonb_agg(jsonb_build_object('name',i.name,'quantity',i.quantity,'unitPrice',i.unit_price,'total',i.unit_price*i.quantity) ORDER BY i.name,i.id) FROM crm.sale_items i WHERE i.sale_id=s.id),'[]'::jsonb) items FROM crm.sales s WHERE s.contact_id=$1 AND ($2::uuid IS NULL OR (s.created_at,s.id)<(SELECT created_at,id FROM crm.sales WHERE id=$2)) ORDER BY s.created_at DESC,s.id DESC LIMIT 21`,[contactId,after||null]);
 const {rows:[summary]}=await pool.query("SELECT count(*)::int total,count(*) FILTER(WHERE status='confirmed')::int confirmed,COALESCE(sum(total) FILTER(WHERE status='confirmed'),0) spent FROM crm.sales WHERE contact_id=$1",[contactId]);
 const requests=(await pool.query("SELECT id,phase,data,dispatch_state,created_at FROM crm.commercial_requests WHERE contact_id=$1 AND (data ? 'plan' OR data ? 'review') ORDER BY created_at DESC LIMIT 10",[contactId])).rows;
 return {contact,summary,requests,orders:rows.slice(0,20),nextCursor:rows.length>20?rows[19].id:null};
}
export async function saveContactLocation(actor:Actor,id:string,raw:unknown){
 privileged(actor);const contactId=uuid.parse(id);const b=z.object({location:z.string().trim().min(2).max(300)}).strict().parse(raw);
 return tx(async db=>{const {rows:[contact]}=await db.query('SELECT region,owner_id FROM crm.contacts WHERE id=$1 FOR UPDATE',[contactId]);if(!contact||!visible(actor,contact.region,contact.owner_id))throw new AppError(404,'Contato não encontrado.');await db.query('UPDATE crm.contacts SET location=$2 WHERE id=$1',[contactId,b.location]);await audit(db,actor.id,'contact.location',contactId);return {location:b.location};});
}
