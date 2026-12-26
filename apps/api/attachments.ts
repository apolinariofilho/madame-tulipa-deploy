import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {pool,audit,lock} from './db.js';
import {conversation,once,uuid,AppError} from './service.js';
import type {Actor} from '../../packages/contracts/domain.js';
export const MAX_ATTACHMENT=10*1024*1024;
const types:Record<string,string>={'image/jpeg':'image','image/png':'image','image/webp':'image','image/gif':'image','video/mp4':'video','video/webm':'video','audio/mpeg':'audio','audio/ogg':'audio','audio/wav':'audio','audio/x-wav':'audio','audio/mp4':'audio','audio/webm':'audio','application/pdf':'document','text/plain':'document','text/csv':'document','application/zip':'document','application/x-zip-compressed':'document','application/msword':'document','application/vnd.ms-excel':'document','application/vnd.ms-powerpoint':'document','application/vnd.openxmlformats-officedocument.wordprocessingml.document':'document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'document','application/vnd.openxmlformats-officedocument.presentationml.presentation':'document'};
export function parseAttachment(raw:unknown){
 const b=z.object({name:z.string().trim().min(1).max(180),mime:z.string().max(150),data:z.string().min(4).max(Math.ceil(MAX_ATTACHMENT/3)*4).regex(/^[A-Za-z0-9+/]+={0,2}$/)}).strict().parse(raw);
 const bytes=Buffer.from(b.data,'base64');if(!bytes.length||bytes.length>MAX_ATTACHMENT||bytes.toString('base64')!==b.data)throw new AppError(400,'Arquivo inválido ou maior que 10 MB.');
 const name=b.name.split(/[\\/]/).pop()!.replace(/[\x00-\x1f\x7f]/g,'').trim();if(/\.(?:exe|dll|com|bat|cmd|ps1|vbs|js|mjs|cjs|html?|svg|hta|lnk|url|msi|scr|jar|docm|xlsm|pptm)$/i.test(name))throw new AppError(400,'Extensão de arquivo não permitida.');if(!name)throw new AppError(400,'Nome de arquivo inválido.');
 let mime=b.mime.split(';')[0].toLowerCase();if(!mime||mime==='application/octet-stream'){mime=({pdf:'application/pdf',txt:'text/plain',csv:'text/csv',zip:'application/zip'} as Record<string,string>)[name.split('.').pop()!.toLowerCase()]||'';}
 const kind=types[mime];if(!kind)throw new AppError(400,'Formato não suportado. Use PDF, Office, texto, ZIP, imagem, vídeo ou áudio.');
 const head=bytes.subarray(0,16);const hex=head.toString('hex');const ascii=head.toString('ascii');
 if(mime==='image/jpeg'&&!hex.startsWith('ffd8ff')||mime==='image/png'&&!hex.startsWith('89504e470d0a1a0a')||mime==='image/gif'&&!ascii.startsWith('GIF8')||mime==='image/webp'&&!(ascii.startsWith('RIFF')&&ascii.slice(8,12)==='WEBP')||mime==='application/pdf'&&!ascii.startsWith('%PDF-'))throw new AppError(400,'O conteúdo não corresponde ao formato do arquivo.');
 const zip=hex.startsWith('504b0304')||hex.startsWith('504b0506')||hex.startsWith('504b0708');const ole=hex.startsWith('d0cf11e0a1b11ae1');
 const mismatch=(mime==='audio/ogg'&&!ascii.startsWith('OggS'))||(['audio/wav','audio/x-wav'].includes(mime)&&!(ascii.startsWith('RIFF')&&ascii.slice(8,12)==='WAVE'))||(['audio/webm','video/webm'].includes(mime)&&!hex.startsWith('1a45dfa3'))||(['audio/mp4','video/mp4'].includes(mime)&&ascii.slice(4,8)!=='ftyp')||(mime==='audio/mpeg'&&!ascii.startsWith('ID3')&&!(head[0]===255&&(head[1]&224)===224))||(mime.includes('openxmlformats')&&!zip)||(['application/msword','application/vnd.ms-excel','application/vnd.ms-powerpoint'].includes(mime)&&!ole)||(['application/zip','application/x-zip-compressed'].includes(mime)&&!zip)||(['text/plain','text/csv'].includes(mime)&&(bytes.includes(0)||/^MZ|^\s*<(?:!doctype|html|script|svg)/i.test(bytes.subarray(0,1024).toString('utf8'))));
 if(mismatch)throw new AppError(400,'O conteúdo não corresponde ao formato do arquivo.');
 return {name,mime,kind,bytes,size:bytes.length};
}
export async function sendAttachment(actor:Actor,id:string,raw:unknown,key:string){
 const b=z.object({text:z.string().trim().max(10000).default(''),note:z.boolean().default(false),version:z.number().int(),file:z.unknown()}).strict().parse(raw);const file=parseAttachment(b.file);
 return once(actor,key,{id,...b},async db=>{await lock(db,id);const c=await conversation(db,actor,id);if(c.state_version!==b.version)throw new AppError(409,'Atendimento atualizado. Tente novamente.');if(!b.note&&(c.state!=='human'||c.assigned_user_id!==actor.id))throw new AppError(409,'Assuma o atendimento para enviar.');
  const mid=randomUUID();await db.query('INSERT INTO messaging.messages(id,conversation_id,cycle_id,author,user_id,body,kind,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[mid,id,c.active_cycle_id,b.note?'note':'agent',actor.id,b.text,file.kind,b.note?'internal':'pending']);
  await db.query('INSERT INTO messaging.attachments(message_id,name,mime,kind,size,data) VALUES($1,$2,$3,$4,$5,$6)',[mid,file.name,file.mime,file.kind,file.size,file.bytes]);
  if(!b.note)await db.query('INSERT INTO integration.outbox(id,conversation_id,cycle_id,version,message_id,recipient,body) VALUES($1,$2,$3,$4,$5,$6,$7)',[randomUUID(),id,c.active_cycle_id,c.state_version,mid,c.phone,b.text]);
  await audit(db,actor.id,b.note?'attachment.note':'attachment.send',id,{messageId:mid,kind:file.kind,size:file.size});return {id:mid};
 });
}
export async function downloadAttachment(actor:Actor,id:string){
 const {rows:[row]}=await pool.query('SELECT m.conversation_id,a.name,a.mime,a.kind,a.size FROM messaging.attachments a JOIN messaging.messages m ON m.id=a.message_id WHERE a.message_id=$1',[uuid.parse(id)]);if(!row)throw new AppError(404,'Anexo não encontrado.');await conversation(pool,actor,row.conversation_id);
 const {rows:[file]}=await pool.query('SELECT data FROM messaging.attachments WHERE message_id=$1',[id]);return {...row,data:file.data as Buffer};
}
