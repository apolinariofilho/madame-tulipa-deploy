import {planAIResponses,expireAIResponses} from './response-timing.js';
import {sourceRevisionGuard} from './source-revision.js';
import {acquireWorkerRuntime} from '../api/worker-runtime.js';
import {queueCoverageRecovery} from './coverage-recovery.js';
import {wakeConfiguredAIJobs} from './ai-recovery.js';
import {configuredAIProviders} from '../api/ai-providers.js';
import {postSaleJob} from './post-sales.js';
import {queueStalledReviews} from './stalled-reviews.js';
import {dispatchConsultant} from './consultant-dispatch.js';
import {maintenanceLease,closeMaintenance} from '../api/maintenance.js';
import {aiJob} from './ai-job.js';
import {pool} from '../api/db.js';
import {loadLocalSettings} from '../api/settings.js';
import {hydrateReceivedMedia} from './incoming-media.js';
import {dispatch} from './dispatch.js';
import {syncEvolutionInbox} from './evolution-inbox.js';
import {resumeConnectedRecovery} from '../api/recovery-connection.js';
const runtime=await acquireWorkerRuntime();if(!runtime){console.log('{"event":"worker.already_running"}');await pool.end();process.exit(0);}runtime.on('error',()=>{console.error('{"event":"worker.runtime_lost"}');process.exit(1);});
const sourceChanged=await sourceRevisionGuard();
let stopping=false;process.on('SIGINT',()=>stopping=true);process.on('SIGTERM',()=>stopping=true);
console.log('Worker iniciado; envios externos: '+(process.env.ENABLE_EXTERNAL_SENDS==='true'?'habilitados':'bloqueados'));
let nextRecoveryProbe=0;let lastAISettingsVersion:string|undefined;
async function step(stage:string,run:()=>Promise<unknown>){try{await run();}catch(error){const e=error as {code?:unknown;message?:unknown;name?:unknown};const code=typeof e.code==='string'&&/^[A-Z0-9_]{2,40}$/.test(e.code)?e.code:undefined;const upstream=typeof e.message==='string'?/^Evolution retornou HTTP (\d{3})$/.exec(e.message)?.[1]:undefined;const reason=typeof e.message==='string'&&/^[A-Z_]{2,50}$/.test(e.message)?e.message:undefined;const kind=typeof e.name==='string'&&/^[A-Za-z]{2,40}$/.test(e.name)?e.name:undefined;console.error(JSON.stringify({event:'worker.step_failed',stage,code,upstream,reason,kind}));}}
const backgroundTasks=new Map<string,Set<Promise<unknown>>>();
function background(stage:string,run:()=>Promise<unknown>,limit=1){const tasks=backgroundTasks.get(stage)||new Set<Promise<unknown>>();backgroundTasks.set(stage,tasks);if(tasks.size>=limit)return;const task=(async()=>{const release=await maintenanceLease();if(!release)return;try{if(process.env.APP_RECOVERY_PAUSED!=='true')await step(stage,run);}finally{await release();}})();tasks.add(task);void task.catch(()=>{}).finally(()=>tasks.delete(task));}
while(!stopping){let release:(()=>Promise<void>)|null=null;try{release=await maintenanceLease();if(!release){await new Promise(r=>setTimeout(r,1500));continue;}if(await sourceChanged()){console.log('{"event":"worker.source_updated"}');process.exitCode=75;break;}await loadLocalSettings();if(process.env.APP_RECOVERY_PAUSED==='true'&&Date.now()>=nextRecoveryProbe){nextRecoveryProbe=Date.now()+5000;await step('recovery',resumeConnectedRecovery);}if(process.env.APP_RECOVERY_PAUSED==='true'){await new Promise(r=>setTimeout(r,1500));continue;}if(process.env.EVOLUTION_RECEIVE_MODE==='poll')background('inbox',syncEvolutionInbox);background('media',hydrateReceivedMedia);if(process.env.APP_SYNC_ONLY!=='true'){await step('ai-deadlines',expireAIResponses);await step('ai-schedule',planAIResponses);if(lastAISettingsVersion!==process.env.APP_AI_SETTINGS_UPDATED_AT){await step('ai-recovery',async()=>wakeConfiguredAIJobs(await configuredAIProviders()));lastAISettingsVersion=process.env.APP_AI_SETTINGS_UPDATED_AT;}await step('coverage-recovery',queueCoverageRecovery);background('ai',aiJob,4);if(!process.env.APP_LOCAL_AI_ACTIVATED_AT)await step('reviews',queueStalledReviews);background('dispatch',()=>dispatch());background('representative',dispatchConsultant);await step('post-sales',postSaleJob);}else{background('dispatch',()=>dispatch(true));}}catch{console.error('{"event":"worker.database_unavailable"}');}finally{if(release)await release().catch(()=>{});}await new Promise(r=>setTimeout(r,1500));}await Promise.allSettled([...backgroundTasks.values()].flatMap(tasks=>[...tasks]));runtime.release();await pool.end();await closeMaintenance();
