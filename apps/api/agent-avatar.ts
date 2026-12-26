import sharp from 'sharp';
import {AppError} from './service.js';
import {AGENT_AVATAR_MAX_BYTES,AGENT_AVATAR_SIZE,isAgentAvatar} from '../../packages/contracts/agent-avatar.js';

export async function normalizeAgentAvatar(value:string){
 if(!value)return '';
 const invalid=()=>new AppError(400,'Não foi possível abrir a foto. Envie uma imagem JPG, PNG ou WebP.');
 if(!isAgentAvatar(value))throw invalid();
 const encoded=value.slice(value.indexOf(',')+1),bytes=Buffer.from(encoded,'base64');
 if(!bytes.length||bytes.length>AGENT_AVATAR_MAX_BYTES||bytes.toString('base64')!==encoded)throw invalid();
 try{
  const image=sharp(bytes,{limitInputPixels:16000000,failOn:'error'});
  const metadata=await image.metadata();
  if(!metadata.format||!['jpeg','png','webp'].includes(metadata.format)||(metadata.pages||1)>1)throw invalid();
  const output=await image.rotate().resize(AGENT_AVATAR_SIZE,AGENT_AVATAR_SIZE,{fit:'cover'}).webp({quality:85}).toBuffer();
  if(output.length>AGENT_AVATAR_MAX_BYTES)throw invalid();
  return 'data:image/webp;base64,'+output.toString('base64');
 }catch{throw invalid();}
}
