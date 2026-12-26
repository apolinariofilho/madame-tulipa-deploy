import 'dotenv/config';
import pg from 'pg';
import {randomUUID} from 'node:crypto';
export const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,max:10,statement_timeout:10000,connectionTimeoutMillis:5000});
export type DB=Pick<pg.PoolClient,'query'>;
export async function tx<T>(fn:(db:pg.PoolClient)=>Promise<T>){const db=await pool.connect();try{await db.query('BEGIN');const result=await fn(db);await db.query('COMMIT');return result;}catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}}
export async function audit(db:DB,actor:string|null,action:string,id:string,details:unknown={}){await db.query('INSERT INTO ops.audit_events(id,actor_id,action,record_id,details) VALUES($1,$2,$3,$4,$5)',[randomUUID(),actor,action,id,JSON.stringify(details)]);}
export async function lock(db:DB,id:string){await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[id]);}
