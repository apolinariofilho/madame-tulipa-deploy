import {mediaSettingsSchema} from '../../packages/contracts/media-settings.js';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {dirname} from 'node:path';
import {z} from 'zod';
import {encryptSecret,decryptSecret} from './secret-storage.js';
const secret=z.string().max(10000),endpoint=z.string().max(2000);
export const portableSettingsSchema=z.object({version:z.literal(1),evolution:z.object({url:endpoint,key:secret,instance:z.string().max(150).optional(),disabledInstances:z.array(z.string().max(150)).optional(),legacyServerUrl:endpoint.optional(),disabled:z.boolean()}).strict().optional(),aiProviders:z.record(z.string().max(40),z.object({url:endpoint,key:secret,model:z.string().max(200),models:z.array(z.string().max(200)).max(100)}).strict()),activeAI:z.string().max(40).nullable(),mediaAI:mediaSettingsSchema.optional(),mediaProviders:z.partialRecord(z.enum(['xai','openai','gemini']),z.object({key:secret,models:z.array(z.string().max(200)).max(500)}).strict()).optional(),webhookSecret:secret.optional(),legacyAI:z.object({url:endpoint,key:secret,model:z.string().max(200)}).strict().optional()}).strict();
export async function exportPortableSettings(){
 const path=process.env.LOCAL_CONFIG_PATH,c=path?JSON.parse(await readFile(path,'utf8')):{};const providers:Record<string,any>={};
 for(const [id,value] of Object.entries(c.aiProviders||{})){const p=value as any;let models=Array.isArray(p.models)?p.models:undefined;if(!models&&typeof p.models==='string'&&p.models.trim()){try{const parsed=JSON.parse(p.models);models=Array.isArray(parsed)?parsed:[p.models];}catch{models=[p.models];}}providers[id]={url:p.url,model:p.model||'',models:models||[p.model].filter(Boolean),key:p.keyEncrypted?await decryptSecret(path!,p.keyEncrypted):p.key||''};}
 const e=c.evolution;const settings:any={version:1,aiProviders:providers,activeAI:c.activeAI||null};
 if(c.mediaAI)settings.mediaAI=c.mediaAI;
 if(c.mediaProviders){settings.mediaProviders={};for(const [id,value]of Object.entries(c.mediaProviders)){const p=value as any;settings.mediaProviders[id]={models:p.models||[],key:p.keyEncrypted?await decryptSecret(path!,p.keyEncrypted):''};}} 
 if(e||process.env.EVOLUTION_URL)settings.evolution={disabledInstances:e?.disabledInstances||[],url:e?.url||process.env.EVOLUTION_URL||'',key:e?.keyEncrypted?await decryptSecret(path!,e.keyEncrypted):e?.key||process.env.EVOLUTION_API_KEY||'',...(e?.instance||process.env.EVOLUTION_INSTANCE?{instance:e?.instance||process.env.EVOLUTION_INSTANCE}:{}),...(e?.legacyServerUrl?{legacyServerUrl:e.legacyServerUrl}:{}),disabled:e?.disabled===true||process.env.EVOLUTION_DISABLED==='true'};
 if(c.webhookSecret||process.env.WEBHOOK_SECRET)settings.webhookSecret=c.webhookSecret||process.env.WEBHOOK_SECRET;
 const legacy=c.legacyAI;if(legacy||process.env.AI_URL)settings.legacyAI={url:legacy?.url||process.env.AI_URL||'',key:legacy?.keyEncrypted?await decryptSecret(path!,legacy.keyEncrypted):legacy?.key||process.env.AI_API_KEY||'',model:legacy?.model||process.env.AI_MODEL||''};
 return portableSettingsSchema.parse(settings);
}
export async function restorePortableSettings(raw:unknown,path:string){
 const settings=portableSettingsSchema.parse(raw);await mkdir(dirname(path),{recursive:true,mode:0o700});
 const stored:any={enableExternalSends:false,recoveryPaused:true,restoredAt:new Date().toISOString(),aiProviders:{},activeAI:settings.activeAI};
 if(settings.evolution){const {key,...e}=settings.evolution;stored.evolution={...e,keyEncrypted:await encryptSecret(path,key)};}
 for(const [id,{key,...p}] of Object.entries(settings.aiProviders))stored.aiProviders[id]={...p,keyEncrypted:await encryptSecret(path,key)};
 if(settings.mediaAI)stored.mediaAI=settings.mediaAI;
 if(settings.mediaProviders){stored.mediaProviders={};for(const [id,{key,...value}]of Object.entries(settings.mediaProviders))stored.mediaProviders[id]={...value,keyEncrypted:await encryptSecret(path,key)};}
 if(settings.webhookSecret)stored.webhookSecret=settings.webhookSecret;
 if(settings.legacyAI){const {key,...legacy}=settings.legacyAI;stored.legacyAI={...legacy,keyEncrypted:await encryptSecret(path,key)};}
 await writeFile(path,JSON.stringify(stored),{flag:'wx',mode:0o600});
}
