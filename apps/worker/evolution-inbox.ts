import {enabledInstanceNames} from '../api/channel-routing.js';
import {mirrorWhatsAppOutgoing} from './outgoing-sync.js';
import {pool} from '../api/db.js';
import {evolution,loadLocalSettings,isOwnedInstance} from '../api/settings.js';
import {inbound} from '../api/service.js';
import {normalizeEvolution} from '../../packages/contracts/evolution.js';
import {ZodError} from 'zod';

/** Local installations receive through authenticated polling; webhooks deduplicate by the same event ID. */
export async function syncEvolutionInbox(){
 let total=0;for(const instance of await enabledInstanceNames()){try{total+=await syncInstanceInbox(instance);}catch{console.warn(JSON.stringify({event:'inbox.channel_failed',instance}));}}return total;
}
async function syncInstanceInbox(instance:string){
 await loadLocalSettings();
 if(!instance||!process.env.EVOLUTION_URL||!process.env.EVOLUTION_API_KEY)return 0;
 if(!await isOwnedInstance(instance))return 0;
 const db=await pool.connect();let locked=false;let received=0;
 try{
  locked=(await db.query("SELECT pg_try_advisory_lock(hashtextextended($1,0)) locked",['receive:'+instance])).rows[0].locked;
  if(!locked)return 0;
  const status=await evolution('/instance/connectionState/'+encodeURIComponent(instance));if(status.instance?.state!=='open')return 0;
  await db.query("INSERT INTO integration.evolution_sync(instance,checkpoint) VALUES($1,now()-interval '15 minutes') ON CONFLICT DO NOTHING",[instance]);
  const checkpoint=(await db.query('SELECT checkpoint FROM integration.evolution_sync WHERE instance=$1',[instance])).rows[0].checkpoint;
  const from=new Date(new Date(checkpoint).getTime()-120000);
  const until=new Date(Math.min(Date.now()-2000,new Date(checkpoint).getTime()+(Date.now()-new Date(checkpoint).getTime()>900000?86400000:300000)));
  if(until<=from)return 0;
  const records:any[]=[];let pages=1;
  for(let page=1;page<=pages;page++){
   const result=await evolution('/chat/findMessages/'+encodeURIComponent(instance),'POST',{where:{messageTimestamp:{gte:from.toISOString(),lte:until.toISOString()}},page,offset:100});
   const data=result.messages;if(!data||!Array.isArray(data.records)||!Number.isInteger(data.pages)||data.pages<0||data.pages>100)throw Error('INVALID_MESSAGE_PAGE');
   pages=Math.max(1,data.pages);records.push(...data.records);
  }
  records.sort((a,b)=>Number(a.messageTimestamp)-Number(b.messageTimestamp));
  for(const record of records){
   if(typeof record.key?.fromMe!=='boolean')continue;
   const timestamp=Number(record.messageTimestamp)*(Number(record.messageTimestamp)<1e12?1000:1);
   if(timestamp<from.getTime()||timestamp>until.getTime())continue;
   await loadLocalSettings();if(!(await enabledInstanceNames()).includes(instance))return received;
   let message:ReturnType<typeof normalizeEvolution>;
   try{message=normalizeEvolution({event:'messages.upsert',instance,data:record},instance);}catch(error){if(!(error instanceof ZodError))throw error;console.warn(JSON.stringify({event:'inbox.unsupported_record',fields:error.issues.map(issue=>issue.path.join('.'))}));continue;}
   if(!message)continue;
   if(record.key.fromMe){if(await mirrorWhatsAppOutgoing(record,instance))received++;continue;}
   if(message){const result=await inbound(message);if(!('duplicate' in result))received++;}
  }
  await db.query('UPDATE integration.evolution_sync SET checkpoint=$2,updated_at=now() WHERE instance=$1',[instance,until]);
  return received;
 }finally{if(locked)await db.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',['receive:'+instance]).catch(()=>{});db.release();}
}
