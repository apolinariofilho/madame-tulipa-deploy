import {sevenGreeting,sevenLitersQuestion,sevenQuestion,SEVEN_EVENT_TYPES} from './seven-steps.js';
import {isLoanRequest,loanLiters} from './loan-request.js';
import {recoverCommercialDetails,questionDetail} from './commercial-memory.js';
import {representativeLanguage} from '../../packages/contracts/commercial-language.js';
import {detailKeys,detailQuestions,detailComplete,nextCommercialDetail,paymentPreference,validCPF,validCustomerName,maskedCPF,containsTime,containsDate,type CommercialDetails,type DetailKey} from './commercial-details.js';
import {commercialAnswer,isGreeting,normalized,requestedSizes,sizeRequests,type CatalogProduct,type CommercialMessage} from './commercial-context.js';
import {planBarrels,planSummary,samePlan,type BarrelPlan} from './barrel-plan.js';
import type {CustomerUnderstanding} from './customer-understanding.js';
export type CommercialDraft={phase:string;data:CommercialDetails & {discountRequest?:string;loanRequest?:string;loanLiters?:number;representativeQuestions?:string[];plan?:BarrelPlan;name?:string;address?:string;homeAddress?:string;eventLocation?:string;eventLocationDeferred?:boolean;date?:string;notes?:string;locationAttempts?:number;review?:{reason:'no_coverage'|'missing_location';location:string;notes:string};reviewExternalId?:string};dispatch_state?:string};
const consentGuard=(text:string)=>!/[?]/.test(text)&&!/\b(nao|mas|porem|se|talvez|alterar|corrigir|mudar|desconto|espera|aguarde)\b/.test(normalized(text));
const yes=(text:string)=>consentGuard(text)&&/^(sim|ok|okay|confirmo|confirmado|isso|correto|certo|beleza|fechado|show|quero continuar|vamos continuar|pode enviar|pode encaminhar|pode confirmar|pode mandar|manda bala|pode seguir|esta certo|tudo certo)(\b|$)/.test(normalized(text));
const stop=(text:string)=>/^(?:cancelar|cancela|desisti|deixa pra la)(?:\b|$)|^(?:nao quero|nao vou querer)(?: mais)?(?: o pedido| esse pedido| comprar| continuar| seguir| chopp)?$/.test(normalized(text));
export function commercialFlow(messages:CommercialMessage[],catalog:CatalogProduct[],contact:any,previous?:CommercialDraft|null,facts?:CustomerUnderstanding|null){
 const result=runCommercialFlow(messages,catalog,contact,previous,facts);
 if(result.draft.data.qualificationMode!=='complete'&&!result.human&&!result.queue&&!result.draft.data.review&&result.draft.phase==='confirm'&&result.draft.data.plan&&nextCommercialDetail(result.draft.data)==='confirm'&&(!previous?.dispatch_state||previous.dispatch_state==='draft')){result.draft.phase='queued';result.queue=true;result.reply='Registro feito! Estou encaminhando seus dados ao representante.';}
 return result;
}
function runCommercialFlow(messages:CommercialMessage[],catalog:CatalogProduct[],contact:any,previous?:CommercialDraft|null,facts?:CustomerUnderstanding|null){
 const validCatalog=catalog.filter(p=>p.consultant_name&&/^\d{10,15}$/.test((p.consultant_phone||'').replace(/\D/g,'')));
 const latest=messages.filter(m=>m.author==='client').at(-1)?.body.trim()||'';
 const regionFact=facts?.region&&latest.toLocaleLowerCase().includes(facts.region.toLocaleLowerCase())?facts.region:null;
 const regionMessages=regionFact?[...messages.slice(0,-1),{author:'client',body:latest+'\nMinha cidade é '+regionFact}]:messages;
 const commercial=commercialAnswer(regionMessages.filter(message=>message.author!=='client'||!isLoanRequest(message.body)),validCatalog,contact.region||previous?.data.plan?.region);
 if(commercial.unknownRegion&&!commercial.locationText&&!regionFact&&[facts?.name,facts?.date,facts?.address].some(value=>value&&latest.includes(value))){commercial.unknownRegion=false;commercial.reply=null;}
 const base:CommercialDraft=previous?structuredClone(previous):{phase:'quote',data:{}};let draft=base,reply:string|null=null,queue=false,quoted=false,human=false;
 draft.data.qualificationMode='essential';
 if(draft.data.name&&!validCustomerName(draft.data.name,draft.data.qualificationMode!=='complete'))draft.data=recoverCommercialDetails(messages,draft.data,contact.phone);
 const rememberedLoan=messages.filter(message=>message.author==='client'&&isLoanRequest(message.body)).at(-1)?.body;
 if(rememberedLoan&&!draft.data.loanRequest){draft.data.loanRequest=rememberedLoan.slice(0,700);draft.data.loanLiters=loanLiters(rememberedLoan);}
 // Continue old drafts at the new installation question instead of re-asking delivery date.
 if(draft.phase==='deliveryDate'&&draft.data.qualificationMode==='complete'){draft.phase='deliveryTime';if(containsDate(latest)&&!containsTime(latest))draft.data.deliveryDate=latest;}
 let clarifiedLiters:number|null=null;
 const lastQuestion=messages.filter(m=>m.author==='ai').at(-1)?.body||'';
 if(!draft.data.plan&&commercial.region&&/^\d{1,4}$/.test(latest)&&/quantas pessoas/.test(normalized(lastQuestion))&&/litragem/.test(normalized(lastQuestion))){draft.data.pendingQuantity=Number(latest);return {commercial,draft,reply:'Você quis dizer '+latest+' pessoas ou '+latest+' litros?',queue:false,quoted:false,human:false};}
 if(draft.data.pendingQuantity&&/^(pessoas|convidados|litros|l)$/i.test(latest)){if(/pessoas|convidados/i.test(latest))draft.data.attendees=draft.data.pendingQuantity;else clarifiedLiters=draft.data.pendingQuantity;delete draft.data.pendingQuantity;}
 const attendees=normalized(latest).match(/\b(\d{1,4})\s*(?:pessoas|convidados|adultos)\b/);if(attendees&&Number(attendees[1])>0)draft.data.attendees=Number(attendees[1]);
 if(isGreeting(latest)&&draft.phase==='quote'&&!draft.data.plan&&!draft.data.review&&!commercial.region&&!commercial.unknownRegion)return {commercial,draft,reply:draft.data.qualificationMode==='complete'?'Olá! Para qual cidade ou região você precisa do chopp?':sevenGreeting(contact.phone),queue:false,quoted:false,human:false};
 if(/\b(?:desconto|descontinho|abatimento|melhorar o pre[cç]o)\b/i.test(latest)&&!/\b(?:não|nao) (?:quero|preciso de|pedi) desconto\b/i.test(latest)){
  if(base.data.plan&&validCatalog.some(p=>p.region===base.data.plan!.region)&&!regionFact){
   if(['pending','uncertain','accepted'].includes(base.dispatch_state||''))return {commercial,draft,reply:'O preço cadastrado continua válido, sem desconto confirmado. O representante avaliará sua solicitação; não há garantia de desconto.',queue:false,quoted:false,human:false};
   draft.data.discountRequest=latest.slice(0,500);draft.phase=nextDetail(draft);
   return {commercial,draft,reply:'Não temos desconto confirmado. Registrei seu pedido para avaliação do representante; o preço cadastrado permanece válido. '+(draft.phase==='confirm'?confirmation(draft,contact.phone):question(draft.phase,draft.data)),queue:false,quoted:false,human:false};
  }
  return {commercial,draft,reply:'Não temos desconto confirmado. O representante pode avaliar a possibilidade, sem garantia. Para encaminhar ao responsável certo, preciso confirmar a região e a opção de barril.',queue:false,quoted:false,human:false};
 }
 if(previous?.data.plan&&['cpf','eventType','deliveryDate','deliveryTime','paymentPreference','siteContactName','siteContactPhone'].includes(previous.phase)&&!regionFact&&!/\b(?:moro|cidade|regiao|localidade|mudou|agora em)\b/.test(normalized(latest))){commercial.region=previous.data.plan.region;commercial.unknownRegion=false;commercial.reply=null;}
 if(commercial.ambiguousRegion)return {commercial,draft,reply:'Pode confirmar o nome completo da cidade ou bairro do atendimento? Encontrei mais de uma região parecida.',queue:false,quoted:false,human:false};
 const resolvedReview=!!base.data.review&&!!commercial.region&&!commercial.unknownRegion;
 if(resolvedReview){base.phase='quote';base.data.review=undefined;base.data.plan=undefined;base.dispatch_state='draft';}
 if(base.dispatch_state==='cancelled'){base.dispatch_state='draft';if(!base.data.plan)base.phase='quote';}
 if(previous?.dispatch_state==='accepted'&&!resolvedReview)return {commercial,draft,reply:base.data.discountRequest?'Sua solicitação de desconto já foi encaminhada ao representante. Ele vai avaliar e continuar com você, sem desconto ou reserva confirmados.':base.data.review?'Seu contato já foi encaminhado ao responsável pela avaliação. Ele verificará a possibilidade de atendimento; ainda não há cobertura ou prazo confirmados.':'Seu pedido já foi enviado ao representante. Ele vai continuar o atendimento pelo seu WhatsApp.',queue,quoted,human};
 if(!resolvedReview&&(previous?.dispatch_state==='pending'||previous?.dispatch_state==='uncertain'))return {commercial,draft,reply:previous.dispatch_state==='pending'?'Seu contato está registrado e aguarda o encaminhamento ao responsável.':'Seu contato está registrado. Estamos verificando a confirmação do envio ao responsável para evitar encaminhar duas vezes.',queue,quoted,human};
 if(isLoanRequest(latest)){
  draft.data=recoverCommercialDetails(messages.slice(0,-1),draft.data,contact.phone);
  draft.data.loanRequest=latest.slice(0,700);draft.data.loanLiters=loanLiters(latest);
  if(!draft.data.plan&&commercial.region){const primary=normalized(latest).match(/\b(?:quero|consumo)\D{0,16}(\d{1,3})\b/);if(primary)draft.data.plan=planBarrels(validCatalog,commercial.region,Number(primary[1]))||undefined;}
  if(draft.data.plan){draft.phase=nextDetail(draft);reply='Sim! Vou incluir '+(draft.data.loanLiters?'os '+draft.data.loanLiters+' L extras':'o barril extra')+' em comodato na solicitação para o representante. '+(draft.phase==='confirm'?confirmation(draft,contact.phone):question(draft.phase,draft.data));}
  else{draft.phase='quote';reply='Sim! Vou incluir o pedido de comodato nas informações para o representante. '+(commercial.region?'Qual litragem você quer para consumo?':'Em qual cidade será o atendimento?');}
  return {commercial,draft,reply,queue:false,quoted:false,human:false};
 }
 draft.data=recoverCommercialDetails(messages,draft.data,contact.phone);
 for(const key of detailKeys)if(facts?.[key]&&(key!=='name'||validCustomerName(facts[key]!,draft.data.qualificationMode!=='complete'))&&(!draft.data[key]||latest.toLocaleLowerCase().includes(facts[key]!.toLocaleLowerCase()))){const value=facts[key]!;draft.data[key]=key==='date'&&draft.data.date&&!containsTime(draft.data.date)&&containsTime(value)&&!containsDate(value)?draft.data.date+' às '+value:value;}
 if(draft.data.qualificationMode!=='complete'&&['attendees','homeAddress','deliveryDate','deliveryTime','siteContactName','siteContactPhone'].includes(draft.phase))draft.phase=nextDetail(draft);
 const sizeMessage=sizeRequests(messages.filter(message=>message.author!=='client'||!isLoanRequest(message.body))).at(-1);const sizes=requestedSizes(sizeMessage?.body||'');
 const explicitType=['vinho','refrigerante','espumante','agua'].find(t=>new RegExp('\\b'+t+'\\b').test(normalized(sizeMessage?.body||'')));
 const eligible=explicitType?validCatalog.filter(p=>normalized(p.name).includes(explicitType)):validCatalog;
 const multiple=normalized(sizeMessage?.body||'').match(/\b(\d+)\s+(?:barris?\s+(?:de\s+)?|de\s+)(\d+)\s*(?:litros?|l)\b/);const desired=clarifiedLiters||(multiple?Number(multiple[1])*Number(multiple[2]):sizes.length>1&&/(?:\be\b|\+)/.test(normalized(sizeMessage?.body||''))?sizes.reduce((a,b)=>a+b,0):sizes.length===1?sizes[0]:null);
 const carried=base.data.plan&&base.data.plan.region===commercial.region?base.data.plan:null;
 let plan=commercial.region&&desired?planBarrels(eligible,commercial.region,desired):carried;

 if(!plan&&commercial.region&&yes(latest)){const offer=messages.slice(0,-1).filter(m=>m.author==='ai').at(-1)?.body||'';const offerSizes=requestedSizes(offer);const count=normalized(offer).match(/\b(\d+)\s+(?:barris?\s+(?:de\s+)?)(\d+)\s*l\b/);const liters=count?Number(count[1])*Number(count[2]):offerSizes.length===1?offerSizes[0]:null;const candidate=liters?planBarrels(eligible,commercial.region,liters):null;if(candidate&&offer.includes(candidate.total.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2}))){plan=candidate;base.data.plan=candidate;}}
 if(!plan&&commercial.region&&draft.data.attendees&&!sizes.length&&facts?.intent!=='human'&&(!previous||previous.phase==='quote')){
  const options=eligible.filter(p=>p.region===commercial.region&&Number(p.price)>0).slice(0,5);
  if(options.length)return {commercial,draft,reply:'Para o seu evento com '+draft.data.attendees+' pessoas, temos estas opções:\n'+options.map(p=>p.name+': '+Number(p.price).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})).join('\n')+'\nO consumo varia conforme a duração e quantas pessoas bebem. Qual litragem atende melhor ao seu evento?',queue:false,quoted:true,human:false};
 }

 if(facts?.intent==='human'||/\b(falar|conversar|chamar)\b.{0,20}\b(humano|pessoa|atendente)\b/.test(normalized(latest)))human=true;
 if(commercial.unknownRegion||!commercial.region){
  const attempts=(base.data.locationAttempts||0)+1;draft={phase:'quote',data:{...base.data,address:undefined,plan:undefined,locationAttempts:attempts}};
  if(commercial.unknownRegion||attempts>=3||/n[aã]o (?:sei|quero informar|vou informar)|prefiro n[aã]o/i.test(latest)){
   const review=reviewDraft(draft,commercial.unknownRegion?'no_coverage':'missing_location',regionFact||commercial.locationText||'',messages);draft=review;queue=true;
   reply=commercial.unknownRegion?'Ainda não temos atendimento confirmado aí. Vou deixar seu pedido para a equipe avaliar a possibilidade de atender você.':'Tudo bem. Vou deixar seu contato para a equipe entender a localização e avaliar o atendimento.';
  }else reply=commercial.reply||'Oi! Para qual cidade você precisa do chopp?';
  return {commercial,draft,reply,queue,quoted,human};
 }
 // Dúvidas e pesquisas devem usar o conhecimento do agente, mesmo quando
 // a primeira mensagem também menciona uma litragem. Não cotar nem avançar
 // a qualificação automaticamente ao responder condições ou rendimento.
 const inquiry=normalized(latest);
 const knowledgeQuestion=/\b(chopeira|copos?|cilindro|co2|acessorios?|kit|instalacao|montagem|retirada|pagamento|pagar|frete|entrega|rendimento|rende|rendem|serve|servem|pessoas|convidados|consumo|comparar|compare|comparacao)\b/.test(inquiry)&&(/\?|\b(como|qual|quais|quanto|quantas|quantos|saber|vem|inclui|incluso|junto|serve|servem|rende|rendem|compare|comparar)\b/.test(inquiry)||facts?.intent==='question');
 if(knowledgeQuestion||/\b(so estou pesquisando|so pesquisando|apenas pesquisando|so uma simulacao|sem reservar|nao quero reservar|nao registre|nao encaminhe)\b/.test(inquiry)){commercial.reply=null;return {commercial,draft,reply:null,queue:false,quoted:false,human};}
 if(!plan){draft={phase:'quote',data:{...base.data,plan:undefined}};reply=draft.data.qualificationMode!=='complete'&&!sizes.length?sevenLitersQuestion(commercial.region,validCatalog):commercial.reply||(sizes.length?'Vou pedir à equipe para conferir uma opção para você.':null);return {commercial,draft,reply,queue,quoted,human};}
 const availabilityQuestion=requestedSizes(latest).length===1&&(/\?/.test(latest)||/\b(?:tem|possui|trabalha|disponivel|vendem)\b/.test(normalized(latest)))&&!/\b(?:como|rende|serve|consumo|pessoas|comparar|compare)\b/.test(normalized(latest));
 if(availabilityQuestion&&plan.liters>plan.requestedLiters){draft={phase:'quote',data:{...base.data,plan}};return {commercial,draft,reply:salesQuote(plan,true),queue:false,quoted:true,human};}
 const same=samePlan(base.data.plan,plan);
 const earlierOffer=!base.data.plan&&plan.liters===plan.requestedLiters&&messages.some(m=>m.author==='ai'&&requestedSizes(m.body).includes(plan!.liters)&&m.body.includes(plan!.total.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2}))&&m.body.toLocaleLowerCase().includes(plan!.region.toLocaleLowerCase()));
 if(earlierOffer){draft.data.plan=plan;draft.phase=nextDetail(draft);return {commercial,draft,reply:draft.phase==='confirm'?confirmation(draft,contact.phone):question(draft.phase,draft.data),queue:false,quoted:false,human};}
 if(!same){if(base.data.plan&&base.data.plan.region!==plan.region&&!latest.includes(facts?.address||'\u0000'))base.data.address=undefined;draft={phase:'quote',data:{...base.data,plan}};quoted=true;reply=salesQuote(plan);if(draft.data.qualificationMode!=='complete'&&plan.liters===plan.requestedLiters){draft.phase=nextDetail(draft);reply=reply.replace(/Essa litragem atende ao seu evento\?$/,'').trim()+' '+(draft.phase==='confirm'?confirmation(draft,contact.phone):question(draft.phase,draft.data));}return {commercial,draft,reply,queue,quoted,human};}
 const correction=!!facts?.date&&facts.date!==previous?.data.date||/\b(?:sera|seria|sabado|domingo|segunda|terca|quarta|quinta|sexta|horario|as \d|mesmo|mesma|corrigir|correcao)\b/.test(normalized(latest));
 if(stop(latest)||facts?.intent==='cancel'&&['quote','confirm'].includes(draft.phase)&&!correction&&/^(?:nao|negativo)$/.test(normalized(latest))){draft={phase:'quote',data:{...base.data,plan}};reply='Tudo bem. Não encaminhei a solicitação ao representante. Quer consultar outra opção?';return {commercial,draft,reply,queue,quoted,human};}
 const agreed=yes(latest)||(consentGuard(latest)&&['continue','confirm'].includes(facts?.intent||''));
 if(draft.phase==='quote'){
  if(!agreed){reply=commercial.reply;return {commercial,draft,reply,queue,quoted,human};}
  draft.phase=nextDetail(draft);reply=draft.phase==='confirm'?confirmation(draft,contact.phone):question(draft.phase,draft.data);
 }else{
  const value=latest.slice(0,300).trim();const isQuestion=!/^https:\/\/|^Localização compartilhada:/i.test(value)&&(facts?.intent==='question'||/\?/.test(value)||/^(qual|quanto|como|por que|quais|quero saber)\b/.test(normalized(value)));
  if(isQuestion){reply=commercial.reply;return {commercial,draft,reply,queue,quoted,human};}
  // Delivery answers can contain both fields; event start never implies delivery.
  if(['deliveryDate','deliveryTime'].includes(draft.phase)){
   const date=value.match(/\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b|\b(?:hoje|amanh[ãa]|segunda(?:-feira)?|ter[çc]a(?:-feira)?|quarta(?:-feira)?|quinta(?:-feira)?|sexta(?:-feira)?|s[áa]bado|domingo)\b/i)?.[0];
   const time=value.match(/\b(?:[01]?\d|2[0-3])(?::[0-5]\d|\s*h(?:oras?)?(?:\s*[0-5]\d)?)\b|\b(?:meio[- ]dia|meia[- ]noite)\b/i)?.[0];
   if(date&&time){draft.data.deliveryDate=date;draft.data.deliveryTime=time;draft.phase=nextDetail(draft);reply=draft.phase==='confirm'?confirmation(draft,contact.phone):question(draft.phase,draft.data);return {commercial,draft,reply,queue,quoted,human};}
  }
  if(draft.phase!=='confirm'&&detailKeys.includes(draft.phase as DetailKey)&&detailComplete(draft.data,draft.phase as DetailKey)&&(draft.data[draft.phase as DetailKey]!==previous?.data[draft.phase as DetailKey]||yes(latest))){draft.phase=nextDetail(draft);reply=draft.phase==='confirm'?confirmation(draft,contact.phone):question(draft.phase,draft.data);return {commercial,draft,reply,queue,quoted,human};}
  if(draft.phase==='attendees'){
   const count=normalized(value).match(/^(?:em media |cerca de |umas? |aproximadamente )?(\d{1,4})(?:\s*(?:pessoas|convidados|adultos))?[.!]?$/);if(count&&Number(count[1])>0){draft.data.attendees=Number(count[1]);draft.phase=nextDetail(draft);reply=draft.phase==='confirm'?confirmation(draft,contact.phone):question(draft.phase,draft.data);}else reply=question('attendees',draft.data);
  }else if(draft.phase==='name'){
   if(yes(value)||isGreeting(value)){reply=question('name');return {commercial,draft,reply,queue,quoted,human};}
   const name=value.replace(/^(meu nome [ée]|me chamo|nome:)\s*/i,'');if(!validCustomerName(name,draft.data.qualificationMode!=='complete')){reply=null;return {commercial,draft,reply,queue,quoted,human};}draft.data.name=name;draft.phase=nextDetail(draft);reply=draft.phase==='confirm'?confirmation(draft,contact.phone):question(draft.phase,draft.data);
  }else if(['cpf','eventType','deliveryDate','deliveryTime','paymentPreference','siteContactName','siteContactPhone'].includes(draft.phase)){
   const key=draft.phase as DetailKey;
   if(key==='eventType'&&draft.data.qualificationMode!=='complete'&&/^[1-6]$/.test(value)){draft.data.eventType=SEVEN_EVENT_TYPES[Number(value)-1];draft.phase=nextDetail(draft);reply=question(draft.phase,draft.data);return {commercial,draft,reply,queue,quoted,human};}
   if(key==='cpf'){
    if(/mais tarde|depois|prefiro n[aã]o/i.test(value)){draft.data.cpfDeferred=true;}
    else if(!validCPF(value)){reply='Confira o CPF e envie os 11 números. Se preferir, pode informar depois ao representante.';return {commercial,draft,reply,queue,quoted,human};}
    else draft.data.cpf=value.replace(/\D/g,'');
    }else if(key==='deliveryDate'){
    if(/^(sim|mesmo dia|no mesmo dia|na data do evento|no dia do evento)\b/.test(normalized(value))&&draft.data.date)draft.data.deliveryDate=draft.data.date;else if(containsDate(value))draft.data.deliveryDate=value;else{reply=question('deliveryDate',draft.data);return {commercial,draft,reply,queue,quoted,human};}
   }else if(key==='eventType'&&/^(sim|nao|não|ok|isso|certo)$/i.test(value)){reply=question(key);return {commercial,draft,reply,queue,quoted,human};}
   else if(key==='deliveryTime'&&!containsTime(value)){reply='Qual é o horário da entrega? Pode informar, por exemplo, 18:00.';return {commercial,draft,reply,queue,quoted,human};}
   else if(key==='paymentPreference'){
    const preference=paymentPreference(value);if(!preference){reply='Você pode escolher Pix, dinheiro ou cartão. Qual prefere?';return {commercial,draft,reply,queue,quoted,human};}draft.data.paymentPreference=preference;
   }
   else if(key==='siteContactName'&&draft.data.siteContactSelf!==false&&(yes(value)||/^(eu|eu mesmo|eu mesma|sou eu)$/i.test(value))){draft.data.siteContactSelf=true;draft.data.siteContactName=draft.data.name;draft.data.siteContactPhone=contact.phone;}
   else if(key==='siteContactName'&&/^nao\b/.test(normalized(value))){draft.data.siteContactSelf=false;reply='Qual é o nome de quem vai acompanhar a instalação e a retirada no local?';return {commercial,draft,reply,queue,quoted,human};}
   else if(key==='siteContactName'&&yes(value)){reply=question(key,draft.data);return {commercial,draft,reply,queue,quoted,human};}
   else if(key==='siteContactPhone'){
    const number=/mesmo|meu n[uú]mero/i.test(value)?contact.phone:value.replace(/\D/g,'');
    if(!/^\d{8,15}$/.test(number)){reply=question(key);return {commercial,draft,reply,queue,quoted,human};}draft.data.siteContactPhone=number;
   }else draft.data[key]=value;
   if(key==='deliveryTime'&&!draft.data.deliveryDate&&draft.data.date)draft.data.deliveryDate=draft.data.date.replace(/\s*(?:[àa]s\s*)?\b(?:[01]?\d|2[0-3])(?::[0-5]\d|\s*h(?:oras?)?(?:\s*[0-5]\d)?)\b.*$/i,'').trim();
   draft.phase=nextDetail(draft);reply=draft.phase==='confirm'?confirmation(draft,contact.phone):question(draft.phase,draft.data);
  }else if(draft.phase==='homeAddress'){
   if(value.length<8||!/\d|rua|avenida|quadra|bairro|estrada/i.test(value)){reply=null;return {commercial,draft,reply,queue,quoted,human};}draft.data.homeAddress=value;draft.phase=nextDetail(draft);reply=draft.phase==='confirm'?confirmation(draft,contact.phone):question(draft.phase,draft.data);
  }else if(draft.phase==='address'){
   if(/^(nao|outro|em outro|sera em outro)\b/.test(normalized(value))&&!/\d|rua|avenida|quadra/.test(normalized(value))){draft.data.eventAtOtherAddress=true;reply='Qual é o endereço do evento?';return {commercial,draft,reply,queue,quoted,human};}
   if(draft.data.homeAddress&&/^(sim|isso|mesmo|mesma|e (?:o |no |na |a )?mesm[oa]|no mesmo|na mesma|na minha casa)/.test(normalized(value))){draft.data.address=draft.data.homeAddress;draft.phase=nextDetail(draft);reply=draft.phase==='confirm'?confirmation(draft,contact.phone):question(draft.phase,draft.data);return {commercial,draft,reply,queue,quoted,human};}
   const address=value.replace(/^(endere[cç]o:)\s*/i,'');if(address.length<8||yes(address)||!/(?:\d|rua|avenida|quadra|fazenda|sitio|bairro|estrada)/i.test(address)){reply=null;return {commercial,draft,reply,queue,quoted,human};}draft.data.address=address;draft.phase=nextDetail(draft);reply=draft.phase==='confirm'?confirmation(draft,contact.phone):question(draft.phase,draft.data);
  }else if(draft.phase==='eventLocation'){
   if(/\b(mais tarde|depois|outra hora|agora nao|nao posso agora)\b/.test(normalized(value))){draft.data.eventLocationDeferred=true;draft.phase=nextDetail(draft);reply=draft.phase==='confirm'?confirmation(draft,contact.phone):'Tudo bem, a localização fica pendente. '+question(draft.phase,draft.data);return {commercial,draft,reply,queue,quoted,human};}
   if(!/https:\/\/(?:maps\.app\.goo\.gl|(?:www\.)?google\.[a-z.]+\/maps|maps\.google\.[a-z.]+|goo\.gl\/maps)|-?\d{1,2}\.\d+\s*,\s*-?\d{1,3}\.\d+/i.test(value)){reply='Pode compartilhar a localização do evento pelo WhatsApp ou enviar o link do mapa?';return {commercial,draft,reply,queue,quoted,human};}draft.data.eventLocation=value;draft.phase=nextDetail(draft);reply=draft.phase==='confirm'?confirmation(draft,contact.phone):question(draft.phase,draft.data);
  }else if(draft.phase==='date'){
   if(!containsDate(value)&&!containsTime(value)||yes(value)){reply=null;return {commercial,draft,reply,queue,quoted,human};}draft.data.date=draft.data.date&&!containsTime(draft.data.date)&&containsTime(value)&&!containsDate(value)?draft.data.date+' às '+value:value;draft.phase=nextDetail(draft);reply=draft.phase==='confirm'?confirmation(draft,contact.phone):question(draft.phase,draft.data);
  }else if(draft.phase==='confirm'){
   const change=normalized(value).match(/(?:alterar|corrigir|mudar)\s+(nome|endereco|data)/)?.[1];if(change){draft.phase=change==='nome'?'name':change==='endereco'?'address':'date';reply=question(draft.phase,draft.data);}
   else if(detailKeys.some(k=>base.data[k]!==previous?.data[k]))reply=confirmation(draft,contact.phone);
   else if(agreed&&nextDetail(draft)!=='confirm'){draft.phase=nextDetail(draft);reply=question(draft.phase,draft.data);}
   else if(agreed){draft.data.notes=messages.filter(m=>m.author==='client').slice(-12).map(m=>m.body).join('\n').slice(0,1800);draft.phase='queued';queue=true;reply='Combinado! Vou encaminhar seu pedido e aviso aqui quando o envio for confirmado.';}
   else reply='Posso encaminhar o resumo acima ao representante? Responda OK ou indique o que deseja corrigir.';
  }
 }
 return {commercial,draft,reply,queue,quoted,human};
}
export function qualificationFallback(flow:ReturnType<typeof commercialFlow>,phone:string){if(!flow.draft.data.plan)return flow.commercial.region?sevenLitersQuestion(flow.commercial.region,flow.commercial.available):sevenGreeting(phone);flow.draft.phase=nextDetail(flow.draft);return flow.draft.phase==='confirm'?confirmation(flow.draft,phone):question(flow.draft.phase,flow.draft.data);}
function salesQuote(plan:BarrelPlan,availabilityQuestion=false){const money=(v:number)=>v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});const one=plan.items.length===1&&plan.items[0].quantity===1;const item=plan.items[0];const detail=one?'um barril de '+item.liters+' L por '+money(plan.total):plan.items.map(i=>i.quantity+' '+(i.quantity===1?'barril':'barris')+' de '+i.liters+' L a '+money(i.unitPrice)+(i.quantity>1?' cada':'')).join(' + ')+': '+plan.liters+' L, total de '+money(plan.total);if(availabilityQuestion&&plan.liters>plan.requestedLiters)return 'De '+plan.requestedLiters+' litros não temos. Podemos oferecer '+detail+'. Pode ser para você?';if(plan.liters>plan.requestedLiters)return 'Para '+plan.requestedLiters+' L, podemos oferecer '+detail+' ('+(plan.liters-plan.requestedLiters)+' L a mais). Funciona para você?';return one?'O barril de '+item.liters+' L fica '+money(plan.total)+'. Essa litragem atende ao seu evento?':'Podemos fazer '+detail+'. Essa litragem atende ao seu evento?';}
function nextDetail(draft:CommercialDraft){return nextCommercialDetail(draft.data);}
function confirmation(draft:CommercialDraft,phone:string){const d=draft.data;if(d.qualificationMode!=='complete')return ['Confira rapidinho:',d.name+' · WhatsApp '+phone,planSummary(d.plan!),'CPF: '+maskedCPF(d.cpf),'Tipo: '+d.eventType+' · '+d.attendees+' pessoas','Evento: '+d.date,'Dia da instalação: '+d.deliveryDate,'Residência: '+d.homeAddress,'Endereço do evento: '+d.address,d.eventLocation?'Localização: '+d.eventLocation:null,d.loanRequest?'Comodato solicitado: '+d.loanRequest:null,d.discountRequest?'Desconto solicitado para avaliação: '+d.discountRequest:null,'Posso passar esse pedido ao representante? Responda OK ou me diga o que deseja ajustar.'].filter(Boolean).join('\n\n');return [
 'Confira o resumo do seu pedido:',
 '*Cliente*\nNome: '+d.name+'\nCPF: '+maskedCPF(d.cpf)+'\nWhatsApp: '+phone,
 '*Pedido*\n'+planSummary(d.plan!)+(d.attendees?'\nPessoas informadas: '+d.attendees:''),
 d.loanRequest?'*Comodato solicitado*\n'+(d.loanLiters?d.loanLiters+' L extras. ':'')+d.loanRequest:null,
 '*Evento*\nTipo: '+d.eventType+'\nData e início: '+d.date,
 '*Endereços*\nResidência: '+d.homeAddress+'\nEvento: '+d.address+'\nLocalização: '+(d.eventLocation||'Pendente — cliente enviará depois'),
 '*Instalação*\nDia: '+(d.deliveryDate||'Na data do evento')+'\nAlguém no local a partir de: '+d.deliveryTime,
 '*Pagamento*\nPreferência: '+d.paymentPreference,
 '*Responsável no local*\n'+d.siteContactName+' — '+d.siteContactPhone,
 'Posso encaminhar esses dados ao representante para continuar com você? Responda OK ou me diga o que deseja ajustar.'
 ].filter(Boolean).join('\n\n');}
