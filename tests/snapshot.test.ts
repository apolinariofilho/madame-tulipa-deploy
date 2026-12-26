import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes,createCipheriv} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {verifySnapshot,TABLES} from '../apps/api/snapshot.js';
test('cópias rejeitam chave incorreta, adulteração e arquivo incompleto',async()=>{
 const folder=await mkdtemp(join(tmpdir(),'tulipa-snapshot-'));const path=join(folder,'copy.mtbackup'),key=randomBytes(32),iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
 const counts=Object.fromEntries(TABLES.map(t=>[t,0]));const plain=JSON.stringify({kind:'manifest',format:1})+'\n'+JSON.stringify({kind:'complete',counts})+'\n';
 const encrypted=Buffer.concat([cipher.update(gzipSync(plain)),cipher.final()]);await writeFile(path,Buffer.concat([Buffer.from('MTDBv1\n'),iv,encrypted,cipher.getAuthTag()]));
 assert.deepEqual(await verifySnapshot(path,key),counts);
 await assert.rejects(verifySnapshot(path,randomBytes(32)));
 const tampered=await readFile(path);tampered[30]^=1;await writeFile(join(folder,'bad.mtbackup'),tampered);await assert.rejects(verifySnapshot(join(folder,'bad.mtbackup'),key));
 await writeFile(join(folder,'short.mtbackup'),tampered.subarray(0,10));await assert.rejects(verifySnapshot(join(folder,'short.mtbackup'),key));
});
