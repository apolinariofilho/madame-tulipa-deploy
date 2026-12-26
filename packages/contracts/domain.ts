export const states = ['ai','waiting','human','closed'] as const;
export type State = typeof states[number];
export type Role = 'admin'|'manager'|'agent';
export type Actor = {id:string;name:string;role:Role;regions:string[];permissionGranted?:boolean;permissionModule?:string;permissions?:import('./permissions.js').Permissions};
export function nextState(current:State, action:'ai'|'human'|'close'|'request-human', incoming=false):State {
  if(incoming) return current==='closed'?'ai':current;
  if(current==='closed') throw new Error('Ciclo encerrado. Aguarde nova mensagem do cliente.');
  return ({ai:'ai',human:'human',close:'closed','request-human':'waiting'} as const)[action];
}
export function visible(actor:Actor, region:string|null, owner:string|null) { return actor.role!=='agent'||owner===actor.id||!!region&&actor.regions.includes(region); }
export function isHumanRequest(text:string){return /(?:falar|conversar).{0,30}(?:pessoa|humano|atendente)|atendimento humano|quero (?:um|uma) atendente/i.test(text);}
export function freshInbound(input:{fromMe?:boolean;historical?:boolean;timestamp:number},closedAt?:Date|null){
  return !input.fromMe&&!input.historical&&input.timestamp<=Date.now()+300000&&(!closedAt||input.timestamp>closedAt.getTime());
}
