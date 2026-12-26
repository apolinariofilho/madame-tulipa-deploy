import {z} from 'zod';
const envelope=z.object({event:z.string(),instance:z.string(),data:z.unknown()});
/** Evolution 2.3.7 message upsert adapter. Other event types never reopen a cycle. */
export function normalizeEvolution(raw:unknown,instance:string){
 const env=envelope.parse(raw);
 if(env.instance!==instance)throw new Error('INSTANCE_MISMATCH');
 if(env.event.toLowerCase().replaceAll('_','.')!=='messages.upsert')return null;
 const d=z.object({key:z.object({id:z.string().min(1),remoteJid:z.string(),remoteJidAlt:z.string().nullable().optional(),fromMe:z.boolean().default(false)}),pushName:z.string().nullable().optional(),messageTimestamp:z.union([z.number(),z.string()]),message:z.record(z.string(),z.unknown()),type:z.string().optional()}).parse(env.data);
 // Only a phone JID explicitly supplied by Evolution can resolve an LID.
 const phoneJid=/^\d{8,15}@s\.whatsapp\.net$/;
 const jid=phoneJid.test(d.key.remoteJid)?d.key.remoteJid:d.key.remoteJid.endsWith('@lid')&&phoneJid.test(d.key.remoteJidAlt||'')?d.key.remoteJidAlt!:null;
 if(!jid)return null;
 const m=d.message as Record<string,any>;const seconds=Number(d.messageTimestamp);if(!Number.isFinite(seconds)||seconds<=0)throw new Error('INVALID_TIMESTAMP');
 let kind:'text'|'audio'|'image'|'video'|'document'='text';let text=m.conversation||m.extendedTextMessage?.text||'';
 for(const type of ['audio','image','video','document'] as const)if(m[type+'Message']){kind=type;text=m[type+'Message'].caption||'['+type+']';break;}
 const location=m.locationMessage||m.liveLocationMessage;
 if(location){const lat=Number(location.degreesLatitude),lon=Number(location.degreesLongitude);if(Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180)text='Localização compartilhada: https://maps.google.com/?q='+lat+','+lon+(location.address?' — '+String(location.address).slice(0,300):'');}
 if(!text)return null;
 return {eventId:instance+':upsert:'+d.key.id,messageId:instance+':'+d.key.id,phone:jid.split('@')[0],name:d.pushName||undefined,text,timestamp:seconds<1e12?seconds*1000:seconds,fromMe:d.key.fromMe,historical:d.type==='append',kind};
}
