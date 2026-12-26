import {isLoanRequest} from './loan-request.js';
import {customerBatches,normalized,type CommercialMessage} from './commercial-context.js';
import {containsTime,containsDate,validCPF,validCustomerName,type CommercialDetails,type DetailKey} from './commercial-details.js';
const affirmative=(text:string)=>/^(sim|isso|correto|mesmo|mesma|e (?:o |no |na |a )?mesm[oa]|no mesmo|na mesma|na minha casa)\b/.test(normalized(text));
const emptyAnswer=(text:string)=>/^(sim|nao|ok|okay|isso|certo|beleza|show|obrigad[oa]|oi|ola)$/.test(normalized(text));
export function questionDetail(question:string):DetailKey|null{
 const q=normalized(question);if(!/[?]|\b(informe|envie|mande|diga|compartilh)/i.test(question))return null;
 // Specific subjects take precedence: WhatsApp in a map request is not a phone request.
 if(/localizacao|\bpin\b|link.{0,20}mapa|coordenadas|compartilh.{0,25}mapa/.test(q)&&!/residenc/.test(q))return 'eventLocation';
 if(/\bcpf\b/.test(q))return 'cpf';
 if(/nome completo|como.{0,12}(?:chama|nome)/.test(q)&&!/responsavel|contato no local|pessoa.{0,30}local/.test(q))return 'name';
 if(/tipo de evento|(?:casamento|aniversario).{0,35}(?:corporativo|confraternizacao)/.test(q))return 'eventType';
 if(/endereco.*residen|residen.*endereco/.test(q)&&!/mesmo|evento/.test(q))return 'homeAddress';
 if(/endereco|mesmo local|na sua residencia/.test(q))return 'address';
 if(/pagamento|\bpix\b|dinheiro|cartao/.test(q))return 'paymentPreference';
 if(/(?:whatsapp|telefone|numero).{0,40}(?:contato|responsavel|local)|(?:contato|responsavel|local).{0,40}(?:whatsapp|telefone|numero)/.test(q))return 'siteContactPhone';
 if(/entrega|instalacao|instalar/.test(q)&&/horario|que horas|partir de que horas|a partir/.test(q))return 'deliveryTime';
 if(/instalacao|instalar|entrega/.test(q)&&!/horario|que horas|partir/.test(q))return 'deliveryDate';
 if(/(?:data|dia|horario|que horas).{0,45}evento|evento.{0,45}(?:data|dia|horario|que horas)/.test(q))return 'date';
 if(/(?:sera voce|voce.{0,20}responsavel).{0,70}(?:instalacao|retirada)|instalacao.{0,60}retirada.{0,40}voce|nome.{0,30}(?:responsavel|quem|contato no local)|como se chama.{0,25}pessoa.{0,60}(?:local|instalacao)/.test(q))return 'siteContactName';
 if(/quem.{0,35}(?:local|receber|instalacao|retirada)|contato no local/.test(q))return 'siteContactName';
 if(/entrega|instalacao|instalar/.test(q))return 'deliveryDate';
 return null;
}/** Recover only customer answers anchored to an actual question, never details invented in an AI reply. */
export function recoverCommercialDetails(messages:CommercialMessage[],existing:CommercialDetails,phone?:string){
 const data:CommercialDetails={...existing};if(data.name&&!validCustomerName(data.name,data.qualificationMode!=='complete'))delete data.name;
 for(const batch of customerBatches(messages)){
  const key=questionDetail(batch.question),value=batch.body.trim().slice(0,500);if(!key||!value||isLoanRequest(value))continue;
  if(/nome completo/.test(normalized(batch.question))&&/cpf/.test(normalized(batch.question))){
   const cpf=value.match(/\b\d{3}[.\s]?\d{3}[.\s]?\d{3}[-\s]?\d{2}\b/);if(cpf&&validCPF(cpf[0]))data.cpf=cpf[0].replace(/\D/g,'');
   const name=value.replace(/\b\d{3}[.\s]?\d{3}[.\s]?\d{3}[-\s]?\d{2}\b/g,'').replace(/(?:meu nome [ée]|me chamo|nome completo|nome|meu cpf [ée]|cpf|[,:;\n])/gi,' ').replace(/\s+/g,' ').trim().replace(/\s+e$/i,'');if(!data.name&&validCustomerName(name,data.qualificationMode!=='complete'))data.name=name;
  }
  if(key==='eventLocation'&&/endereco/.test(normalized(batch.question))){const map=value.match(/https:\/\/(?:maps\.app\.goo\.gl|(?:www\.)?google\.[a-z.]+\/maps|maps\.google\.[a-z.]+|goo\.gl\/maps)[^\s]*|-?\d{1,2}\.\d+\s*,\s*-?\d{1,3}\.\d+/i);if(map&&!data.eventLocation)data.eventLocation=map[0];const address=value.replace(map?.[0]||'\u0000','').trim();if(!data.address&&address.length>=8&&/\d|rua|avenida|quadra|bairro|estrada/i.test(address))data.address=address;}
  if(key==='address'&&!data.address&&data.homeAddress&&affirmative(value)&&/mesmo|residenc/i.test(batch.question)){data.address=data.homeAddress;continue;}
  if(key==='siteContactName'&&!data.siteContactName&&(/^(eu|eu mesmo|eu mesma|sou eu)$/i.test(value)||/sera voce/i.test(normalized(batch.question))&&affirmative(value))&&data.name){data.siteContactSelf=true;data.siteContactName=data.name;data.siteContactPhone=phone;continue;}
  if(key==='siteContactName'&&/^nao\b/.test(normalized(value))&&/sera voce/.test(normalized(batch.question))){data.siteContactSelf=false;continue;}
  if(key==='siteContactPhone'&&!data.siteContactPhone&&/mesmo|meu numero/.test(normalized(value))&&phone){data.siteContactPhone=phone;continue;}
  if(key==='date'&&data.date&&containsTime(data.date)&&!containsDate(data.date)&&containsDate(value)){data.date=value+' às '+data.date;continue;}
  if(key==='date'&&data.date&&!containsTime(data.date)&&containsTime(value)&&!containsDate(value)){data.date+=' às '+value;continue;}
  if(emptyAnswer(value)||data[key])continue;
  if(key==='name'&&validCustomerName(value,data.qualificationMode!=='complete'))data.name=value;
  else if(key==='cpf'&&validCPF(value))data.cpf=value.replace(/\D/g,'');
  else if(key==='eventType'&&/casamento|aniversario|corporativ|empresarial|confraterniz|festival|feira|outro|formatura|churrasco|festa/.test(normalized(value)))data.eventType=value;
  else if(['homeAddress','address'].includes(key)&&value.length>=8&&/\d|rua|avenida|quadra|bairro|estrada/i.test(value))data[key]=value;
  else if(key==='eventLocation'&&/https:\/\/(?:maps\.app\.goo\.gl|(?:www\.)?google\.[a-z.]+\/maps|maps\.google\.[a-z.]+|goo\.gl\/maps)|-?\d{1,2}\.\d+\s*,\s*-?\d{1,3}\.\d+/i.test(value))data.eventLocation=value;
  else if(key==='date'&&/\d|amanh[aã]|hoje|segunda|ter[cç]a|quarta|quinta|sexta|s[aá]bado|domingo|virada|r[eé]veillon/i.test(value))data.date=value;
  else if(key==='deliveryDate'){
   const date=value.match(/\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b|\b(?:hoje|amanh[ãa]|segunda(?:-feira)?|ter[çc]a(?:-feira)?|quarta(?:-feira)?|quinta(?:-feira)?|sexta(?:-feira)?|s[áa]bado|domingo)\b/i)?.[0];
   const time=value.match(/\b(?:[01]?\d|2[0-3])(?::[0-5]\d|\s*h(?:oras?)?(?:\s*[0-5]\d)?)\b/i)?.[0];if(date)data.deliveryDate=date;if(time&&!data.deliveryTime)data.deliveryTime=time;
  }else if(key==='deliveryTime'&&containsTime(value))data.deliveryTime=value;
  else if(key==='paymentPreference'&&/pix|dinheiro|cartao|credito|debito|transferencia|na mao/.test(normalized(value)))data.paymentPreference=value;
  else if(key==='siteContactName'&&/^[\p{L}][\p{L}\s'.-]{2,119}$/u.test(value))data.siteContactName=value;
  else if(key==='siteContactPhone'&&/^\d{8,15}$/.test(value.replace(/\D/g,'')))data.siteContactPhone=value.replace(/\D/g,'');
 }
 return data;
}
