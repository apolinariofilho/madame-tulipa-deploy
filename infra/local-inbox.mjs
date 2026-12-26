// Local mirror: receive messages without running AI or sending WhatsApp messages.
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const configPath=fileURLToPath(new URL('../.local/config.json',import.meta.url));
const config=JSON.parse(await readFile(configPath,'utf8'));
process.env.DATABASE_URL||=`postgresql://tulipa_app:${config.appPassword}@127.0.0.1:${config.port}/madame_tulipa`;
process.env.LOCAL_CONFIG_PATH||=configPath;
process.env.ALLOW_LOCAL_CONNECTORS='true';
const {syncEvolutionInbox}=await import('../apps/worker/evolution-inbox.ts');
const {hydrateReceivedMedia}=await import('../apps/worker/incoming-media.ts');
const {pool}=await import('../apps/api/db.ts');
let stopping=false;
process.on('SIGINT',()=>stopping=true);process.on('SIGTERM',()=>stopping=true);
console.log('Recebimento local ativo; IA e envios automáticos continuam no servidor.');
while(!stopping){
 try{const received=await syncEvolutionInbox();if(received)console.log(JSON.stringify({event:'local.inbox.received',count:received}));await hydrateReceivedMedia();}
 catch(error){console.error(JSON.stringify({event:'local.inbox.failed',code:typeof error?.code==='string'?error.code:undefined,reason:/^(INVALID_MESSAGE_PAGE|Evolution retornou HTTP \d{3})$/.test(error?.message||'')?error.message:undefined}));}
 await new Promise(resolve=>setTimeout(resolve,2000));
}
await pool.end();
