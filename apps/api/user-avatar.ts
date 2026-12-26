import {z} from 'zod';
import {pool,tx,audit} from './db.js';
import {AppError} from './service.js';
import {normalizeAgentAvatar} from './agent-avatar.js';
import {isUserAvatar} from '../../packages/contracts/user-avatar.js';
import {AGENT_AVATAR_DATA_URL_LIMIT} from '../../packages/contracts/agent-avatar.js';
import type {Actor} from '../../packages/contracts/domain.js';
export async function saveUserAvatar(actor:Actor,raw:unknown){
 const b=z.object({avatar:z.string().max(AGENT_AVATAR_DATA_URL_LIMIT).refine(isUserAvatar,'Escolha uma imagem JPG, PNG, WebP ou um ícone da lista.')}).strict().parse(raw);
 const avatar=b.avatar.startsWith('preset:')?b.avatar:await normalizeAgentAvatar(b.avatar);
 return tx(async db=>{const r=await db.query('UPDATE identity.users SET avatar=$2 WHERE id=$1 AND active AND deleted_at IS NULL',[actor.id,avatar]);if(!r.rowCount)throw new AppError(404,'Usuário não encontrado.');await audit(db,actor.id,'user.avatar',actor.id,{hasAvatar:!!avatar,preset:avatar.startsWith('preset:')});return {avatar};});
}
export async function userAvatar(id:string){return (await pool.query('SELECT avatar FROM identity.users WHERE id=$1',[id])).rows[0]?.avatar||'';}
