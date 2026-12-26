import {test} from 'node:test';
import assert from 'node:assert/strict';
import {commercialFlow,guardCommercialReply,type CommercialDraft} from '../apps/worker/commercial-flow.js';
import {planBarrels} from '../apps/worker/barrel-plan.js';
import {recoverCommercialDetails} from '../apps/worker/commercial-memory.js';
import {sizeRequests} from '../apps/worker/commercial-context.js';
import {representativeLanguage} from '../packages/contracts/commercial-language.js';
import {agentSystem} from '../apps/api/agents.js';
import {createDefaultAgent} from '../packages/contracts/default-agent.js';
import {verifiedUnderstanding,understandCustomer} from '../apps/worker/customer-understanding.js';
import {isGreeting} from '../apps/worker/commercial-context.js';
const catalog=[{id:'30',name:'Chopp 30 L',region:'Luziânia',price:470,consultant_name:'Representante Exemplo',consultant_phone:'5561999991111'}];
const contact={qualificationMode:'complete',phone:'5561999992222',region:'Luziânia'};
test('cadastro novo recebe saudação inicial mesmo se o modelo inventar intenção humana',async()=>{
 for(const body of ['oii','opa!!','Oi, tudo bem?','Bom dia!']){
  assert.equal(isGreeting(body),true,body);
  const messages=[{author:'client',body}];
  assert.equal(verifiedUnderstanding('{"intent":"human"}',messages).intent,'information');
  assert.deepEqual(await understandCustomer(messages,null,{provider:'missing',model:'missing'},'Encaminhar dúvidas'),{intent:'information'});
  const flow=commercialFlow(messages,catalog,{phone:contact.phone,region:null},null,{intent:'human'});
  assert.equal(flow.human,false);assert.equal(flow.queue,false);assert.equal(flow.draft.data.plan,undefined);assert.match(flow.reply!,/cidade será a entrega/);
 }
 let previous:CommercialDraft|null=null;const greetingHistory:{author:string;body:string}[]=[];for(let i=0;i<5;i++){greetingHistory.push({author:'client',body:'opa!!'});const flow=commercialFlow(greetingHistory,catalog,{phone:contact.phone,region:null},previous);assert.equal(flow.queue,false);assert.equal(flow.draft.data.locationAttempts,undefined);previous=flow.draft;}
 assert.equal(isGreeting('Oi, quero falar com um representante'),false);
 assert.equal(isGreeting('Oi, moro em Luziânia'),false);
 assert.equal(verifiedUnderstanding('{"intent":"human"}',[{author:'client',body:'Quero falar com um representante'}]).intent,'human');
});
test('30 e Litros em mensagens separadas formam uma escolha, sem confundir data ou telefone',()=>{
 const messages=[{author:'ai',body:'Quantos litros você precisa?'},{author:'client',body:'30'},{author:'client',body:'Litros'}];
 const r=commercialFlow(messages,catalog,contact);assert.equal(r.draft.data.plan?.liters,30);assert.equal(r.draft.data.plan?.total,470);
 assert.equal(sizeRequests([{author:'ai',body:'Qual horário do evento?'},{author:'client',body:'20'}]).length,0);
 assert.equal(sizeRequests([{author:'ai',body:'Qual o telefone?'},{author:'client',body:contact.phone}]).length,0);
});
test('histórico de cotação e endereços recupera avaliação antiga sem repetir a litragem',()=>{
 const messages=[{author:'client',body:'luziania'},{author:'ai',body:'Quantos litros você precisa?'},{author:'client',body:'30'},{author:'client',body:'Litros'},{author:'ai',body:'Para 30 litros em Luziânia, fica R$ 470,00. Para qual data será o evento?'},{author:'client',body:'sábado às 20h'},{author:'ai',body:'Qual é o seu endereço residencial completo?'},{author:'client',body:'Rua Exemplo 20, Centro'},{author:'ai',body:'O evento será no mesmo endereço residencial?'},{author:'client',body:'Sim'}];
 const previous:CommercialDraft={phase:'review',dispatch_state:'pending',data:{review:{reason:'missing_location',location:'',notes:''}}};
 const r=commercialFlow(messages,catalog,contact,previous);
 assert.equal(r.draft.data.review,undefined);assert.equal(r.draft.data.plan?.liters,30);assert.equal(r.draft.data.homeAddress,'Rua Exemplo 20, Centro');assert.equal(r.draft.data.address,'Rua Exemplo 20, Centro');assert.equal(r.draft.data.date,'sábado às 20h');assert.equal(r.draft.phase,'name');assert.match(r.reply!,/nome completo/);assert.doesNotMatch(r.reply!,/litros|cidade|região/);
});
test('cancelamento de fila preserva plano e dados já respondidos',()=>{
 const previous:CommercialDraft={phase:'eventType',dispatch_state:'cancelled',data:{plan:planBarrels(catalog,'Luziânia',30)!,name:'João Exemplo',cpf:'52998224725'}};
 const r=commercialFlow([{author:'client',body:'30 litros em Luziânia'},{author:'client',body:'Aniversário'}],catalog,contact,previous);
 assert.equal(r.draft.data.plan?.total,470);assert.equal(r.draft.data.name,'João Exemplo');assert.equal(r.draft.data.eventType,'Aniversário');assert.equal(r.draft.phase,'homeAddress');
});
test('sim não vira tipo de evento e informação antiga não substitui a correção registrada',()=>{
 const previous:CommercialDraft={phase:'eventType',data:{plan:planBarrels(catalog,'Luziânia',30)!,name:'João Exemplo',cpf:'52998224725',homeAddress:'Rua Nova 20'}};
 const r=commercialFlow([{author:'client',body:'30 litros em Luziânia'},{author:'client',body:'sim'}],catalog,contact,previous,{intent:'continue',homeAddress:'Rua Antiga 10'});
 assert.equal(r.draft.data.eventType,undefined);assert.equal(r.draft.data.homeAddress,'Rua Nova 20');assert.equal(r.draft.phase,'eventType');
});
test('horário complementa a data já informada sem reiniciar a pergunta',()=>{
 const data={plan:planBarrels(catalog,'Luziânia',30)!,name:'João Exemplo',cpf:'52998224725',eventType:'Aniversário',homeAddress:'Rua Exemplo 10',address:'Rua Exemplo 10',eventLocationDeferred:true,date:'sábado'};
 const r=commercialFlow([{author:'ai',body:'Que horas começa o evento nessa data?'},{author:'client',body:'20:00'}],catalog,contact,{phase:'date',data});
 assert.equal(r.draft.data.date,'sábado às 20:00');assert.equal(r.draft.phase,'deliveryTime');
});
test('saída não repete campo conhecido nem promete encaminhamento que não foi enfileirado',()=>{
 const plan=planBarrels(catalog,'Luziânia',30)!;const r=commercialFlow([{author:'client',body:'sim'}],catalog,contact,{phase:'name',data:{plan}});
 for(const text of ['Temos representante em Luziânia! Quantos litros você precisa?','OK, vou encaminhar sua solicitação ao consultor da região.']){const safe=guardCommercialReply(text,r,'sim',contact.phone);assert.match(safe,/nome completo/);assert.doesNotMatch(safe,/consultor|encaminhar sua solicitação|Quantos litros/);}
});
test('representante é usado também para instruções antigas e saída do modelo',()=>{
 assert.equal(representativeLanguage('Consultor, consultores e CONSULTORA'),'Representante, representantes e REPRESENTANTE');
 const config=createDefaultAgent().config;config.training='O consultor atende; falar com os consultores.';assert.doesNotMatch(agentSystem(config),/\bconsultor(?:es|a|as)?\b/i);
});
test('memória recupera somente resposta do cliente, sem copiar nome ou endereço gerado pela IA',()=>{
 const data=recoverCommercialDetails([{author:'ai',body:'Seu nome é Pessoa Inventada, endereço Rua Inventada 20. Qual é seu CPF?'},{author:'client',body:'prefiro informar depois'}],{});
 assert.equal(data.name,undefined);assert.equal(data.address,undefined);assert.equal(data.cpf,undefined);
});

test('extração não confunde tipo de evento com nome próprio',()=>{const messages=[{author:'ai',body:'Qual é o seu nome completo e CPF?'},{author:'client',body:'Apolinário Jesus Silva Filho CPF 529 982 247 25'},{author:'ai',body:'Qual é o tipo de evento?'},{author:'client',body:'Confraternização'}];const facts=verifiedUnderstanding(JSON.stringify({intent:'information',name:'Confraternização',eventType:'Confraternização'}),messages);assert.equal(facts.name,null);assert.equal(facts.eventType,'Confraternização');});
