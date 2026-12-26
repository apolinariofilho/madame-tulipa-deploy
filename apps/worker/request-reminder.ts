import {normalized} from './commercial-context.js';
type History={author:string;body:string;created_at?:string|Date};
function recordedDate(value:string,messages:History[]){
 const relative=/\b(amanh[ãa]|hoje)(?!\p{L})/iu.exec(value);if(!relative)return {text:value,exact:true};
 const original=messages.filter(message=>message.author==='client'&&normalized(message.body).includes(normalized(value))).at(-1);
 const anchor=original?.created_at?new Date(original.created_at):null;if(!anchor||!Number.isFinite(anchor.getTime()))return {text:value,exact:false};
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(anchor);const part=(key:string)=>Number(parts.find(item=>item.type===key)?.value);
 const date=new Date(Date.UTC(part('year'),part('month')-1,part('day')+(normalized(relative[1])==='amanha'?1:0)));
 const absolute=[date.getUTCDate(),date.getUTCMonth()+1,date.getUTCFullYear()].map((part,index)=>String(part).padStart(index===2?4:2,'0')).join('/');return {text:value.replace(relative[0],absolute),exact:true};
}
/** Remind the customer of recorded facts without confirming an unapproved delivery or repeating qualification. */
export function requestReminder(latest:string,data:{date?:string;deliveryDate?:string;deliveryTime?:string;plan?:{liters:number}},messages:History[]){
 const text=normalized(latest);if(!/\b(qual|quando|quantos|quanto|que dia|que hora|lembra|recorda)\b/.test(text)||/\b(mudar|alterar|trocar|cancelar)\b/.test(text))return null;
 if(/\b(litros|litragem)\b/.test(text)&&data.plan&&data.plan.liters>0)return `Você pediu ${data.plan.liters} litros.`;
 if(!/\b(data|dia|horario|hora|quando)\b/.test(text))return null;
 const delivery=/\b(entrega|entregar|instalacao|instalar)\b/.test(text);
 if(delivery&&data.deliveryDate){const date=recordedDate(data.deliveryDate,messages);return date.exact?`A data de entrega registrada é ${date.text}${data.deliveryTime?', '+data.deliveryTime:''}.`:`Você informou a entrega como “${date.text}”. O dia exato ainda precisa ser confirmado.`;}
 if(data.date){const date=recordedDate(data.date,messages);return (date.exact?`Você informou o evento para ${date.text}.`:`A data do evento foi informada como “${date.text}”; o dia exato ainda precisa ser confirmado.`)+(delivery?' A entrega ainda será combinada com o representante.':'');}
 return null;
}
