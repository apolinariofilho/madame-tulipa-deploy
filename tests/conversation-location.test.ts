import {test} from 'node:test';import assert from 'node:assert/strict';import {locationFromConversation} from '../apps/api/conversation-location.js';
import {captureLocation} from '../apps/api/conversation-location.js';
import {PGlite} from '@electric-sql/pglite';
test('a declaração de cidade mais recente corrige a anterior',()=>{
 for(const body of ['brincadeira sou de Luziania','tô brincando, sou de Luziânia','Na verdade, moro em Luziânia','Corrigindo: sou de Luziânia']){
  const found=locationFromConversation([{id:'old',author:'client',body:'sou de Ceilândia'},{id:'new',author:'client',body}]);
  assert.equal(found?.messageId,'new');assert.match(found!.value,/Luzi[aâ]nia/);
 }
});
test('atualiza cidade preenchida, audita e não reaplica cidade antiga em respostas sem localização',async()=>{
 const db=new PGlite();try{
  await db.exec(`CREATE SCHEMA crm;CREATE SCHEMA messaging;CREATE SCHEMA ops;CREATE TABLE crm.contacts(id text PRIMARY KEY,location text);CREATE TABLE messaging.messages(id text,cycle_id text,author text,body text,created_at timestamptz);CREATE TABLE ops.audit_events(id text,actor_id text,action text,record_id text,details jsonb);INSERT INTO crm.contacts VALUES('contact','Ceilândia');INSERT INTO messaging.messages VALUES('old','cycle','client','sou de Ceilândia','2026-12-15T11:32:00-03:00'),('new','cycle','client','brincadeira sou de Luziania','2026-12-15T11:35:00-03:00');`);
  assert.equal(await captureLocation(db as any,'contact','cycle'),'Luziania');
  assert.equal((await db.query<any>('SELECT location FROM crm.contacts')).rows[0].location,'Luziania');
  assert.equal(await captureLocation(db as any,'contact','cycle'),null);
  assert.equal((await db.query<any>('SELECT count(*)::int n FROM ops.audit_events')).rows[0].n,1);
  await db.exec(`UPDATE crm.contacts SET location='Localização revisada pela equipe';INSERT INTO messaging.messages VALUES('reply','cycle','client','15 litros','2026-12-15T11:37:00-03:00');`);
  assert.equal(await captureLocation(db as any,'contact','cycle'),null);
  assert.equal((await db.query<any>('SELECT location FROM crm.contacts')).rows[0].location,'Localização revisada pela equipe');
 }finally{await db.close();}
});
test('salva resposta de cidade mesmo sem catálogo regional',()=>{assert.equal(locationFromConversation([{author:'ai',body:'Qual produto você procura e em qual cidade está?'},{id:'city',author:'client',body:'luziania'},{author:'client',body:'20 litros'},{author:'ai',body:'Seu nome?'},{author:'client',body:'Apolinario de Jesus Silva Filho'}])?.value,'luziania');assert.equal(locationFromConversation([{author:'client',body:'Moro em Luziânia e quero um barril'}])?.value,'Luziânia');assert.equal(locationFromConversation([{author:'ai',body:'Qual seu nome?'},{author:'client',body:'Maria Silva'}]),null);assert.equal(locationFromConversation([{author:'ai',body:'Em qual cidade está?'},{author:'client',body:'20 litros'}]),null);assert.equal(locationFromConversation([{author:'ai',body:'Em qual cidade está?'},{author:'client',body:'oi'}]),null);});
