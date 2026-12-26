import {formatEventOptions} from './seven-steps.js';
import {isLoanRequest} from './loan-request.js';
import {questionDetail} from './commercial-memory.js';
import {containsDate,containsTime} from './commercial-details.js';
import {normalized,type CommercialMessage} from './commercial-context.js';
import type {commercialFlow} from './commercial-flow.js';
const alternatives:Record<string,string>={
 name:'Para registrar o pedido, pode me passar seu nome completo?',
 cpf:'Faltou apenas o CPF do cadastro. Pode enviar os 11 números ou prefere informar depois ao representante?',
 eventType:'É uma comemoração pessoal, evento da empresa ou outro tipo de evento?',
 homeAddress:'Pode me passar seu endereço residencial com rua, número, bairro, cidade e complemento?',
 address:'O local do evento é o mesmo endereço da sua casa ou será em outro endereço?',
 eventLocation:'Consegue enviar o pin ou o link do mapa do evento? Se preferir, pode mandar depois.',
 date:'Em que dia e a que horas o evento começa?',
 'date:hour':'Já anotei o dia. Falta só o horário de início do evento; que horas será?',
 deliveryTime:'Para combinar a instalação da chopeira, a partir de que horas alguém poderá receber o representante no local?',
 paymentPreference:'Para eu registrar sua preferência: Pix, dinheiro ou cartão?',
 'siteContactName:self':'A instalação e a retirada serão acompanhadas por você mesmo?',
 siteContactName:'Como se chama a pessoa que estará no local para acompanhar a instalação e a retirada?',
 siteContactPhone:'Pode me passar o WhatsApp da pessoa responsável no local?',
};
/** Persisted with the commercial draft: retries survive worker restarts and deployments. */
export function prepareCommercialQuestion(body:string,flow:ReturnType<typeof commercialFlow>,messages:CommercialMessage[]){
 if(flow.queue||flow.human||['quote','confirm','queued','review'].includes(flow.draft.phase)||body.includes('[ENCAMINHAR_HUMANO]'))return {text:body,human:false};
 if(isLoanRequest(messages.filter(message=>message.author==='client').at(-1)?.body||'')&&flow.draft.data.loanRequest)return {text:body,human:false};
 const field=questionDetail(body);if(!field)return {text:body,human:false};
 // The model can phrase the question naturally, but the choice list must not disappear.
 if(field==='eventType'&&!flow.draft.data.eventType)body=formatEventOptions(body);
 const scope=(q:string)=>field==='siteContactName'&&/sera voce|voce mesmo|voce mesma/.test(normalized(q))?'siteContactName:self':field==='date'&&containsDate(flow.draft.data.date||'')&&!containsTime(flow.draft.data.date||'')&&/^(que horas|ja anotei o dia)|falta so o horario/.test(normalized(q))?'date:hour':field;
 const key=scope(body),stored=flow.draft.data.questionAttempts||{};
 const historical=messages.filter(m=>m.author==='ai'&&questionDetail(m.body)===field&&scope(m.body)===key&&!/confir|resumo/i.test(m.body)).length;
 const attempts=Math.max(stored[key]||0,historical);

 flow.draft.data.questionAttempts={...stored,[key]:attempts+1};
 // Keep the answer to the customer's question; never replace it with a bare script step.
 if(flow.draft.data.qualificationMode!=='complete')return {text:body,human:false};
 if(field==='address'&&flow.draft.data.eventAtOtherAddress)return {text:attempts?'Pode me passar rua, número e bairro do local do evento?':body,human:false};
 return {text:attempts>=2?'Para continuar com o pedido, '+(alternatives[key]||alternatives[field]||body).replace(/^./,letter=>letter.toLocaleLowerCase()):attempts===1?(alternatives[key]||alternatives[field]||body):body,human:false};
}
