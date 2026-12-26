import {aiJob} from '../apps/worker/ai-job.js';
import {loadLocalSettings} from '../apps/api/settings.js';
import {pool} from '../apps/api/db.js';
try{await loadLocalSettings();console.log(JSON.stringify({processed:await aiJob()}));}finally{await pool.end();}
