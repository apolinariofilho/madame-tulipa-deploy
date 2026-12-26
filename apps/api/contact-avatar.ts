import sharp from 'sharp';
import {pool} from './db.js';
import {evolution,loadLocalSettings,isOwnedInstance} from './settings.js';
import {AppError,uuid} from './service.js';
import {visible,type Actor} from '../../packages/contracts/domain.js';
type Photo={bytes:Buffer;type:string}|null;
export async function optimizeAvatar(bytes:Buffer){return sharp(bytes,{limitInputPixels:16000000}).rotate().resize(96,96,{fit:'cover',withoutEnlargement:true}).webp({quality:80}).toBuffer();}

const cache=new Map<string,{expires:number;photo:Promise<Photo>}>();
export function allowedPhotoURL(raw:unknown){try{const url=new URL(String(raw));return url.protocol==='https:'&&!url.username&&!url.password&&(!url.port||url.port==='443')&&(url.hostname==='pps.whatsapp.net'||url.hostname.endsWith('.whatsapp.net')||url.hostname.endsWith('.fbcdn.net'))?url:null;}catch{return null;}}
async function fetchPhoto(instance:string,phone:string):Promise<Photo>{
 try{
  const profile=await evolution('/chat/fetchProfilePictureUrl/'+encodeURIComponent(instance),'POST',{number:phone});const url=allowedPhotoURL(profile.profilePictureUrl);if(!url)return null;
  const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(8000)});const type=response.headers.get('content-type')?.split(';')[0];
  if(!response.ok||!type||!['image/jpeg','image/png','image/webp'].includes(type)||Number(response.headers.get('content-length'))>2097152||!response.body){await response.body?.cancel();return null;}
  const reader=response.body.getReader();const chunks:Uint8Array[]=[];let total=0;
  for(;;){const chunk=await reader.read();if(chunk.done)break;total+=chunk.value.length;if(total>2097152){await reader.cancel();return null;}chunks.push(chunk.value);}
  return total?{bytes:await optimizeAvatar(Buffer.concat(chunks)),type:'image/webp'}:null;
 }catch{return null;}
}
export async function contactAvatar(actor:Actor,id:string){
 const {rows:[contact]}=await pool.query('SELECT phone,region,owner_id FROM crm.contacts WHERE id=$1',[uuid.parse(id)]);
 if(!contact||!visible(actor,contact.region,contact.owner_id))throw new AppError(404,'Contato não encontrado.');
 await loadLocalSettings();const instance=process.env.EVOLUTION_INSTANCE;if(!instance)return null;
 if(!await isOwnedInstance(instance))return null;
 const key=instance+':'+contact.phone;const cached=cache.get(key);if(cached&&cached.expires>Date.now())return cached.photo;
 if(cache.size>=50)cache.delete(cache.keys().next().value!);
 const photo=fetchPhoto(instance,contact.phone);cache.set(key,{expires:Date.now()+300000,photo});return photo;
}
