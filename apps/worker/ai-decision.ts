import {z} from 'zod';
const decision=z.object({intent:z.enum(['greeting','quote','answer','human']),productId:z.string().uuid().nullish().transform(v=>v??undefined)});
export function parseIntent(content:string|undefined){const text=(content||'').trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'');return decision.parse(JSON.parse(text));}
