import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,readFile,writeFile,stat,unlink} from 'node:fs/promises';
import {dirname,resolve,join} from 'node:path';
import {pool,audit} from './db.js';
import {AppError,privileged,uuid} from './service.js';
import {createSnapshot,verifySnapshot,checksum} from './snapshot.js';
import {createZipArchive} from './zip-archive.js';
import type {Actor} from '../../packages/contracts/domain.js';
function directory(){if(process.env.BACKUP_DIRECTORY)return resolve(process.env.BACKUP_DIRECTORY);if(process.env.LOCAL_CONFIG_PATH)return join(dirname(process.env.LOCAL_CONFIG_PATH),'backups');throw new AppError(409,'Armazenamento de backup não configurado no servidor.');}
async function recoveryKey(){const dir=directory();await mkdir(dir,{recursive:true,mode:0o700});const path=join(dir,'recovery.key');try{const key=await readFile(path);if(key.length!==32)throw Error('Chave inválida.');return key;}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;const key=randomBytes(32);try{await writeFile(path,key,{flag:'wx',mode:0o600});return key;}catch(e){if((e as NodeJS.ErrnoException).code==='EEXIST')return readFile(path);throw e;}}}
export async function listBackups(actor:Actor){privileged(actor);const rows=(await pool.query('SELECT id,status,manifest,verified_at,created_at FROM ops.backup_runs ORDER BY created_at DESC LIMIT 50')).rows;
 return Promise.all(rows.map(async r=>{let available=false;try{available=r.status==='completed'&&!!r.verified_at&&!!(await stat(join(directory(),uuid.parse(r.id)+'.mtbackup'))).isFile();}catch{}return {id:r.id,status:r.status,createdAt:r.created_at,verifiedAt:r.verified_at,bytes:r.manifest?.bytes||null,checksum:r.manifest?.sha256||null,scope:r.manifest?.scope||'application-database',available};}));}
export async function deleteFailedBackup(actor:Actor,id:string){privileged(actor,true);uuid.parse(id);const db=await pool.connect();try{const result=await db.query("DELETE FROM ops.backup_runs WHERE id=$1 AND status='failed' AND verified_at IS NULL RETURNING id",[id]);if(!result.rowCount)throw new AppError(409,'Somente backups falhos e não verificados podem ser excluídos.');await unlink(join(directory(),id+'.mtbackup')).catch((error:{code?:string})=>{if(error.code!=='ENOENT')throw error;});await audit(db,actor.id,'backup.delete',id,{status:'failed',verified:false});return {deleted:true};}finally{db.release();}}
export async function makeBackup(actor:Actor){
 privileged(actor,true);const snapshotConnection=process.env.BACKUP_DATABASE_URL||process.env.RESTORE_DATABASE_URL||process.env.DATABASE_URL;if(!snapshotConnection)throw new AppError(409,'Credencial de leitura do backup não configurada no servidor.');
 const id=randomUUID(),path=join(directory(),id+'.mtbackup');const db=await pool.connect();let acquired=false;
 try{acquired=!!(await db.query('SELECT pg_try_advisory_lock(1957402) locked')).rows[0].locked;if(!acquired)throw new AppError(409,'Já existe um backup em execução.');
 const key=await recoveryKey();await db.query("INSERT INTO ops.backup_runs(id,status) VALUES($1,'running')",[id]);
 try{let result;try{result=await createSnapshot(path,key,snapshotConnection);}catch(first){if(snapshotConnection===process.env.DATABASE_URL)throw first;await unlink(path).catch(()=>{});console.warn(JSON.stringify({event:'backup.create-connection-fallback',from:'configured',to:'application'}));result=await createSnapshot(path,key,process.env.DATABASE_URL!);}await verifySnapshot(path,key);const sha256=await checksum(path),bytes=(await stat(path)).size;
  await db.query("UPDATE ops.backup_runs SET status='completed',verified_at=now(),manifest=$2 WHERE id=$1",[id,JSON.stringify({scope:'application-full',format:2,encryption:'AES-256-GCM',sha256,bytes,counts:result.counts})]);await audit(db,actor.id,'backup.create',id,{sha256,bytes});return {id,bytes,sha256};
 }catch(error){const detail=error as {name?:unknown;code?:unknown;message?:unknown};console.error(JSON.stringify({event:'backup.create-failed',name:typeof detail.name==='string'?detail.name:'Error',code:typeof detail.code==='string'?detail.code:'BACKUP_FAILED',message:typeof detail.message==='string'?detail.message.replace(/(?:postgres(?:ql)?:\/\/|password=)[^\s]+/gi,'[redacted]').slice(0,500):'unknown'}));await db.query("UPDATE ops.backup_runs SET status='failed',manifest=$2 WHERE id=$1",[id,JSON.stringify({error:'BACKUP_FAILED'})]);await unlink(path).catch(()=>{});throw new AppError(500,'Backup não concluído. Nenhuma cópia foi marcada como válida.');}
 }finally{if(acquired)await db.query('SELECT pg_advisory_unlock(1957402)').catch(()=>{});db.release();}
}
export async function backupDownload(actor:Actor,id:string){privileged(actor,true);uuid.parse(id);const {rows:[row]}=await pool.query("SELECT manifest FROM ops.backup_runs WHERE id=$1 AND status='completed' AND verified_at IS NOT NULL",[id]);if(!row)throw new AppError(404,'Backup não encontrado.');const path=join(directory(),id+'.mtbackup');let sha256;try{sha256=await checksum(path);}catch{throw new AppError(404,'Arquivo não disponível neste servidor.');}if(sha256!==row.manifest?.sha256)throw new AppError(409,'Integridade divergente. O download foi bloqueado.');await audit(pool,actor.id,'backup.download',id);return path;}
export async function backupBundleDownload(actor:Actor,id:string){
 const backup=await backupDownload(actor,id),folder=directory(),keyPath=join(folder,'recovery.key');let key:Buffer;
 try{key=await readFile(keyPath);}catch{throw new AppError(409,'A chave de recuperação não está disponível. Gere e baixe um novo backup.');}
 if(key.length!==32)throw new AppError(409,'A chave de recuperação está inválida. Gere e baixe um novo backup.');
 const archive=join(folder,'bundle-'+randomUUID()+'.zip');
 try{await createZipArchive(archive,[{name:`madame-tulipa-${uuid.parse(id)}.mtbackup`,path:backup},{name:'madame-tulipa-recovery.key',data:key}]);await audit(pool,actor.id,'backup.bundle-download',id);return archive;}
 catch{await unlink(archive).catch(()=>{});throw new AppError(500,'Não foi possível preparar o pacote de backup.');}
}
export async function keyDownload(actor:Actor){privileged(actor,true);const key=await recoveryKey();await audit(pool,actor.id,'backup.key-download','recovery-key');return key;}
