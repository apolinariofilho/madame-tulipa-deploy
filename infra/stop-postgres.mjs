import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
export async function stopPostgres(cluster,databaseDir){
 if(process.platform!=='win32')return cluster.stop();
 const binary=fileURLToPath(new URL('../node_modules/@embedded-postgres/windows-x64/native/bin/pg_ctl.exe',import.meta.url));
 await promisify(execFile)(binary,['-D',databaseDir,'-m','fast','-w','stop'],{windowsHide:true,timeout:20000});
}