function question(phase:string,data?:CommercialDetails){if(data?.qualificationMode!=='complete'){const prompt=sevenQuestion(phase,data);if(prompt)return prompt;}if(data?.qualificationMode!=='complete'){if(phase==='attendees')return 'Em média, quantas pessoas vão ao evento?';if(phase==='homeAddress')return 'Qual é o endereço completo da sua residência?';if(phase==='address')return data?.eventAtOtherAddress?'Qual é o endereço do evento?':'O evento será nesse endereço ou em outro local?';if(phase==='deliveryDate')return 'A instalação será no mesmo dia do evento ou em outra data?';if(phase==='eventType')return 'Qual é o tipo de evento?';}if(phase==='siteContactName'&&data?.siteContactSelf===false)return 'Qual é o nome de quem vai acompanhar a instalação e a retirada no local?';if(phase==='date'&&data?.date&&containsDate(data.date)&&!containsTime(data.date))return 'Que horas começa o evento nessa data?';return detailQuestions[phase as DetailKey]||'Posso encaminhar ao representante?';}
export function guardCommercialReply(text:string,flow:ReturnType<typeof commercialFlow>,latest:string,phone:string){
 const body=representativeLanguage(text),plain=normalized(body),input=normalized(latest),data=flow.draft.data;
 if(body.includes('[ENCAMINHAR_HUMANO]')||flow.queue)return body;
 const correction=/\b(?:mudar|alterar|corrigir|outra|outro|mudou)\b/.test(input);
 const key=questionDetail(body);
 const repeatsKnown=!correction&&((!!key&&detailComplete(data,key))||!!data.plan&&/quantos? litros|qual.{0,20}(?:litragem|tamanho|volume)/.test(plain)||!!flow.commercial.region&&/(?:qual|que).{0,25}(?:cidade|regiao|localidade)/.test(plain));
 const promisesForward=/\b(?:encaminhei|enviei|vou (?:encaminhar|enviar|passar)|sera encaminhad[oa]|foi encaminhad[oa]|ja esta encaminhad[oa])\b/.test(plain)||/\brepresentantes?\b.{0,100}\b(?:vai|vao|ira|irao|dara|darao)\b.{0,40}(?:continu|contato)/.test(plain);
 const unconfirmedForward=promisesForward&&!/\bnao.{0,12}(?:encaminhei|enviei|vou|foi)/.test(plain)&&!['pending','uncertain','accepted'].includes(flow.draft.dispatch_state||'');
 const removedQuestion=data.qualificationMode!=='complete'&&!!key&&['homeAddress','deliveryDate','deliveryTime','siteContactName','siteContactPhone'].includes(key);
 if(!repeatsKnown&&!unconfirmedForward&&!removedQuestion)return body;
 if(!data.plan)return flow.commercial.region?sevenLitersQuestion(flow.commercial.region,flow.commercial.available):sevenGreeting(phone);
 if(flow.draft.phase==='quote')return salesQuote(data.plan);
 const next=nextDetail(flow.draft);if(unconfirmedForward&&next==='confirm'&&data.qualificationMode!=='complete'&&!flow.human&&!data.review){flow.queue=true;flow.draft.phase='queued';return 'Registro feito! Estou encaminhando seus dados ao representante.';}return next==='confirm'?confirmation(flow.draft,phone):question(next,data);
}
export function reviewDraft(draft:CommercialDraft,reason:'no_coverage'|'missing_location',location:string,messages:CommercialMessage[]):CommercialDraft{return {phase:'review',data:{...draft.data,plan:undefined,review:{reason,location:location.slice(0,300),notes:messages.filter(m=>m.author==='client').slice(-12).map(m=>m.body).join('\n').slice(0,1800)}}};}
export function reviewSummary(data:CommercialDraft['data'],contact:{name:string;phone:string},id:string){return 'MADAME TULIPA — AVALIAÇÃO DE ATENDIMENTO\nSolicitação: '+id+'\nMotivo: '+(data.review?.reason==='no_coverage'?'Região sem cobertura cadastrada':'Localização não informada / conversa não avançou')+'\nCliente: '+(data.name||contact.name)+'\nWhatsApp: '+contact.phone+'\nFalar com o cliente: https://wa.me/'+contact.phone.replace(/\D/g,'')+'\nLocalidade relatada: '+(data.review?.location||'Não informada')+'\nRelato do cliente:\n'+(data.review?.notes||'Sem detalhes adicionais')+'\nAvalie a possibilidade de atendimento e entre em contato. Não foram confirmados cobertura, preço, reserva ou venda.';}
export function consultantSummary(data:CommercialDraft['data'],phone:string,_id:string,contactName?:string){
 const plan=data.plan!;const money=(v:number)=>v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
 const present=(v?:string)=>!!v?.trim()&&!/^(?:a confirmar|não informad[oa]|pendente|a definir)/i.test(v.trim());
 const row=(label:string,value?:string)=>present(value)?label+': '+value!.trim():null;
 const block=(title:string,rows:(string|null)[])=>{const filled=rows.filter(Boolean);return filled.length?'*'+title+'*\n'+filled.join('\n'):null;};
 const name=data.name&&validCustomerName(data.name,true)?data.name:contactName&&validCustomerName(contactName,true)?contactName:undefined;
 const pending:string[]=[];if(name&&name.trim().split(/\s+/).length<2)pending.push('Confirmar nome completo com o cliente; primeiro nome informado preservado');
 const required:[string,string|undefined][]=data.qualificationMode!=='complete'?[['Nome completo',name],['CPF',data.cpfDeferred?'Informar ao representante':data.cpf],['Tipo de evento',data.eventType],['Data e início do evento',data.date],['Endereço do evento',data.address],['Localização',data.eventLocationDeferred?'Informar ao representante':data.eventLocation],['Forma de pagamento',data.paymentPreference]]:[['Nome completo',name],['CPF',data.cpf],['Tipo de evento',data.eventType],['Endereço residencial',data.homeAddress],['Endereço do evento',data.address],['Localização do evento',data.eventLocation],['Data e início do evento',data.date],['Horário da entrega',data.deliveryTime],['Preferência de pagamento',data.paymentPreference],['Contato no local: nome',data.siteContactName],['Contato no local: WhatsApp',data.siteContactPhone]];
 for(const [label,value]of required)if(!present(value))pending.push(label);
 if(data.qualificationMode==='complete'&&!present(data.installationResponsible))pending.push('Equipe de instalação: representante define');
 if(data.qualificationMode==='complete'&&!present(data.removalResponsible))pending.push('Equipe de retirada: representante define');
 return [
 '*MADAME TULIPA — '+(data.discountRequest?'AVALIAÇÃO DE DESCONTO':'SOLICITAÇÃO DE ATENDIMENTO')+'*',
 data.discountRequest?'*Avaliação de desconto*\nSolicitação do cliente: '+data.discountRequest+'\nDesconto NÃO aprovado. Manter o valor cadastrado; decisão exclusiva do representante.\nCadastro pode estar incompleto; continuar a qualificação com o cliente.':null,
 block('Cliente',[row('Nome',name),row('CPF',data.cpf),row('WhatsApp',phone),row('Falar com o cliente',phone?'https://wa.me/'+phone.replace(/\D/g,''):undefined)]),
 '*Pedido*\n'+plan.items.map(i=>i.quantity+' × '+i.name+'\nValor unitário: '+money(i.unitPrice)).join('\n\n')+'\n\nVolume total: '+plan.liters+' L\nValor total: '+money(plan.total),
 block('Evento / entrega',[row('Tipo',data.eventType),row('Pessoas informadas',data.attendees?String(data.attendees):undefined),row('Data e horário do evento',data.date),row('Dia da instalação',data.deliveryDate),row('Horário para receber a instalação',data.deliveryTime),row('Região',plan.region),row('Endereço',data.address)]),
 data.homeAddress!==data.address?block('Residência',[row('Endereço',data.homeAddress)]):null,
 block('Localização do evento',[present(data.eventLocation)?data.eventLocation!:null]),
 block('Comodato solicitado',[row('Volume extra',data.loanLiters?data.loanLiters+' L':undefined),row('Pedido do cliente',data.loanRequest),data.loanRequest?'Alinhar cobrança, uso e devolução com o cliente. O volume extra não foi somado automaticamente ao valor do pedido.':null]),
 block('Dúvidas para o representante',[(data.representativeQuestions||[]).join('\n')||null]),
 block('Pagamento',[row('Preferência',data.paymentPreference),'Pagamento ainda não confirmado.']),
 block('Contato do cliente no local',[row('Nome',data.siteContactName),row('WhatsApp',data.siteContactPhone)]),
 block('Equipe do representante',[row('Instalação',data.installationResponsible),row('Retirada',data.removalResponsible)]),
 pending.length?'*Pendências para o representante*\n'+pending.map(item=>'• '+item).join('\n'):null,
 data.discountRequest?'*Próximo passo*\nAvaliar a solicitação de desconto e continuar o atendimento.\nDesconto, reserva e pagamento não confirmados.':'*Próximo passo*\nEntrar em contato para confirmar a data, a disponibilidade e a entrega.\nInteresse confirmado; reserva e pagamento ainda não confirmados.'
 ].filter(Boolean).join('\n\n');
}
