import {z} from 'zod';
import {pool,tx,audit,lock} from './db.js';
import {AppError} from './service.js';
import {permissionModules,defaultPermissions,type PermissionModule,type PermissionPolicy} from '../../packages/contracts/permissions.js';
import type {Actor} from '../../packages/contracts/domain.js';
const access=z.object({view:z.boolean(),edit:z.boolean()}).strict().refine(a=>!a.edit||a.view,'Editar exige visualizar.');
const profile=z.object(Object.fromEntries(Object.keys(permissionModules).map(key=>[key,access])) as Record<PermissionModule,typeof access>).strict();
const policySchema=z.object({admin:profile,manager:profile,agent:profile}).strict();
export async function permissionPolicy(){const rows=(await pool.query('SELECT role,permissions FROM identity.role_permissions')).rows;return Object.fromEntries(['admin','manager','agent'].map(role=>[role,{...defaultPermissions(role as Actor['role']),...(rows.find(r=>r.role===role)?.permissions||{})}])) as PermissionPolicy;}
export async function savePermissionPolicy(actor:Actor,raw:unknown){if(actor.role!=='admin')throw new AppError(403,'Somente administradores alteram permissões.');const b=policySchema.parse(raw);if(b.manager.users.edit||b.agent.users.edit)throw new AppError(400,'Gestão de usuários é reservada aos administradores.');return tx(async db=>{await lock(db,'role-permissions');for(const role of ['admin','manager','agent'] as const)await db.query('INSERT INTO identity.role_permissions(role,permissions) VALUES($1,$2) ON CONFLICT(role) DO UPDATE SET permissions=$2,updated_at=now()',[role,b[role]]);await audit(db,actor.id,'permissions.update','roles',b);return {ok:true};});}
export function requestPermission(path:string,method:string):{modules:PermissionModule[];edit:boolean}|null{
 const edit=!['GET','HEAD','OPTIONS'].includes(method);const rule=(...modules:PermissionModule[])=>({modules,edit});
 if(['/me','/me/avatar','/auth/logout','/telemetry/vitals','/configuration/permissions','/team'].includes(path))return null;
 if(path==='/notifications'||/^\/conversations\/[^/]+\/read$/.test(path))return {modules:['chat'],edit:false};
 if(path==='/reports'||path==='/reports/download')return rule('reports');
 if(path==='/dashboard')return rule('dashboard','crm','contacts','chat');
 if(path==='/analytics')return rule('dashboard');
 if(path==='/configuration')return rule('references','providers','evolution','backups','security','reports','media');
 if(path.startsWith('/configuration/media'))return rule('media');
 if(path.startsWith('/configuration/ai'))return rule('providers');
 if(path.startsWith('/configuration/'))return rule('references');
 if(path.startsWith('/agents'))return rule('agents');
 if(path.startsWith('/connections/credentials')||path==='/connections/test')return rule('evolution');
 if(path==='/connections')return rule('connections','evolution','backups');
 if(path.startsWith('/connections'))return rule('connections');
 if(path.startsWith('/backups'))return {...rule('backups'),edit:edit||path.endsWith('/download')||path.endsWith('/recovery-key')};
 if(path.startsWith('/users'))return rule('users');
 if(path.startsWith('/contacts/')&&(path.endsWith('/avatar')||path.endsWith('/orders')))return rule('contacts','crm','chat');
 if(path.startsWith('/contacts'))return rule('contacts');
 if(path.startsWith('/conversations')||path.startsWith('/messages'))return rule('chat');
 if(path.startsWith('/pipeline/columns')&&edit)return rule('pipeline');
 if(path.startsWith('/pipeline')||path.startsWith('/opportunities')||path.startsWith('/sales'))return rule('crm');
 if(path.startsWith('/post-sales'))return rule('crm');
 if(path.startsWith('/products'))return rule('references');
 // This action only closes the authenticated account's other sessions; it does not edit security settings.
 if(path==='/security/revoke-sessions')return {modules:['security'],edit:false};
 if(path==='/security'||path==='/audit')return rule('security');
 throw new AppError(403,'Recurso sem permissão definida.');
}
