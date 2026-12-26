import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {revokeOtherSessions} from '../apps/api/security-sessions.js';
import {requestPermission} from '../apps/api/permissions.js';
test('encerrar outras sessões preserva a atual e sessões de outra pessoa',async()=>{
 const db=new PGlite();try{
  await db.exec(await readFile(new URL('../infra/001_initial.sql',import.meta.url),'utf8'));
  const first=randomUUID(),second=randomUUID();
  await db.query("INSERT INTO identity.users(id,name,email,password_hash,role) VALUES($1,'Ana','ana@session.test','hash','admin'),($2,'Bia','bia@session.test','hash','admin')",[first,second]);
  for(const [hash,user]of [['current',first],['other',first],['different-user',second]])await db.query("INSERT INTO identity.sessions(hash,user_id,csrf,expires_at) VALUES($1,$2,'csrf',now()+interval '1 hour')",[hash,user]);
  assert.equal(await revokeOtherSessions(db as any,first,'current'),1);
  const sessions=(await db.query<{hash:string}>('SELECT hash FROM identity.sessions ORDER BY hash')).rows.map(r=>r.hash);
  assert.deepEqual(sessions,['current','different-user']);
  assert.equal(await revokeOtherSessions(db as any,first,'current'),0);
  const events=(await db.query<any>("SELECT details FROM ops.audit_events WHERE action='security.sessions-revoked'")).rows;
  assert.equal(events.length,2);assert.ok(!JSON.stringify(events).includes('csrf'));
  assert.deepEqual(requestPermission('/security/revoke-sessions','POST'),{modules:['security'],edit:false});
 }finally{await db.close();}
});
