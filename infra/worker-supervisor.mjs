// Restart the local/background processor after unexpected exits, without duplicating it.
import {spawn} from 'node:child_process';
let child,stopping=false,attempts=0,timer;
function start(){if(stopping)return;const started=Date.now();child=spawn(process.execPath,['--import','tsx','apps/worker/main.ts'],{cwd:new URL('../',import.meta.url),env:process.env,windowsHide:true,stdio:'inherit'});child.once('error',()=>console.error('{"event":"worker.spawn_failed"}'));child.once('exit',code=>{if(stopping)return;if(code===0){process.exitCode=0;return;}attempts=Date.now()-started>60000?0:attempts+1;const delay=Math.min(30000,1500*2**Math.min(attempts,4));console.error(JSON.stringify({event:'worker.restarting',delayMs:delay}));timer=setTimeout(start,delay);});}
function stop(){stopping=true;clearTimeout(timer);child?.kill();}
process.on('SIGINT',stop);process.on('SIGTERM',stop);start();
