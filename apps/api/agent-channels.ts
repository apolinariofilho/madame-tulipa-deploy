import {AppError} from './service.js';

/** An obsolete restored link may be removed, but never authorizes a new foreign channel. */
export function reconcileAgentChannels(requested:string[],owned:string[],previous:string[]=[]){
 const available=new Set(owned),existing=new Set(previous);
 if(requested.some(name=>!available.has(name)&&!existing.has(name)))throw new AppError(400,'Canal não pertence ao sistema.');
 return [...new Set(requested.filter(name=>available.has(name)))];
}
