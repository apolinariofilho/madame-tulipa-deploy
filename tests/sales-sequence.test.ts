import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {commercialFlow,type CommercialDraft} from '../apps/worker/commercial-flow.js';
import {prepareCommercialQuestion} from '../apps/worker/commercial-questions.js';
import {COMMERCIAL_HISTORY_LIMIT,SALES_CONVERSATION_POLICY} from '../packages/contracts/sales-conversation.js';
import {agentSystem,agentInput} from '../apps/api/agents.js';
import {createDefaultAgent} from '../packages/contracts/default-agent.js';
const catalog=[{id:'30',name:'Chopp 30 L',region:'Luziânia',price:470,consultant_name:'Representante',consultant_phone:'5561999991111'},{id:'50',name:'Chopp 50 L',region:'Luziânia',price:590,consultant_name:'Representante',consultant_phone:'5561999991111'}];
const contact={qualificationMode:'complete',phone:'5561999992222',region:null};
function conversation(){let draft:CommercialDraft|null=null;const history:{author:string;body:string}[]=[];return {say(body:string){history.push({author:'client',body});const result=commercialFlow(history,catalog,contact,draft);draft=result.draft;if(result.reply)history.push({author:'ai',body:result.reply});return result;}};}
test('sequência nova: pessoas, preços, dados, instalação e próprio cliente, sem repetir entrega ou telefone',()=>{
 const c=conversation();assert.match(c.say('oi').reply!,/cidade ou região/);
 assert.match(c.say('Luziânia').reply!,/quantas pessoas.*litragem/);
 const options=c.say('40 pessoas');assert.equal(options.draft.data.attendees,40);assert.match(options.reply!,/470,00/);assert.match(options.reply!,/590,00/);assert.equal(options.draft.data.plan,undefined);
 assert.match(c.say('50 litros').reply!,/litragem atende/);assert.equal(c.say('sim').draft.phase,'name');
 assert.equal(c.say('João da Silva').draft.phase,'cpf');assert.equal(c.say('52998224725').draft.phase,'eventType');
 assert.equal(c.say('Aniversário').draft.phase,'homeAddress');assert.equal(c.say('Rua Exemplo 20, Centro').draft.phase,'address');
 assert.equal(c.say('sim').draft.phase,'eventLocation');assert.equal(c.say('https://maps.google.com/?q=-16.2,-47.9').draft.phase,'date');
 const install=c.say('22/12/2030 às 20:00');assert.equal(install.draft.phase,'deliveryTime');assert.match(install.reply!,/receber o representante e instalar/);assert.equal(install.draft.data.deliveryTime,undefined);
 const payment=c.say('15:00');assert.equal(payment.draft.phase,'paymentPreference');assert.match(payment.reply!,/Pix, dinheiro ou cartão/);
 assert.equal(c.say('Pix').draft.phase,'siteContactName');const summary=c.say('sim');
 assert.equal(summary.draft.phase,'confirm');assert.equal(summary.draft.data.siteContactName,'João da Silva');assert.equal(summary.draft.data.siteContactPhone,contact.phone);
 assert.match(summary.reply!,/\*Cliente\*\n/);assert.match(summary.reply!,/\*Responsável no local\*/);assert.doesNotMatch(summary.reply!,/undefined/);assert.equal(summary.queue,false);
 assert.equal(c.say('OK').queue,true);
});
test('resposta numérica à pergunta pessoas ou litros pede unidade e preserva a escolha',()=>{
 for(const unit of ['pessoas','litros']){const c=conversation();c.say('Luziânia');const ambiguous=c.say('40');assert.equal(ambiguous.draft.data.plan,undefined);assert.match(ambiguous.reply!,/40 pessoas ou 40 litros/);const answer=c.say(unit);if(unit==='pessoas'){assert.equal(answer.draft.data.attendees,40);assert.equal(answer.draft.data.plan,undefined);}else assert.equal(answer.draft.data.plan?.requestedLiters,40);}
});
test('não ao próprio responsável pede nome e WhatsApp sem cancelar o pedido',()=>{
 const c=conversation();const start=c.say('30 litros em Luziânia');
 const data={...start.draft.data,name:'João Silva',cpf:'52998224725',eventType:'Festa',homeAddress:'Rua A 10',address:'Rua A 10',eventLocationDeferred:true,date:'sábado às 20h',deliveryTime:'15:00',paymentPreference:'Dinheiro'};
 let r=commercialFlow([{author:'client',body:'não'}],catalog,contact,{phase:'siteContactName',data},{intent:'cancel'});
 assert.equal(r.draft.phase,'siteContactName');assert.equal(r.draft.data.siteContactSelf,false);assert.match(r.reply!,/nome de quem/);
 r=commercialFlow([{author:'client',body:'Maria Silva'}],catalog,contact,r.draft);assert.equal(r.draft.phase,'siteContactPhone');
 r=commercialFlow([{author:'client',body:'5561999993333'}],catalog,contact,r.draft);assert.equal(r.draft.phase,'confirm');assert.equal(r.draft.data.siteContactName,'Maria Silva');
});
test('pergunta ausente tem segunda redação e não entra em loop, com contador persistente',()=>{
 const c=conversation();c.say('30 litros em Luziânia');let r=c.say('sim');
 const first=prepareCommercialQuestion(r.reply!,r,[]);assert.equal(first.human,false);
 const persisted=JSON.parse(JSON.stringify(r.draft));r=commercialFlow([{author:'client',body:'oi'}],catalog,contact,persisted);
 const second=prepareCommercialQuestion('Qual é o seu nome completo?',r,[]);assert.notEqual(first.text,second.text);assert.equal(second.human,false);
 const reloaded=JSON.parse(JSON.stringify(r.draft));r=commercialFlow([{author:'client',body:'opa'}],catalog,contact,reloaded);
 const third=prepareCommercialQuestion('Qual é o seu nome completo?',r,[]);assert.equal(third.human,false);assert.match(third.text,/continuar com o pedido/);
});
test('memória maior aproveita nome e CPF no início de uma conversa longa e mantém política em agentes editados',()=>{
 const c=conversation();const quote=c.say('30 litros em Luziânia');
 const messages=[{author:'ai',body:'Qual é o seu nome completo?'},{author:'client',body:'João da Silva'},{author:'ai',body:'Qual é o seu CPF?'},{author:'client',body:'52998224725'},...Array.from({length:70},(_,i)=>({author:i%2?'ai':'client',body:'Comentário sobre o evento'})),{author:'client',body:'sim'}];
 const r=commercialFlow(messages,catalog,contact,{phase:'quote',data:quote.draft.data});assert.equal(r.draft.data.name,'João da Silva');assert.equal(r.draft.data.cpf,'52998224725');assert.equal(r.draft.phase,'eventType');
 assert.equal(COMMERCIAL_HISTORY_LIMIT,120);assert.match(agentSystem({purpose:'sales',instructions:'Texto antigo'}),/somente o necessário/);
 const preset=createDefaultAgent();assert.equal(agentInput.safeParse(preset).success,true);assert.ok(preset.config.instructions.includes(SALES_CONVERSATION_POLICY));
});
test('instalação nova usa o mesmo preset do código, sem instruções antigas no SQL',async()=>{
 const sql=await readFile(new URL('../infra/015_default_agent.sql',import.meta.url),'utf8');const presets=[...sql.matchAll(/'((?:[^']|'')*)'::jsonb/g)].map(m=>JSON.parse(m[1].replaceAll("''","'")));
 assert.equal(presets.length,9);const upgrade=await readFile(new URL('../infra/027_event_options.sql',import.meta.url),'utf8');const match=[...upgrade.matchAll(/'((?:[^']|'')*)'::jsonb/g)][0];const patch=JSON.parse(match[1].replaceAll("''","'"));assert.equal(patch.instructions,createDefaultAgent().config.instructions);assert.equal(patch.questions,createDefaultAgent().config.questions);assert.match(upgrade,/WHERE is_default AND config->>/);for(const preset of presets)assert.doesNotMatch(preset.instructions,/consultor/i);
});

