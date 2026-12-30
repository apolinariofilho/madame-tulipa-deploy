import {advanceCRM} from '../api/crm-automation.js';
import {erasedMessage} from '../api/delete-contact.js';
import {randomUUID} from 'node:crypto';
import {tx,lock,audit} from '../api/db.js';
import {defaultColumn} from '../api/pipeline.js';
import {normalizeEvolution} from '../../packages/contracts/evolution.js';
export async function mirrorWhatsAppOutgoing(record:any,instance:string){
 const b=normalizeEvolution({event:'messages.upsert',instance,data:record},instance);if(!b?.fromMe)return false;
 return tx(async db=>{await lock(db,'active-channel');if(await erasedMessage(db,b.phone,b.timestamp))return false;const external='whatsapp:'+b.messageId;
 if((await db.query("SELECT 1 FROM crm.commercial_requests WHERE external_id=$1 OR data->>'reviewExternalId'=$1 LIMIT 1",[record.key.id])).rowCount)return false;
 const own=(await db.query('SELECT message_id FROM integration.outbox WHERE external_id=$1 LIMIT 1',[record.key.id])).rows[0];
 if(own){await db.query('UPDATE messaging.messages SET external_id=COALESCE(external_id,$2) WHERE id=$1',[own.message_id,external]);return false;}
 if((await db.query('SELECT 1 FROM messaging.messages WHERE external_id=$1',[external])).rowCount)return false;
 await lock(db,b.phone);const contact=(await db.query('INSERT INTO crm.contacts(id,name,phone) VALUES($1,$2,$2) ON CONFLICT(phone) DO UPDATE SET phone=EXCLUDED.phone RETURNING id',[randomUUID(),b.phone])).rows[0];
 let c=(await db.query('SELECT * FROM attendance.conversations WHERE contact_id=$1 AND channel_instance=$2',[contact.id,instance])).rows[0];
 if(!c){const id=randomUUID(),cycle=randomUUID();await db.query("INSERT INTO attendance.conversations(id,contact_id,state,channel_instance) VALUES($1,$2,'waiting',$3)",[id,contact.id,instance]);await db.query('INSERT INTO attendance.cycles(id,conversation_id,opened_at) VALUES($1,$2,$3)',[cycle,id,new Date(b.timestamp)]);await db.query('UPDATE attendance.conversations SET active_cycle_id=$2 WHERE id=$1',[id,cycle]);await db.query("INSERT INTO crm.opportunities(id,contact_id,title,stage,column_id) VALUES($1,$2,'Contato pelo WhatsApp','new',$3)",[randomUUID(),contact.id,await defaultColumn(db)]);c={id,active_cycle_id:cycle,state:'waiting',last_message_at:null};}
 await lock(db,c.id);const echoed=(await db.query('SELECT message_id FROM integration.outbox WHERE external_id=$1 LIMIT 1',[record.key.id])).rows[0];if(echoed){await db.query('UPDATE messaging.messages SET external_id=COALESCE(external_id,$2) WHERE id=$1',[echoed.message_id,external]);return false;}c=(await db.query('SELECT * FROM attendance.conversations WHERE id=$1 FOR UPDATE',[c.id])).rows[0];
 await db.query("INSERT INTO messaging.messages(id,conversation_id,cycle_id,external_id,author,body,kind,status,created_at) VALUES($1,$2,$3,$4,'agent',$5,$6,'accepted',$7)",[randomUUID(),c.id,c.active_cycle_id,external,b.text,b.kind,new Date(b.timestamp)]);
 await db.query('UPDATE attendance.conversations SET last_message_at=GREATEST(COALESCE(last_message_at,$2),$2) WHERE id=$1',[c.id,new Date(b.timestamp)]);
 await advanceCRM(db,contact.id,c.id,'qualified','Atendimento iniciado pelo WhatsApp');
 if(c.state==='ai'&&b.timestamp>=Date.now()-300000&&(!c.last_message_at||b.timestamp>=new Date(c.last_message_at).getTime())){await db.query("UPDATE attendance.conversations SET state='waiting',state_version=state_version+1 WHERE id=$1",[c.id]);await db.query("UPDATE integration.jobs SET state='cancelled',lease_token=NULL WHERE conversation_id=$1 AND state IN('pending','running')",[c.id]);await db.query("UPDATE integration.outbox SET state='cancelled' WHERE conversation_id=$1 AND state='pending'",[c.id]);await audit(db,null,'attendance.whatsapp-manual',c.id,{reason:'Resposta enviada diretamente pelo WhatsApp'});}
 return true;
 });
}
