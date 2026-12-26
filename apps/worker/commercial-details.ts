export const detailKeys=['name','cpf','eventType','homeAddress','address','eventLocation','date','deliveryDate','deliveryTime','paymentPreference','siteContactName','siteContactPhone'] as const;
export type DetailKey=typeof detailKeys[number];
export type CommercialDetails=Partial<Record<DetailKey,string>>&{eventAtOtherAddress?:boolean;eventLocationDeferred?:boolean;cpfDeferred?:boolean;installationResponsible?:string;removalResponsible?:string;siteContactSelf?:boolean;attendees?:number;pendingQuantity?:number;qualificationMode?:'complete'|'essential';questionAttempts?:Record<string,number>};
export const detailQuestions:Record<DetailKey,string>={
 name:'Qual é o seu nome completo?',
 cpf:'Qual é o seu CPF para o cadastro do pedido?',
 eventType:'Qual é o tipo de evento: casamento, aniversário, corporativo, confraternização, festival, feira ou outro?',
 homeAddress:'Qual é o seu endereço residencial completo: rua, número, bairro, cidade e condomínio ou complemento, se houver?',
 address:'O evento será na sua residência? Se for em outro local, informe rua, número, bairro, cidade e condomínio ou complemento, se houver.',
 eventLocation:'Pode compartilhar a localização do evento pelo WhatsApp ou enviar o link do mapa?',
 date:'Qual é a data e o horário de início do evento?',
 deliveryDate:'Para qual data você precisa da entrega?',
 deliveryTime:'No dia do evento, a partir de que horas haverá alguém no local para receber o representante e instalar a chopeira?',
 paymentPreference:'Você prefere pagar por Pix, dinheiro ou cartão?',
 siteContactName:'Será você quem vai acompanhar a instalação e a retirada da chopeira?',
 siteContactPhone:'Qual é o WhatsApp desse contato no local? Se for o seu, pode dizer que é o mesmo número.'
};
export function detailComplete(data:CommercialDetails,key:DetailKey){
 if(key==='eventLocation'&&data.eventLocationDeferred||key==='cpf'&&data.cpfDeferred)return true;
 const value=data[key]?.trim();if(!value)return false;
 if(key==='name')return validCustomerName(value,data.qualificationMode!=='complete');
 if(key==='cpf')return validCPF(value);
 if(key==='date')return containsDate(value)&&containsTime(value);
 if(key==='deliveryTime')return containsTime(value);
 if(key==='paymentPreference')return !!paymentPreference(value);
 if(key==='eventType')return !/^(sim|nao|não|ok|isso|certo)$/i.test(value);
 if(key==='siteContactName')return !/^(sim|nao|não|ok|isso|certo)$/i.test(value);
 return true;
}
export function nextCommercialDetail(data:CommercialDetails){const required:readonly (DetailKey|'attendees')[]=data.qualificationMode==='complete'?detailKeys.filter(key=>key!=='deliveryDate'):['name','cpf','eventType','date','address','eventLocation','paymentPreference'];return required.find(key=>key==='attendees'?!(data.attendees&&data.attendees>0):!detailComplete(data,key))||'confirm';}
export function paymentPreference(value:string){const text=value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();if(/\bpix\b/.test(text))return 'Pix';if(/\bdinheiro\b|na mao/.test(text))return 'Dinheiro';if(/cartao|credito|debito/.test(text))return 'Cartão';return null;}
export function validCPF(value:string){const digits=value.replace(/\D/g,'');if(!/^\d{11}$/.test(digits)||/^(\d)\1{10}$/.test(digits))return false;for(let size=9;size<=10;size++){let sum=0;for(let i=0;i<size;i++)sum+=Number(digits[i])*(size+1-i);const check=(sum*10)%11%10;if(check!==Number(digits[size]))return false;}return true;}
export function maskedCPF(value?:string){const n=(value||'').replace(/\D/g,'');return n.length===11?'***.***.***-'+n.slice(-2):'Pendente';}
export function containsTime(value:string){return /\b(?:[01]?\d|2[0-3])(?::[0-5]\d|\s*h(?:oras?)?(?:\s*[0-5]\d)?)\b|\b(?:meio[- ]dia|meia[- ]noite)\b/i.test(value);}
export function containsDate(value:string){return /\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b|\b(?:hoje|amanh[ãa]|segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo|virada|r[eé]veillon)\b|\bdia\s+\d{1,2}\b/i.test(value.normalize('NFD').replace(/\p{M}/gu,''));}

/** Accept only a customer-supplied name, never acknowledgements or invented surnames. */
export function validCustomerName(value:string,allowGivenName=false){const name=value.trim();const label=name.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z ]/g,' ').replace(/\s+/g,' ').trim();if(/^(?:(?:tipo de |meu |o )?evento )?(?:aniversario|festa de aniversario|casamento|corporativo|empresarial|corporativo empresarial|confraternizacao|festival|feira|formatura|churrasco|outros?|festa|evento)$/.test(label))return false;return /^[\p{L}][\p{L}\s'.-]{1,119}$/u.test(name)&&! /^(?:sim|não|nao|ok|okay|isso|certo|correto|beleza|obrigad[oa]|depois|mais tarde|oi|ola|olá|opa|pix|dinheiro|cartão|cartao)$/i.test(name)&&(allowGivenName||name.split(/\s+/).length>=2);}
