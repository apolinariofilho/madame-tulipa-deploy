import {pool} from './db.js';
const WORKER_LOCK=1957404;
export async function acquireWorkerRuntime(){const client=await pool.connect();const running=(await client.query('SELECT pg_try_advisory_lock($1) acquired',[WORKER_LOCK])).rows[0].acquired;if(!running){client.release();return null;}return client;}
export async function workerRunning(){return !!(await pool.query("SELECT EXISTS(SELECT 1 FROM pg_locks WHERE locktype='advisory' AND granted AND classid=0 AND objid=$1 AND database=(SELECT oid FROM pg_database WHERE datname=current_database())) running",[WORKER_LOCK])).rows[0].running;}
