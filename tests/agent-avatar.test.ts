import {test} from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {normalizeAgentAvatar} from '../apps/api/agent-avatar.js';
import {agentInput,agentSystem} from '../apps/api/agents.js';
import {createDefaultAgent} from '../packages/contracts/default-agent.js';
import {AGENT_AVATAR_MAX_BYTES} from '../packages/contracts/agent-avatar.js';

test('foto do agente é recortada, normalizada e salva sem metadados',async()=>{
 const photo=await sharp({create:{width:480,height:320,channels:3,background:'#74513c'}}).jpeg().withMetadata({orientation:6}).toBuffer();
 const result=await normalizeAgentAvatar('data:image/jpeg;base64,'+photo.toString('base64'));
 assert.match(result,/^data:image\/webp;base64,/);
 const metadata=await sharp(Buffer.from(result.split(',')[1],'base64')).metadata();
 assert.equal(metadata.width,256);assert.equal(metadata.height,256);assert.equal(metadata.format,'webp');
 assert.equal(metadata.exif,undefined);assert.equal(metadata.orientation,undefined);
 assert.equal(await normalizeAgentAvatar(''),'');
});

test('foto rejeita links remotos, SVG disfarçado, dados inválidos e excesso de tamanho',async()=>{
 for(const value of [
  'https://example.com/photo.png',
  'data:image/svg+xml;base64,'+Buffer.from('<svg/>').toString('base64'),
  'data:image/png;base64,'+Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>').toString('base64'),
  'data:image/png;base64,'+Buffer.from('não é uma imagem').toString('base64'),
  'data:image/png;base64,'+Buffer.alloc(AGENT_AVATAR_MAX_BYTES+1).toString('base64')
 ])await assert.rejects(normalizeAgentAvatar(value));
});

test('agentes antigos continuam editáveis sem foto e o nome cadastrado orienta a identidade',()=>{
 const agent=createDefaultAgent();const {avatar,...legacy}=agent.config;
 assert.equal(agentInput.parse({...agent,config:legacy}).config.avatar,'');
 assert.throws(()=>agentInput.parse({...agent,config:{...agent.config,avatar:'javascript:alert(1)'}}));
 assert.ok(agentSystem(agent.config,'Tulipa').includes('Seu nome de atendimento é "Tulipa"'));
 assert.ok(agentSystem(agent.config,'Tulipa').includes('Não invente preços'));
});
