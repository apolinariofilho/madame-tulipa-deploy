import {z} from 'zod';
export const mediaKinds=['image','audio','video','document'] as const;
export type MediaKind=typeof mediaKinds[number];
export const mediaProviders=[
 {id:'xai',name:'Grok · xAI',url:'https://api.x.ai/v1',kinds:['image','audio','document']},
 {id:'openai',name:'OpenAI',url:'https://api.openai.com/v1',kinds:['image','audio']},
 {id:'gemini',name:'Google Gemini',url:'https://generativelanguage.googleapis.com/v1beta',kinds:['image','audio','video']},
] as const;
export const mediaRouteSchema=z.object({enabled:z.boolean(),provider:z.enum(['xai','openai','gemini']),model:z.string().trim().max(200)}).strict();
export const mediaSettingsSchema=z.object({enabled:z.boolean(),image:mediaRouteSchema,audio:mediaRouteSchema,video:mediaRouteSchema,document:mediaRouteSchema}).strict().superRefine((value,ctx)=>{for(const kind of mediaKinds){const route=value[kind];if(!value.enabled||!route.enabled)continue;if(!route.model)ctx.addIssue({code:'custom',path:[kind,'model'],message:'Selecione um modelo.'});if(!(mediaProviders.find(p=>p.id===route.provider)!.kinds as readonly string[]).includes(kind))ctx.addIssue({code:'custom',path:[kind,'provider'],message:'Provedor incompatível com este tipo de mídia.'});}});
export type MediaSettings=z.infer<typeof mediaSettingsSchema>;
export function mediaModels(provider:string,kind:MediaKind,models:string[]){if(kind==='audio'&&provider==='xai')return ['grok-voice-transcribe-2.0'];return models.filter(model=>provider==='gemini'?/^gemini-/.test(model)&&!/(?:image|tts|embedding|banana)/i.test(model):provider==='openai'?kind==='audio'?/transcribe|whisper/.test(model):/^(?:gpt-|o\d|chatgpt)/.test(model)&&!/(?:audio|realtime|transcribe|tts|search)/.test(model):/^grok-/.test(model)&&!/(?:imagine|voice|code)/.test(model));}
export function defaultMediaSettings(config:any):MediaSettings{const vision=config.aiProviders?.xai?.model||'grok-4.7';return {enabled:true,image:{enabled:true,provider:'xai',model:vision},audio:{enabled:true,provider:'xai',model:'grok-voice-transcribe-2.0'},video:{enabled:false,provider:'gemini',model:''},document:{enabled:true,provider:'xai',model:vision}};}
