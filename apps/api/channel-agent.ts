import {enabledInstanceNames} from './channel-routing.js';
import {pool,type DB} from './db.js';
export async function activeChannelAgent(db:DB=pool,channel=process.env.EVOLUTION_INSTANCE||''){
 if(!channel||!(await enabledInstanceNames(db)).includes(channel))return null;
 return (await db.query("SELECT id,name,config,updated_at FROM ops.ai_agents WHERE active AND deleted_at IS NULL AND config->'channels' ? $1 ORDER BY created_at LIMIT 1",[channel])).rows[0]||null;
}
