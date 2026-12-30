export const DEFAULT_RESPONSE_MIN=3;
export const DEFAULT_RESPONSE_MAX=10;
export function responseWindow(config:{responseDelayMin?:number;responseDelayMax?:number},receivedAt:Date|number|string,random=Math.random){
 const min=Math.max(0,Math.min(120,Number(config.responseDelayMin??DEFAULT_RESPONSE_MIN)));
 const max=Math.max(min,Math.min(120,Number(config.responseDelayMax??DEFAULT_RESPONSE_MAX)));
 const start=new Date(receivedAt).getTime(),seconds=min+Math.floor(Math.max(0,Math.min(.999999,random()))*(max-min+1));
 return {dueAt:new Date(start+seconds*1000),deadlineAt:new Date(start+Math.max(1,max)*1000)};
}
