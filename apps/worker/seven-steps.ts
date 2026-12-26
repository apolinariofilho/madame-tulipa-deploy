import {requestedSizes,type CatalogProduct} from './commercial-context.js';
import {containsDate,containsTime,detailComplete,type CommercialDetails} from './commercial-details.js';
export const SEVEN_EVENT_TYPES=['Aniversário','Casamento','Corporativo / empresarial','Confraternização','Festival','Outros'] as const;
export function formatEventOptions(text:string){const questionEnd=text.indexOf('?');const introduction=questionEnd>=0?text.slice(0,questionEnd+1).trim():'Qual é o tipo de evento?';return introduction+'\n\n'+SEVEN_EVENT_TYPES.map(option=>'• '+option).join('\n');}
export function sevenGreeting(phone=''){const options=['Opa!','Olá!','Oi!'];const index=[...phone].reduce((n,c)=>n+c.charCodeAt(0),0)%options.length;return options[index]+' Seja bem-vindo(a)!\nPara qual cidade será a entrega do chopp? 🍻';}
export function sevenLitersQuestion(region:string,catalog:CatalogProduct[]){const sizes=[...new Set(catalog.filter(p=>p.region===region).flatMap(p=>requestedSizes(p.name)))].sort((a,b)=>a-b);return 'Que ótimo, temos representante em '+region+'!\nVocê já tem uma litragem de chopp em mente? 🤞\n\nTemos barris de 🛢️:\n'+sizes.map(n=>'• '+n+' litros').join('\n')+'\n\nQuantos litros deseja?';}
export function sevenQuestion(phase:string,data:CommercialDetails={}){
 if(phase==='name')return detailComplete(data,'cpf')?'Perfeito! Qual é o seu nome completo? 📝':'Perfeito! Para anotar, qual é o seu nome completo e CPF? 📝';
 if(phase==='cpf')return 'Falta só o seu CPF para o cadastro. Pode informar? 📝';
 if(phase==='eventType')return 'Obrigado'+(data.name?', '+data.name.trim().split(/\s+/)[0]:'')+'! Qual é o tipo de evento?\n\n'+SEVEN_EVENT_TYPES.map(v=>'• '+v).join('\n');
 if(phase==='date')return data.date&&containsDate(data.date)&&!containsTime(data.date)?'OK! Qual é o horário do evento nessa data?':data.date&&containsTime(data.date)&&!containsDate(data.date)?'OK! Em qual data será o evento?':'OK! Qual é a data e o horário do evento?';
 if(phase==='address')return '📍 Qual é o endereço completo do evento'+(data.eventLocation?'?':' com a localização?');
 if(phase==='eventLocation')return '📍 Pode enviar a localização do evento pelo WhatsApp ou o link do mapa?';
 if(phase==='paymentPreference')return 'Show! Qual é a forma de pagamento?\nPix / Dinheiro / Cartão';
 return null;
}
