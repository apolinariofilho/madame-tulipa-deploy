import pg from 'pg';
import {spawn} from 'node:child_process';
import {readFile,writeFile,mkdir,unlink,access} from 'node:fs/promises';
const privateDir='/data/private',configPath=privateDir+'/config.json';
const ownerPassword=process.env.POSTGRES_PASSWORD,appPassword=process.env.APP_DB_PASSWORD;
if(!ownerPassword||!appPassword)throw Error('Defina as credenciais privadas do PostgreSQL.');
const host=process.env.DB_HOST||'db',port=process.env.DB_PORT||'5432';
const ownerURL='postgresql://tulipa_owner:'+encodeURIComponent(ownerPassword)+'@'+host+':'+port+'/madame_tulipa';
const appURL='postgresql://tulipa_app:'+encodeURIComponent(appPassword)+'@'+host+':'+port+'/madame_tulipa';
await mkdir(privateDir,{recursive:true,mode:0o700});
const owner=new pg.Client({connectionString:ownerURL});await owner.connect();
if(!(await owner.query("SELECT 1 FROM pg_roles WHERE rolname='tulipa_app'")).rowCount){const sql=(await owner.query("SELECT format('CREATE ROLE tulipa_app LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE',$1::text) sql",[appPassword])).rows[0].sql;await owner.query(sql);}
const installed=!!(await owner.query("SELECT to_regclass('identity.users') present")).rows[0].present;await owner.end();
const env={...process.env,NODE_ENV:'production',DATABASE_URL:appURL,MIGRATION_DATABASE_URL:ownerURL,RESTORE_DATABASE_URL:ownerURL,BACKUP_DATABASE_URL:ownerURL,LOCAL_CONFIG_PATH:configPath,BACKUP_DIRECTORY:'/data/backups',COOKIE_SECURE:'true',WEB_HOST:'0.0.0.0',EVOLUTION_RECEIVE_MODE:'poll'};
async function run(file,args=[],extra={}){const child=spawn(process.execPath,['--import','tsx',file,...args],{stdio:'inherit',env:{...env,...extra}});const result=await new Promise((resolve,reject)=>{child.on('error',reject);child.on('exit',resolve);});if(result!==0)throw Error('A preparação do banco não foi concluída.');}
if(!installed){
 const key=Buffer.from(process.env.SEED_RECOVERY_KEY||'','base64');if(key.length!==32)throw Error('Informe a chave privada de transferência inicial.');
 const keyPath=privateDir+'/seed-transfer.key';await writeFile(keyPath,key,{mode:0o600});
 try{await run('infra/restore-database.ts',['deploy-seed.mtbackup',keyPath],{RESTORE_CONFIG_PATH:configPath});}finally{await unlink(keyPath).catch(()=>{});}
 const config=JSON.parse(await readFile(configPath,'utf8'));config.recoveryPaused=false;config.enableExternalSends=true;config.deployedAt=new Date().toISOString();await writeFile(configPath,JSON.stringify(config),{mode:0o600});
 console.log('Dados e configurações transferidos; sessões anteriores foram encerradas.');
}
await access(configPath);await run('infra/migrate.ts');
delete env.SEED_RECOVERY_KEY;delete process.env.SEED_RECOVERY_KEY;
const child=spawn(process.execPath,['infra/production.mjs'],{stdio:'inherit',env});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>child.kill(signal));
child.on('exit',code=>process.exit(code||0));
