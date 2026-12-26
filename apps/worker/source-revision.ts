import {readdir,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

/** Check only at idle boundaries; never interrupt an AI request or a WhatsApp send. */
export async function sourceRevisionGuard(enabled=process.env.NODE_ENV==='development',roots=[fileURLToPath(new URL('../api/',import.meta.url)),fileURLToPath(new URL('./',import.meta.url)),fileURLToPath(new URL('../../packages/contracts/',import.meta.url))],interval=5000){
 if(!enabled)return async()=>false;
 async function revision(){const parts:string[]=[];async function walk(directory:string){for(const entry of await readdir(directory,{withFileTypes:true})){const path=join(directory,entry.name);if(entry.isDirectory())await walk(path);else if(entry.name.endsWith('.ts')){const info=await stat(path);parts.push(path+':'+info.mtimeMs+':'+info.size);}}}for(const root of roots)await walk(root);return parts.sort().join('|');}
 const initial=await revision();let nextCheck=Date.now()+interval;
 return async()=>{if(Date.now()<nextCheck)return false;nextCheck=Date.now()+interval;try{return await revision()!==initial;}catch{return false;}};
}
