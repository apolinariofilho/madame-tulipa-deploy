import {guardedFetch} from './network-policy.js';
import {z} from 'zod';
import {tx,lock,audit} from './db.js';
import {AppError,privileged} from './service.js';
import {loadLocalSettings,updateLocalSettings} from './settings.js';
import type {Actor} from '../../packages/contracts/domain.js';
export function normalizeEvolutionURL(raw:string){let url:URL;try{url=new URL(raw.trim());}catch{throw new AppError(400,'Informe uma Server URL válida.');}if(url.username||url.password||url.search||url.hash||!['https:','http:'].includes(url.protocol)||url.protocol==='http:'&&!['localhost','127.0.0.1','[::1]'].includes(url.hostname))throw new AppError(400,'Use HTTPS na Server URL. HTTP é permitido apenas no servidor local.');return url.toString().replace(/\/+$/,'');}
export async function readEvolutionCredentials(actor:Actor){privileged(actor,true);await loadLocalSettings();let connected=false;if(process.env.EVOLUTION_DISABLED!=='true'&&process.env.EVOLUTION_URL&&process.env.EVOLUTION_API_KEY){try{const response=await guardedFetch(process.env.EVOLUTION_URL+'/instance/fetchInstances',{headers:{apikey:process.env.EVOLUTION_API_KEY},redirect:'error',signal:AbortSignal.timeout(5000)});connected=response.ok;}catch{}}return {url:process.env.EVOLUTION_URL||'',hasKey:!!process.env.EVOLUTION_API_KEY,editable:!!process.env.LOCAL_CONFIG_PATH,connected};}
export async function saveEvolutionCredentials(actor:Actor,raw:unknown){
 privileged(actor,true);const b=z.object({url:z.string().trim().min(1).max(1000),key:z.string().trim().min(1).max(1000).optional()}).strict().parse(raw);const url=normalizeEvolutionURL(b.url);if(!process.env.LOCAL_CONFIG_PATH)throw new AppError(409,'Configure LOCAL_CONFIG_PATH no servidor para salvar pelo painel.');
 return tx(async db=>{await lock(db,'active-channel');await loadLocalSettings();const changed=url!==(process.env.EVOLUTION_URL||'');if(changed&&!b.key)throw new AppError(400,'Informe a API Key Global para o novo servidor.');const key=b.key||process.env.EVOLUTION_API_KEY;if(!key)throw new AppError(400,'Informe a API Key Global.');
  if(changed&&((await db.query("SELECT 1 FROM attendance.conversations WHERE state<>'closed' LIMIT 1")).rowCount||(await db.query("SELECT 1 FROM integration.outbox WHERE state IN('pending','uncertain') LIMIT 1")).rowCount))throw new AppError(409,'Conclua os atendimentos e os envios pendentes antes de trocar o servidor.');
  try{const response=await guardedFetch(url+'/instance/fetchInstances',{headers:{apikey:key},redirect:'error',signal:AbortSignal.timeout(12000)});if(!response.ok)throw Error();const data=await response.json() as any;if(!Array.isArray(data)&&!Array.isArray(data?.instances))throw Error();}catch{throw new AppError(400,'Não foi possível validar o servidor e a chave. Confira os dados e tente novamente.');}
  await updateLocalSettings(c=>{const previous=c.evolution||{};c.evolution={...previous,url,key,disabled:false,legacyServerUrl:previous.legacyServerUrl||previous.url||url};if(changed)delete c.evolution.instance;});
  await audit(db,actor.id,'evolution.credentials',url,{serverChanged:changed,keyUpdated:!!b.key});return {url,hasKey:true,editable:true,connected:true};
 });
}

export async function disconnectEvolutionCredentials(actor:Actor){privileged(actor,true);await tx(async db=>{await lock(db,'active-channel');await updateLocalSettings(c=>{if(c.evolution)c.evolution.disabled=true;});await audit(db,actor.id,'evolution.disabled','integration');});return {ok:true};}
