export type InboxGroup='all'|'pending'|'archived';
export function inInbox(state:string,group:string){
 if(group==='archived')return state==='closed';
 if(group==='pending')return state==='human'||state==='waiting';
 return state!=='closed';
}

export function inChatInbox(state:string,group:string,assigned?:string|null,current?:string){
 if(group==='archived')return state==='closed';
 if(group==='mine')return state==='human'&&!!current&&assigned===current;
 if(group==='attending')return state==='human'&&assigned!==current;
 return state==='ai'||state==='waiting';
}
