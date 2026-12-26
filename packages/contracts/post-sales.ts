/** Only explicit calendar dates are scheduled automatically. Ambiguous dates need review. */
export function eventDate(value:string){
 const numeric=value.match(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/);
 const iso=value.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
 const words=value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().match(/\b(\d{1,2})\s+de\s+(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\s+(?:de\s+)?(20\d{2})\b/);
 let y:number,m:number,d:number;
 if(numeric){d=+numeric[1];m=+numeric[2];y=+numeric[3];}
 else if(iso){y=+iso[1];m=+iso[2];d=+iso[3];}
 else if(words){d=+words[1];m=['janeiro','fevereiro','marco','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'].indexOf(words[2])+1;y=+words[3];}else return null;
 const date=new Date(Date.UTC(y,m-1,d));if(date.getUTCFullYear()!==y||date.getUTCMonth()!==m-1||date.getUTCDate()!==d)return null;
 return date.toISOString().slice(0,10);
}
export function postSaleMessage(template:string,name:string){return template.replaceAll('{{nome}}',name.trim().split(/\s+/)[0]||'tudo bem');}
export function inPostSaleWindow(sendTime:string,now=new Date()){
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now);
 const minute=Number(parts.find(p=>p.type==='hour')!.value)*60+Number(parts.find(p=>p.type==='minute')!.value);
 const [h,m]=sendTime.split(':').map(Number);const delta=minute-h*60-m;return delta>=0&&delta<15;
}