test('fluxo real com preparação das perguntas percorre todos os campos sem pausar antes do OK final',()=>{
 let draft:CommercialDraft|null=null;const history:{author:string;body:string}[]=[];
 const turn=(body:string)=>{history.push({author:'client',body});const result=commercialFlow(history,catalog,contact,draft);draft=result.draft;assert.equal(result.human,false);if(result.reply){const prepared=prepareCommercialQuestion(result.reply,result,history);assert.equal(prepared.human,false);history.push({author:'ai',body:prepared.text});}return result;};
 turn('Quero 30 litros em Luziânia');assert.equal(turn('sim').draft.phase,'name');
 const steps:[string,string][]=[['João da Silva','cpf'],['52998224725','eventType'],['Aniversário','homeAddress'],['Rua Residencial 10, Centro','address'],['Avenida do Evento 50, Condomínio Primavera','eventLocation'],['https://maps.google.com/?q=-16.2,-47.9','date'],['22/12/2030 às 20:00','deliveryTime'],['16:00','paymentPreference'],['Pix','siteContactName'],['não','siteContactName'],['Maria da Silva','siteContactPhone'],['5561999993333','confirm']];
 for(const[answer,phase]of steps){const result=turn(answer);assert.equal(result.draft.phase,phase,answer);assert.equal(result.queue,false,answer);}
 assert.equal(turn('OK').queue,true);
});
