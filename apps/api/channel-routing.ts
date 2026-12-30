import {pool,type DB} from './db.js';
import {loadLocalSettings,ownedInstanceNames,updateLocalSettings} from './settings.js';

export function disabledInstances():string[]{try{const value=JSON.parse(process.env.EVOLUTION_DISABLED_INSTANCES||'[]');return Array.isArray(value)?value.filter((v):v is string=>typeof v==='string'):[];}catch{return [];}}
export async function enabledInstanceNames(db:DB=pool){await loadLocalSettings();if(process.env.EVOLUTION_DISABLED==='true')return [];const disabled=new Set(disabledInstances());return (await ownedInstanceNames(db)).filter(name=>!disabled.has(name));}
export async function setInstanceEnabled(name:string,enabled:boolean){await updateLocalSettings(c=>{c.evolution.disabledInstances=enabled?(c.evolution.disabledInstances||[]).filter((v:string)=>v!==name):[...new Set([...(c.evolution.disabledInstances||[]),name])];});}
/** A conversation's route is durable; changing the default never redirects its replies. */
export async function conversationInstance(id:string,db:DB=pool){const row=(await db.query('SELECT channel_instance FROM attendance.conversations WHERE id=$1',[id])).rows[0];return row?.channel_instance||'';}
const deferred=new Map<string,number>();
export async function sendingInstanceNames(){return (await enabledInstanceNames()).filter(name=>(deferred.get(name)||0)<=Date.now());}
export function deferInstance(name:string){deferred.set(name,Date.now()+15000);}
