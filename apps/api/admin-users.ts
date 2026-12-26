import {z} from 'zod';
import {hash,argon2id} from 'argon2';
import {tx,audit} from './db.js';
import {AppError,privileged,uuid} from './service.js';
import type {Actor} from '../../packages/contracts/domain.js';
const schema=z.object({name:z.string().trim().min(2).max(120),email:z.email().max(200),password:z.string().min(14,'A senha deve ter pelo menos 14 caracteres.').max(128),active:z.boolean(),role:z.enum(['admin','manager','agent']),regions:z.array(z.string().trim().min(2).max(100)).max(50)}).partial().strict().refine(value=>Object.keys(value).length>0,'Informe a alteração.');
export async function updateUser(actor:Actor,id:string,raw:unknown){
 privileged(actor,true);uuid.parse(id);const input=schema.parse(raw);
 const passwordHash=input.password===undefined?null:await hash(input.password,{type:argon2id,memoryCost:19456,timeCost:2,parallelism:1});
 return tx(async db=>{
  await db.query("SELECT pg_advisory_xact_lock(1957401)");
  const {rows:[old]}=await db.query('SELECT * FROM identity.users WHERE id=$1 AND deleted_at IS NULL FOR UPDATE',[id]);
  if(!old)throw new AppError(404,'Usuário não encontrado.');
  const b={...old,...input};
  if(id===actor.id&&(!b.active||b.role!=='admin'))throw new AppError(409,'Você não pode remover seu próprio acesso administrativo.');
  if(!b.active&&(await db.query("SELECT 1 FROM attendance.conversations WHERE assigned_user_id=$1 AND state='human'",[id])).rowCount)throw new AppError(409,'Transfira os atendimentos antes de bloquear.');
  await db.query('UPDATE identity.users SET name=$2,email=$3,active=$4,role=$5,regions=$6 WHERE id=$1',[id,b.name||old.name,(b.email||old.email).toLowerCase(),b.active,b.role,b.regions]);
  if(passwordHash)await db.query('UPDATE identity.users SET password_hash=$2 WHERE id=$1',[id,passwordHash]);
  // Password, permission and email changes invalidate all sessions atomically.
  if(passwordHash||old.email.toLowerCase()!==(b.email||old.email).toLowerCase()||old.role!==b.role||old.active!==b.active||JSON.stringify(old.regions)!==JSON.stringify(b.regions))await db.query('DELETE FROM identity.sessions WHERE user_id=$1',[id]);
  await audit(db,actor.id,'user.update',id,{name:b.name||old.name,email:b.email||old.email,role:b.role,active:b.active,regions:b.regions,passwordChanged:!!passwordHash});return {ok:true};
 });
}
export async function deleteUser(actor:Actor,id:string){
 privileged(actor,true);uuid.parse(id);if(id===actor.id)throw new AppError(409,'Você não pode excluir a própria conta.');
 return tx(async db=>{
  await db.query("SELECT pg_advisory_xact_lock(1957401)");
  const {rows:[old]}=await db.query('SELECT id,name,email FROM identity.users WHERE id=$1 AND deleted_at IS NULL FOR UPDATE',[id]);
  if(!old)throw new AppError(404,'Usuário não encontrado.');
  if((await db.query("SELECT 1 FROM attendance.conversations WHERE assigned_user_id=$1 AND state='human'",[id])).rowCount)throw new AppError(409,'Transfira os atendimentos antes de excluir.');
  await db.query("UPDATE identity.users SET active=false,deleted_at=now(),password_hash='revoked',email=$2 WHERE id=$1",[id,'deleted+'+id+'@invalid.local']);
  await db.query('DELETE FROM identity.sessions WHERE user_id=$1',[id]);
  await db.query('UPDATE crm.contacts SET owner_id=NULL WHERE owner_id=$1',[id]);
  await audit(db,actor.id,'user.delete',id,{name:old.name,email:old.email,historyPreserved:true});return {ok:true};
 });
}
