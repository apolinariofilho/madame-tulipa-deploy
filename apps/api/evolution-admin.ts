import {enabledInstanceNames,setInstanceEnabled} from './channel-routing.js';
import {z} from 'zod';
import {randomUUID} from 'node:crypto';
import {pool,tx,audit,lock} from './db.js';
import {AppError,privileged} from './service.js';
import {evolution,saveLocalInstance,ownedInstanceNames,isOwnedInstance,updateLocalSettings} from './settings.js';
import type {Actor} from '../../packages/contracts/domain.js';
export async function listInstances(){
 const owned=new Set(await ownedInstanceNames());const enabled=new Set(await enabledInstanceNames());
 if(!owned.size)return [];
 try{const payload=await evolution('/instance/fetchInstances');const items=Array.isArray(payload)?payload:Array.isArray(payload?.instances)?payload.instances:[];
 return items.map((item:any)=>{const i=item.instance||item;return {name:String(i.name||i.instanceName||''),state:String(i.connectionStatus||i.status||i.state||'unknown'),selected:enabled.has(i.name||i.instanceName)};}).filter((i:any)=>i.name&&owned.has(i.name));
 }catch{throw new AppError(502,'Não foi possível consultar a Evolution API.');}
}
export async function channelAction(actor:Actor,raw:unknown){
 privileged(actor,true);const b=z.object({instance:z.string().min(1).max(120),action:z.enum(['restart','disconnect','delete']),confirmation:z.string().optional()}).strict().parse(raw);
 if(!await isOwnedInstance(b.instance))throw new AppError(404,'Canal não encontrado.');
 if(b.action==='delete'&&b.confirmation!==b.instance)throw new AppError(400,'Digite o nome do canal para excluir.');
 return tx(async db=>{await lock(db,'active-channel');if(b.action!=='restart'&&((await db.query("SELECT 1 FROM attendance.conversations WHERE channel_instance=$1 AND state<>'closed' LIMIT 1",[b.instance])).rowCount||(await db.query("SELECT 1 FROM integration.outbox o JOIN attendance.conversations c ON c.id=o.conversation_id WHERE c.channel_instance=$1 AND o.state IN('pending','uncertain') LIMIT 1",[b.instance])).rowCount))throw new AppError(409,'Conclua os atendimentos e envios pendentes antes de desconectar ou excluir o canal em uso.');
  const path=b.action==='restart'?'restart':b.action==='disconnect'?'logout':'delete';try{await evolution('/instance/'+path+'/'+encodeURIComponent(b.instance),b.action==='restart'?'POST':'DELETE');}catch{throw new AppError(502,'Não foi possível confirmar a ação. Atualize o status antes de tentar novamente.');}
  if(b.action==='delete'&&b.instance===process.env.EVOLUTION_INSTANCE)await updateLocalSettings(c=>{delete c.evolution.instance;});await audit(db,actor.id,'connection.'+b.action,b.instance,{serverUrl:process.env.EVOLUTION_URL});return {ok:true};});
}
export async function selectInstance(actor:Actor,raw:unknown){
 privileged(actor,true);const {instance,enabled}=z.object({instance:z.string().min(1).max(120),enabled:z.boolean().default(true)}).strict().parse(raw);
 if(!(await listInstances()).some((i:any)=>i.name===instance))throw new AppError(404,'Conexão não encontrada no servidor Evolution.');
 return tx(async db=>{await lock(db,'active-channel');
 await setInstanceEnabled(instance,enabled);if(!process.env.EVOLUTION_INSTANCE)await saveLocalInstance(instance);await audit(db,actor.id,enabled?'connection.enable':'connection.disable',instance);
 return {ok:true,instance};});
}
export async function instanceQR(actor:Actor,raw:unknown){
 privileged(actor,true);const b=z.object({instance:z.string().min(1).max(120).optional()}).strict().parse(raw||{});const name=b.instance||process.env.EVOLUTION_INSTANCE;
 if(!name)throw new AppError(409,'Crie ou selecione uma conexão.');
 if(!(await listInstances()).some((i:any)=>i.name===name))throw new AppError(404,'Instância não encontrada.');
 try{const status=await evolution('/instance/connectionState/'+encodeURIComponent(name));if(status.instance?.state==='open')return {instance:name,state:'open',qr:null};const r=await evolution('/instance/connect/'+encodeURIComponent(name));const qr=r.base64||r.qrcode?.base64;return {instance:name,state:'connecting',qr:typeof qr==='string'&&qr.startsWith('data:image/png;base64,')?qr:null};}
 catch{throw new AppError(502,'QR Code indisponível. Atualize a lista e tente novamente.');}
}
export async function instanceState(actor:Actor,raw:unknown){
 privileged(actor,true);const name=z.string().min(1).max(120).parse(raw);
 if(!await isOwnedInstance(name))throw new AppError(404,'Conexão não encontrada.');
 try{const status=await evolution('/instance/connectionState/'+encodeURIComponent(name));return {instance:name,state:String(status.instance?.state||status.state||'unknown'),selected:(await enabledInstanceNames()).includes(name)};}
 catch{throw new AppError(502,'Não foi possível verificar a conexão. Tentaremos novamente.');}
}
export async function createInstance(actor:Actor,raw:unknown){
 privileged(actor,true);const b=z.object({name:z.string().trim().regex(/^[a-zA-Z][a-zA-Z0-9_-]{2,59}$/).optional(),linkExisting:z.boolean().default(false)}).strict().parse(raw||{});
 if(b.linkExisting&&(!b.name||actor.role!=='admin'))throw new AppError(403,'Somente administradores podem vincular uma instância existente pelo nome.');
 const name=b.name||'madame-tulipa-'+randomUUID().slice(0,12);
 const payload=await evolution('/instance/fetchInstances');const all=Array.isArray(payload)?payload:payload?.instances||[];
 const found=all.map((item:any)=>item.instance||item).find((i:any)=>(i.name||i.instanceName)===name);
 if(found){
  let linked=await isOwnedInstance(name);
  if(!linked&&b.linkExisting){await tx(async db=>{await lock(db,'active-channel');if(!await isOwnedInstance(name,db))await audit(db,actor.id,'connection.linked',name,{serverUrl:process.env.EVOLUTION_URL});});linked=true;}
  return {instance:name,state:String(found.connectionStatus||found.status||found.state||'unknown'),qr:null,existing:true,requiresConfirmation:!linked,selected:linked&&(await enabledInstanceNames()).includes(name)};
 }
 if(b.linkExisting)throw new AppError(404,'Instância não encontrada. Atualize a busca antes de vincular.');
 await audit(pool,actor.id,'connection.create-request',name);
 try{const r=await evolution('/instance/create','POST',{instanceName:name,integration:'WHATSAPP-BAILEYS',qrcode:true,groupsIgnore:true});
 await audit(pool,actor.id,'connection.created',name,{serverUrl:process.env.EVOLUTION_URL});
 await selectInstance(actor,{instance:name});const selected=true;
 const image=r.qrcode?.base64;return {instance:name,state:r.instance?.status||'connecting',qr:typeof image==='string'&&image.startsWith('data:image/png;base64,')?image:null,selected};
 }catch(e){if(e instanceof AppError)throw e;throw new AppError(502,'Criação sem confirmação. Atualize a lista e procure '+name+' antes de tentar outra vez.');}
}
