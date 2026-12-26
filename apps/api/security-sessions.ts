import {audit,type DB} from './db.js';
/** Only sessions belonging to this account are revoked. Caller supplies authenticated session hash. */
export async function revokeOtherSessions(db:DB,userId:string,currentHash:string){
 const result=await db.query('DELETE FROM identity.sessions WHERE user_id=$1 AND hash<>$2 RETURNING hash',[userId,currentHash]);
 await audit(db,userId,'security.sessions-revoked',userId,{count:result.rows.length});
 return result.rows.length;
}
