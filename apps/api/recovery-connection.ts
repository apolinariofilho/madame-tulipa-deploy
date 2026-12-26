import {readFile} from 'node:fs/promises';
import {tx,lock,audit} from './db.js';
import {evolution,isOwnedInstance,loadLocalSettings,updateLocalSettings} from './settings.js';

type Target={instance:string;url:string;restoredAt:string};
type Dependencies={read:()=>Promise<any>;owned:(name:string)=>Promise<boolean>;state:(name:string)=>Promise<string>;activate:(target:Target)=>Promise<boolean>};
function targetOf(c:any):Target|null{
 const e=c?.evolution;
 if(c?.recoveryPaused!==true||!c.restoredAt||!Number.isFinite(Date.parse(c.restoredAt))||e?.disabled===true||!e?.url||!e?.instance||!(e.keyEncrypted||e.key))return null;
 return {instance:e.instance,url:e.url,restoredAt:c.restoredAt};
}
/** Restored queues remain cancelled; only future processing resumes after channel validation. */
export async function resumeRestoredConnection(deps:Dependencies){
 const target=targetOf(await deps.read());if(!target)return false;
 if(!await deps.owned(target.instance)||await deps.state(target.instance)!=='open')return false;
 return deps.activate(target);
}
export async function resumeConnectedRecovery(){
 const path=process.env.LOCAL_CONFIG_PATH;if(!path)return false;
 await loadLocalSettings();
 return resumeRestoredConnection({
  read:async()=>JSON.parse(await readFile(path,'utf8')),
  owned:name=>isOwnedInstance(name),
  state:async name=>String((await evolution('/instance/connectionState/'+encodeURIComponent(name))).instance?.state||''),
  activate:target=>tx(async db=>{
   await lock(db,'active-channel');await loadLocalSettings();
   if(!await isOwnedInstance(target.instance,db))return false;
   let resumed=false;
   await updateLocalSettings(c=>{const current=targetOf(c);if(!current||current.instance!==target.instance||current.url!==target.url||current.restoredAt!==target.restoredAt)return;c.recoveryPaused=false;c.enableExternalSends=true;c.recoveryResumedAt=new Date().toISOString();resumed=true;});
   if(resumed){await audit(db,null,'backup.restore-auto-resume','application',{instance:target.instance});console.info('{"event":"recovery.whatsapp_resumed"}');}
   return resumed;
  })
 });
}
