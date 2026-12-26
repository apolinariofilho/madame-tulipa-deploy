import {syncEvolutionInbox} from '../apps/worker/evolution-inbox.js';
import {hydrateReceivedMedia} from '../apps/worker/incoming-media.js';
import {pool} from '../apps/api/db.js';
try{let received=0;for(let i=0;i<(process.argv.includes('--catchup')?4:1);i++)received+=await syncEvolutionInbox();await hydrateReceivedMedia();console.log(JSON.stringify({received}));}finally{await pool.end();}
