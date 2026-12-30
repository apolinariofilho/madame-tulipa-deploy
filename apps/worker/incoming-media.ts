import {enabledInstanceNames} from '../api/channel-routing.js';
import {pool,tx} from '../api/db.js';
import {evolution,loadLocalSettings,isOwnedInstance} from '../api/settings.js';
import {parseAttachment} from '../api/attachments.js';
/** Downloads only media belonging to the selected, system-owned instance through Evolution. */
export async function hydrateReceivedMedia(){
 let total=0;for(const instance of await enabledInstanceNames()){try{total+=await hydrateInstanceMedia(instance);}catch{console.warn(JSON.stringify({event:'media.channel_failed',instance}));}}return total;
}
async function hydrateInstanceMedia(instance:string){
 await loadLocalSettings();
 if(!await isOwnedInstance(instance))return 0;
 const prefix='whatsapp:'+instance+':';
 await pool.query("INSERT INTO integration.media_fetch(message_id) SELECT m.id FROM messaging.messages m LEFT JOIN messaging.attachments a ON a.message_id=m.id WHERE m.author IN('client','agent') AND m.kind<>'text' AND a.message_id IS NULL AND left(m.external_id,length($1))=$1 ON CONFLICT DO NOTHING",[prefix]);
 let downloaded=0;
 for(let i=0;i<3;i++){
  const row=await tx(async db=>{const {rows:[job]}=await db.query("SELECT j.message_id,m.external_id,m.kind FROM integration.media_fetch j JOIN messaging.messages m ON m.id=j.message_id WHERE j.attempts<5 AND j.next_attempt_at<=now() AND left(m.external_id,length($1))=$1 ORDER BY m.created_at DESC FOR UPDATE OF j SKIP LOCKED LIMIT 1",[prefix]);if(!job)return null;await db.query("UPDATE integration.media_fetch SET attempts=attempts+1,next_attempt_at=now()+interval '60 seconds' WHERE message_id=$1",[job.message_id]);return job;});
  if(!row)break;
  try{
   const result=await evolution('/chat/getBase64FromMediaMessage/'+encodeURIComponent(instance),'POST',{message:{key:{id:row.external_id.slice(prefix.length)}},convertToMp4:false});
   const mime=String(result.mimetype||result.mimeType||'');const ext=({audio:'ogg',image:'jpg',video:'mp4',document:'pdf'} as Record<string,string>)[row.kind];
   const data=String(result.base64||'').replace(/^data:[^,]+,/,'');const file=parseAttachment({name:String(result.fileName||result.filename||row.kind+'.'+ext).slice(0,180),mime,data});
   await tx(async db=>{await db.query('INSERT INTO messaging.attachments(message_id,name,mime,kind,size,data) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING',[row.message_id,file.name,file.mime,row.kind,file.size,file.bytes]);await db.query("UPDATE messaging.messages SET body='' WHERE id=$1 AND body='['||kind||']'",[row.message_id]);await db.query('DELETE FROM integration.media_fetch WHERE message_id=$1',[row.message_id]);});downloaded++;
  }catch{console.warn(JSON.stringify({event:'incoming_media.retry',messageId:row.message_id}));}
 }
 return downloaded;
}
