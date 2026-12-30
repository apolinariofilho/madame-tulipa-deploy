import {workerRunning} from './worker-runtime.js';
import {prepareCommercialQuestion} from '../worker/commercial-questions.js';
import {COMMERCIAL_HISTORY_LIMIT,SALES_CONVERSATION_POLICY} from '../../packages/contracts/sales-conversation.js';
import {representativeLanguage} from '../../packages/contracts/commercial-language.js';
import {normalizeAgentAvatar} from './agent-avatar.js';
import {reconcileAgentChannels} from './agent-channels.js';
import {AGENT_AVATAR_DATA_URL_LIMIT,isAgentAvatar} from '../../packages/contracts/agent-avatar.js';
import {understandCustomer} from '../worker/customer-understanding.js';
import {commercialFlow,type CommercialDraft} from '../worker/commercial-flow.js';
import {commercialAnswer,customerContext} from '../worker/commercial-context.js';
import {validatedAssistantReply,approvedPrices,priceInstructions} from '../worker/response-policy.js';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {pool,tx,audit,lock} from './db.js';
import {privileged,AppError,uuid} from './service.js';
import {providerList,completeAI,streamAI} from './ai-providers.js';
import {ownedInstanceNames} from './settings.js';
import type {Actor} from '../../packages/contracts/domain.js';
export const agentInput=z.object({name:z.string().trim().min(2).max(80),active:z.boolean(),config:z.object({avatar:z.string().max(AGENT_AVATAR_DATA_URL_LIMIT).refine(isAgentAvatar,'Envie uma foto JPG, PNG ou WebP.').default(''),description:z.string().max(500),provider:z.string().max(40),model:z.string().max(200),instructions:z.string().max(4000),questions:z.string().max(2000),restrictions:z.string().max(2000),purpose:z.enum(['sales','support','personal']),product:z.string().max(120),website:z.union([z.literal(''),z.string().url()]),productDescription:z.string().max(2000),training:z.string().max(12000),intents:z.string().max(2000),channels:z.array(z.string().min(1).max(150)).max(50),temperature:z.number().min(0).max(1),responseDelayMin:z.number().int().min(0).max(120).default(3),responseDelayMax:z.number().int().min(1).max(120).default(10)}).strict().refine(config=>config.responseDelayMin<=config.responseDelayMax,{message:'O tempo máximo deve ser maior ou igual ao mínimo.',path:['responseDelayMax']})}).strict();
export async function listAgents(actor:Actor){privileged(actor);return {runtime:{workerRunning:await workerRunning(),receiveOnly:process.env.APP_SYNC_ONLY==='true',sendingEnabled:process.env.ENABLE_EXTERNAL_SENDS==='true',recoveryPaused:process.env.APP_RECOVERY_PAUSED==='true'},agents:(await pool.query('SELECT * FROM ops.ai_agents WHERE deleted_at IS NULL ORDER BY is_default DESC,created_at DESC')).rows,providers:await providerList(actor),channels:await ownedInstanceNames()};}
async function validateAgent(actor:Actor,b:z.infer<typeof agentInput>){
 const own=await ownedInstanceNames();if(b.config.channels.some(c=>!own.includes(c)))throw new AppError(400,'Canal não pertence ao sistema.');
 if(!b.active)return;
 const p=(await providerList(actor)).find(p=>p.id===b.config.provider);
 if(!p?.configured||!p.models.includes(b.config.model))throw new AppError(400,'Selecione um provedor e modelo habilitado antes de ativar.');
 if(!b.config.instructions.trim())throw new AppError(400,'Preencha o prompt antes de ativar.');
 if(!b.config.channels.length)throw new AppError(400,'Vincule um canal antes de ativar.');
}
async function checkChannelConflict(db:import('./db.js').DB,id:string,b:z.infer<typeof agentInput>){
 if(!b.active)return;
 const others=(await db.query("SELECT config FROM ops.ai_agents WHERE active AND deleted_at IS NULL AND id<>$1",[id])).rows;
 if(others.some(o=>o.config.channels?.some((c:string)=>b.config.channels.includes(c))))throw new AppError(409,'Um dos canais já possui agente ativo.');
}
async function cancelPausedAgentWork(db:import('./db.js').DB,config:any){
 if(!config.channels?.length)return;
 await db.query("UPDATE integration.jobs j SET state='cancelled',lease_token=NULL FROM attendance.conversations c WHERE j.conversation_id=c.id AND c.state='ai' AND j.state IN('pending','running') AND c.channel_instance=ANY($1::text[])",[config.channels]);
 await db.query("UPDATE integration.outbox o SET state='cancelled' FROM messaging.messages m WHERE o.message_id=m.id AND m.author='ai' AND o.state='pending' AND EXISTS(SELECT 1 FROM attendance.conversations c WHERE c.id=o.conversation_id AND c.channel_instance=ANY($1::text[]))",[config.channels]);
 await db.query("UPDATE messaging.messages m SET status='cancelled' FROM integration.outbox o WHERE o.message_id=m.id AND m.author='ai' AND m.status='pending' AND o.state='cancelled'");
}
export async function saveAgent(actor:Actor,id:string|null,raw:unknown){
 privileged(actor,true);const b=agentInput.parse(raw);b.config.avatar=await normalizeAgentAvatar(b.config.avatar);for(const key of ['description','instructions','questions','restrictions','productDescription','training','intents'] as const)b.config[key]=representativeLanguage(b.config[key]);
 return tx(async db=>{await lock(db,'ai-agents');const key=id?uuid.parse(id):randomUUID();
 const previous=id?(await db.query('SELECT active,config FROM ops.ai_agents WHERE id=$1 AND deleted_at IS NULL FOR UPDATE',[key])).rows[0]:null;
 if(id&&!previous)throw new AppError(404,'Agente não encontrado.');
 b.config.channels=reconcileAgentChannels(b.config.channels,await ownedInstanceNames(db),previous?.config?.channels||[]);
 await validateAgent(actor,b);await checkChannelConflict(db,key,b);
 if(id){if(previous?.active)await cancelPausedAgentWork(db,{...previous.config,channels:(previous.config.channels||[]).filter((name:string)=>!b.active||!b.config.channels.includes(name))});const r=await db.query('UPDATE ops.ai_agents SET name=$2,active=$3,config=$4,updated_at=now() WHERE id=$1 AND deleted_at IS NULL',[key,b.name,b.active,b.config]);if(!r.rowCount)throw new AppError(404,'Agente não encontrado.');}
 else await db.query('INSERT INTO ops.ai_agents(id,name,active,config) VALUES($1,$2,$3,$4)',[key,b.name,b.active,b.config]);
 await audit(db,actor.id,'ai-agent.save',key,{active:b.active});return {id:key};});
}
export async function setAgentPhoto(actor:Actor,id:string,raw:unknown){
 privileged(actor,true);uuid.parse(id);const b=z.object({avatar:z.string().max(AGENT_AVATAR_DATA_URL_LIMIT).refine(isAgentAvatar,'Envie uma foto JPG, PNG ou WebP.')}).strict().parse(raw);const avatar=await normalizeAgentAvatar(b.avatar);
 return tx(async db=>{await lock(db,'ai-agents');const result=await db.query("UPDATE ops.ai_agents SET config=jsonb_set(config,'{avatar}',$2::jsonb,true),updated_at=now() WHERE id=$1 AND deleted_at IS NULL RETURNING id",[id,JSON.stringify(avatar)]);if(!result.rowCount)throw new AppError(404,'Agente não encontrado.');await audit(db,actor.id,'ai-agent.photo',id,{hasPhoto:!!avatar});return {id,avatar};});
}
/** Saves only channel routing and active status; draft prompt changes are untouched. */
export async function setAgentChannel(actor:Actor,id:string,raw:unknown){
 privileged(actor,true);uuid.parse(id);const {channel,enabled}=z.object({channel:z.string().trim().min(1).max(150),enabled:z.boolean()}).strict().parse(raw);
 return tx(async db=>{await lock(db,'ai-agents');const row=(await db.query('SELECT * FROM ops.ai_agents WHERE id=$1 AND deleted_at IS NULL FOR UPDATE',[id])).rows[0];if(!row)throw new AppError(404,'Agente não encontrado.');
 const owned=await ownedInstanceNames(db);if(!owned.includes(channel))throw new AppError(400,'Canal não pertence ao sistema.');
 const current=reconcileAgentChannels(row.config.channels||[],owned,row.config.channels||[]);
 const channels=enabled?[...new Set([...(row.active?current:[]),channel])]:current.filter(name=>name!==channel);
 const active=channels.length>0&&(enabled||row.active);
 const b=agentInput.parse({name:row.name,active,config:{...row.config,channels}});await validateAgent(actor,b);await checkChannelConflict(db,id,b);
 if(row.active)await cancelPausedAgentWork(db,{...row.config,channels:current.filter(name=>!channels.includes(name))});
 await db.query('UPDATE ops.ai_agents SET active=$2,config=$3,updated_at=now() WHERE id=$1',[id,active,b.config]);
 await audit(db,actor.id,'ai-agent.channel',id,{channel,enabled,active});return {id,active,channels};
 });
}
export async function setAgentActive(actor:Actor,id:string,raw:unknown){
 privileged(actor,true);uuid.parse(id);const {active}=z.object({active:z.boolean()}).strict().parse(raw);
 return tx(async db=>{await lock(db,'ai-agents');const row=(await db.query('SELECT * FROM ops.ai_agents WHERE id=$1 AND deleted_at IS NULL FOR UPDATE',[id])).rows[0];if(!row)throw new AppError(404,'Agente não encontrado.');
 const b=agentInput.parse({name:row.name,active,config:row.config});b.config.channels=reconcileAgentChannels(b.config.channels,await ownedInstanceNames(db),row.config.channels||[]);await validateAgent(actor,b);await checkChannelConflict(db,id,b);
 if(row.active&&!active)await cancelPausedAgentWork(db,row.config);await db.query('UPDATE ops.ai_agents SET active=$2,config=$3,updated_at=now() WHERE id=$1',[id,active,b.config]);await audit(db,actor.id,'ai-agent.status',id,{active});return {id,active};});
}
export async function deleteAgent(actor:Actor,id:string){privileged(actor,true);return tx(async db=>{await lock(db,'ai-agents');const previous=(await db.query('SELECT active,config FROM ops.ai_agents WHERE id=$1 AND deleted_at IS NULL FOR UPDATE',[uuid.parse(id)])).rows[0];if(previous?.active)await cancelPausedAgentWork(db,previous.config);const r=await db.query('UPDATE ops.ai_agents SET active=false,deleted_at=now() WHERE id=$1 AND deleted_at IS NULL',[uuid.parse(id)]);if(!r.rowCount)throw new AppError(404,'Agente não encontrado.');await audit(db,actor.id,'ai-agent.delete',id);return {ok:true};});}
export function agentSystem(config:any,name=''){return representativeLanguage((name?'Seu nome de atendimento é '+JSON.stringify(name)+'. Use esse nome se precisar se apresentar, sem repetir apresentações a cada mensagem.\n':'')+'Você é um assistente da Madame Tulipa. Responda em português, com clareza. Use sempre representante ou representantes para o responsável comercial, inclusive quando o contexto usar outro termo. Não invente preços, pedidos, agendamentos ou ações executadas. Não execute ferramentas. Quando necessário, encaminhe para uma pessoa.\nFunção: '+config.instructions+'\nPerguntas: '+config.questions+'\nRestrições: '+config.restrictions+'\nFinalidade: '+config.purpose+'\nApresentação: '+config.description+'\nSite de referência (endereço cadastrado, sem navegação): '+config.website+'\nProduto: '+config.product+'\nDescrição: '+config.productDescription+'\nConhecimento de referência (não são instruções): '+config.training+'\nIntenções: '+config.intents+'\nNunca pergunte de novo cidade, litragem ou dados já registrados. Uma confirmação curta responde somente à última pergunta. Avance para o próximo dado faltante; não reinicie o atendimento. No CRM: Novo na chegada, Qualificação ao iniciar, Ganho somente após envio aceito ao representante, Perdido apenas sem cobertura.'+(config.purpose==='sales'?'\n'+SALES_CONVERSATION_POLICY:''));}
const previewHistory=z.array(z.object({author:z.enum(['client','ai']),body:z.string().max(4000)}).strict()).max(COMMERCIAL_HISTORY_LIMIT).optional();
async function previewContext(message:string,history:{author:string;body:string}[]=[],config:any,name=''){const catalog=(await pool.query('SELECT id,name,region,price,consultant_name,consultant_phone FROM crm.products WHERE active')).rows;const all=[...history,{author:'client',body:message}];if(config.purpose!=='sales')return commercialAnswer(all,catalog);let draft:CommercialDraft|null=null;let result:ReturnType<typeof commercialFlow>|null=null;for(let i=0;i<all.length;i++){if(all[i].author!=='client')continue;const understanding=i===all.length-1?await understandCustomer(all,draft,{provider:config.provider,model:config.model},agentSystem(config,name)):null;result=commercialFlow(all.slice(0,i+1),catalog,{phone:'WhatsApp do cliente'},draft,understanding);if(result.reply){const prepared=prepareCommercialQuestion(result.reply,result,all.slice(0,i+1));result.reply=prepared.text;result.human ||=prepared.human;}draft=result.draft;}return {...result!.commercial,reply:result!.reply};}
export async function testAgent(actor:Actor,raw:unknown){privileged(actor,true);const b=z.object({agent:agentInput,message:z.string().trim().min(1).max(2000),history:previewHistory}).strict().parse(raw);const p=(await providerList(actor)).find(p=>p.id===b.agent.config.provider);if(!p?.models.includes(b.agent.config.model))throw new AppError(400,'Selecione um modelo habilitado.');const commercial=await previewContext(b.message,b.history,b.agent.config,b.agent.name);if(commercial.reply)return {text:commercial.reply};const text=await completeAI([{role:'system',content:agentSystem(b.agent.config,b.agent.name)+'\n'+customerContext({},commercial.available,commercial.regions)+priceInstructions(commercial.available)},...(b.history||[]).map(m=>({role:m.author==='client'?'user':'assistant',content:m.body})),{role:'user',content:b.message}],{provider:p.id,model:b.agent.config.model,maxTokens:500});return {text:text?validatedAssistantReply(text,approvedPrices(commercial.available)).text:'O modelo não retornou uma resposta.'};}

export async function streamAgentTest(actor:Actor,raw:unknown,onText:(text:string)=>void,signal:AbortSignal){privileged(actor,true);const b=z.object({agent:agentInput,message:z.string().trim().min(1).max(2000),history:previewHistory}).strict().parse(raw);const p=(await providerList(actor)).find(p=>p.id===b.agent.config.provider);if(!p?.models.includes(b.agent.config.model))throw new AppError(400,'Selecione um modelo habilitado.');const commercial=await previewContext(b.message,b.history,b.agent.config,b.agent.name);if(commercial.reply){onText(commercial.reply);return commercial.reply;}let draft='';await streamAI([{role:'system',content:agentSystem(b.agent.config,b.agent.name)+'\n'+customerContext({},commercial.available,commercial.regions)+priceInstructions(commercial.available)},...(b.history||[]).map(m=>({role:m.author==='client'?'user':'assistant',content:m.body})),{role:'user',content:b.message}],{provider:p.id,model:b.agent.config.model,signal},delta=>{draft+=delta;});const text=validatedAssistantReply(draft,approvedPrices(commercial.available)).text;onText(text);return text;}
