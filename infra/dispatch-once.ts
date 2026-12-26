import {dispatch} from '../apps/worker/dispatch.js';
import {loadLocalSettings} from '../apps/api/settings.js';
import {pool} from '../apps/api/db.js';
try{await loadLocalSettings();console.log(JSON.stringify({processed:await dispatch()}));}finally{await pool.end();}
