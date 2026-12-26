import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import sharp from 'sharp';
import {encryptSecret} from '../apps/api/secret-storage.js';
import {interpretReceivedFile} from '../apps/api/media-understanding-provider.js';
import {defaultMediaSettings} from '../packages/contracts/media-settings.js';

test('imagem e áudio usam a API de mídia e devolvem conteúdo para o atendimento, sem usar a chave do chat',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'tulipa-media-routing-')),path=join(dir,'config.json');
 const previous=process.env.LOCAL_CONFIG_PATH,fetchBefore=globalThis.fetch;process.env.LOCAL_CONFIG_PATH=path;
 try{
  const settings=defaultMediaSettings({});
  await writeFile(path,JSON.stringify({activeAI:'deepseek',mediaAI:settings,mediaProviders:{xai:{keyEncrypted:await encryptSecret(path,'fixture-media-only')}}}));
  const calls:string[]=[];
  globalThis.fetch=async(input,options)=>{
   const url=String(input);calls.push(url);assert.equal((options?.headers as any).Authorization,'Bearer fixture-media-only');assert.ok(options?.signal);
   if(url.endsWith('/stt')){const form=options!.body as FormData;assert.equal(form.get('model'),settings.audio.model);assert.ok(form.get('file'));return Response.json({text:'Quero 30 litros em Luziânia.'});}
   const payload=JSON.parse(String(options?.body));assert.equal(payload.model,settings.image.model);assert.match(payload.messages[1].content[1].image_url.url,/^data:image\/jpeg;base64,/);
   return Response.json({choices:[{message:{content:'Evento: aniversário. Data: 22/12 às 15h.'}}]});
  };
  let activeChecks=0;const options={assertActive:async()=>{activeChecks++;}};
  const image=await sharp({create:{width:8,height:8,channels:3,background:'#fff'}}).png().toBuffer();
  assert.match((await interpretReceivedFile({name:'foto.png',kind:'image',mime:'image/png',data:image},options)).text,/aniversário/);
  assert.match((await interpretReceivedFile({name:'voz.ogg',kind:'audio',mime:'audio/ogg',data:Buffer.from('transport-fixture')},options)).text,/30 litros/);
  assert.deepEqual(calls,['https://api.x.ai/v1/chat/completions','https://api.x.ai/v1/stt']);assert.ok(activeChecks>=4);
 }finally{globalThis.fetch=fetchBefore;if(previous===undefined)delete process.env.LOCAL_CONFIG_PATH;else process.env.LOCAL_CONFIG_PATH=previous;await rm(dir,{recursive:true,force:true});}
});

test('atendimento desativado cancela antes de enviar o arquivo ao provedor',async()=>{
 let calls=0;const fetchBefore=globalThis.fetch;globalThis.fetch=async()=>{calls++;throw Error('Não deve chamar');};
 try{await assert.rejects(()=>interpretReceivedFile({name:'voz.ogg',kind:'audio',mime:'audio/ogg',data:Buffer.from('fixture')},{assertActive:async()=>{throw Error('AI_MEDIA_CANCELLED');}}),/AI_MEDIA_CANCELLED/);assert.equal(calls,0);}finally{globalThis.fetch=fetchBefore;}
});
