import {access} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import pg from 'pg';
import type {Request,Response,NextFunction} from 'express';
import {AppError} from './service.js';
export const RESTORE_LOCK=1957403;
const guards=new pg.Pool({connectionString:process.env.DATABASE_URL,max:12,connectionTimeoutMillis:5000});guards.on('error',()=>{});
export async function maintenanceLease(){if(process.env.LOCAL_CONFIG_PATH){try{await access(join(dirname(resolve(process.env.LOCAL_CONFIG_PATH)),'restore-work','journal.json'));return null;}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}}const db=await guards.connect();try{const locked=(await db.query('SELECT pg_try_advisory_lock_shared($1) locked',[RESTORE_LOCK])).rows[0].locked;if(!locked){db.release();return null;}let released=false;return async()=>{if(released)return;released=true;try{await db.query('SELECT pg_advisory_unlock_shared($1)',[RESTORE_LOCK]);}finally{db.release();}};}catch(e){db.release();throw e;}}
export function maintenanceGuard(q:Request,r:Response,next:NextFunction){if(!q.path.startsWith('/api/')||q.path==='/api/health'||q.path==='/api/backups/restore/confirm'){next();return;}maintenanceLease().then(release=>{if(!release){next(new AppError(503,'Restauração em andamento. Aguarde e entre novamente.'));return;}r.once('finish',()=>void release().catch(()=>{}));r.once('close',()=>void release().catch(()=>{}));next();}).catch(next);}
export async function closeMaintenance(){await guards.end();}
