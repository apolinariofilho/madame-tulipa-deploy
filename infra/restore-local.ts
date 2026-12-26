import 'dotenv/config';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFile,writeFile,mkdir,access,rename} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {verifySnapshot} from '../apps/api/snapshot.js';
import {stopPostgres} from './stop-postgres.mjs';
const [backup,keyFile]=process.argv.slice(2);
if(!backup||!keyFile)throw Error('Use npm run restore:local -- arquivo.mtbackup recovery.key em uma instalação nova.');
const root=resolve(process.env.RESTORE_LOCAL_DIRECTORY||'.'),destination=join(root,'.local');
let exists=true;try{await access(destination);}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;exists=false;}if(exists)throw Error('Esta instalação já possui .local. A recuperação exige outra pasta nova; os dados existentes não serão substituídos.');
const key=await readFile(resolve(keyFile));await verifySnapshot(resolve(backup),key);
const port=Number(process.env.RESTORE_LOCAL_PORT||55440);if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Porta inválida.');
await new Promise<void>((done,reject)=>{const test=createServer();test.once('error',()=>reject(Error('A porta do banco está ocupada. Pare a outra instalação ou defina RESTORE_LOCAL_PORT.')));test.listen(port,'127.0.0.1',()=>test.close(()=>done()));});
await mkdir(root,{recursive:true});const stage=join(root,'.recovery-'+randomUUID()),databaseDir=join(stage,'postgres');await mkdir(stage,{mode:0o700});
const ownerPassword=randomBytes(24).toString('hex'),appPassword=randomBytes(24).toString('hex');
const cluster=new EmbeddedPostgres({databaseDir,user:'tulipa_owner',password:ownerPassword,port,persistent:true,authMethod:'scram-sha-256',postgresFlags:['-h','127.0.0.1'],onLog:()=>{},onError:()=>{}});
let started=false;
try{
 await cluster.initialise();await cluster.start();started=true;const creator=new pg.Client({host:'127.0.0.1',port,user:'tulipa_owner',password:ownerPassword,database:'postgres'});await creator.connect();try{await creator.query("CREATE DATABASE madame_tulipa WITH TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C'");}finally{await creator.end();}
 const connectionString='postgresql://tulipa_owner:'+ownerPassword+'@127.0.0.1:'+port+'/madame_tulipa';
 const child=spawn(process.execPath,['--import','tsx',resolve('infra/restore-database.ts'),resolve(backup),resolve(keyFile)],{cwd:process.cwd(),env:{...process.env,RESTORE_DATABASE_URL:connectionString,RESTORE_CONFIG_PATH:join(stage,'config.json')},windowsHide:true,stdio:['ignore','pipe','pipe']});let output='';child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b);const code=await new Promise<number|null>((done,reject)=>{child.once('error',reject);child.once('exit',done);});if(code!==0)throw Error('Restauração recusada: '+output.split(ownerPassword).join('[protegido]').slice(-1800));
 const db=new pg.Client({connectionString});await db.connect();try{await db.query("CREATE ROLE tulipa_app LOGIN PASSWORD '"+appPassword+"' NOSUPERUSER NOCREATEDB NOCREATEROLE");for(const schema of ['identity','crm','attendance','messaging','integration','ops']){await db.query('GRANT USAGE ON SCHEMA '+schema+' TO tulipa_app');await db.query('GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA '+schema+' TO tulipa_app');await db.query('ALTER DEFAULT PRIVILEGES IN SCHEMA '+schema+' GRANT SELECT,INSERT,UPDATE,DELETE ON TABLES TO tulipa_app');}}finally{await db.end();}
 const configPath=join(stage,'config.json');let config:any={};try{config=JSON.parse(await readFile(configPath,'utf8'));}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
 await writeFile(configPath,JSON.stringify({...config,ownerPassword,appPassword,port,enableExternalSends:false,recoveryPaused:true}),{mode:0o600});
 await stopPostgres(cluster,databaseDir);started=false;await rename(stage,destination);
 console.log('Instalação recuperada em '+root+'. Execute npm run local:production. Use os mesmos usuários e senhas do backup. Revise a conexão WhatsApp e libere os envios antes de retomar.');
}catch(e){console.error('A instalação atual não foi alterada. Os arquivos da tentativa ficaram em '+stage);throw e;}finally{if(started)await stopPostgres(cluster,databaseDir).catch(()=>{});}
