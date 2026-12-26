type Row=Record<string,any>;
export type DataChange={path:string;method:string};
export const DATA_CHANGED='tulipa:data-changed';
export function isDataMutation(path:string,method:string){return !['GET','HEAD','OPTIONS'].includes(method)&&!path.startsWith('/auth/')&&!path.startsWith('/telemetry/')&&!/^\/conversations\/[^/]+\/read$/.test(path);}
export function onDataChange(callback:(change:DataChange)=>void){const listener=(event:Event)=>callback((event as CustomEvent<DataChange>).detail);window.addEventListener(DATA_CHANGED,listener);return()=>window.removeEventListener(DATA_CHANGED,listener);}
export function publishDataChange(change:DataChange){window.dispatchEvent(new CustomEvent(DATA_CHANGED,{detail:change}));try{const channel=new BroadcastChannel('tulipa-data-sync');channel.postMessage(change);channel.close();}catch{}}
export function bridgeDataChanges(beforeRefresh?:()=>void){if(typeof BroadcastChannel==='undefined')return()=>{};const channel=new BroadcastChannel('tulipa-data-sync');channel.onmessage=event=>{const change=event.data;if(change&&typeof change.path==='string'&&typeof change.method==='string'&&isDataMutation(change.path,change.method)){beforeRefresh?.();window.dispatchEvent(new CustomEvent(DATA_CHANGED,{detail:change}));}};return()=>channel.close();}
export class LatestRequest{private sequence=0;start(){return ++this.sequence;}current(token:number){return token===this.sequence;}invalidate(){this.sequence++;}}
const order=(a:Row,b:Row)=>new Date(a.created_at).getTime()-new Date(b.created_at).getTime()||a.id.localeCompare(b.id);
/** The fresh server page replaces its entire cached range, including removed messages. */
export function reconcileConversation(previous:Row|null,fresh:Row){if(!previous||previous.conversation.id!==fresh.conversation.id||!fresh.nextCursor||!fresh.messages.length)return fresh;const oldest=fresh.messages[0];const retained=previous.messages.filter((message:Row)=>order(message,oldest)<0);return {...fresh,messages:[...retained,...fresh.messages],nextCursor:retained.length?previous.nextCursor:fresh.nextCursor};}
