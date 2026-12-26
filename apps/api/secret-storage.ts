import {readFile,writeFile} from 'node:fs/promises';
import {randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
async function storageKey(path:string){const file=path+'.secrets.key';try{return await readFile(file);}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;try{await writeFile(file,randomBytes(32),{flag:'wx',mode:0o600});}catch(error){if((error as NodeJS.ErrnoException).code!=='EEXIST')throw error;}return readFile(file);}}
export async function encryptSecret(path:string,value:string){const key=await storageKey(path),iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);const data=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);return {version:1,iv:iv.toString('base64'),data:data.toString('base64'),tag:cipher.getAuthTag().toString('base64')};}
export async function decryptSecret(path:string,value:any){
 // Older local configs stored provider credentials as strings. Keep them
 // readable so they can be included in an encrypted backup and re-encrypted
 // when restored into the current format.
 if(typeof value==='string')return value;
 if(!value||typeof value!=='object'||typeof value.iv!=='string'||typeof value.data!=='string'||typeof value.tag!=='string')throw new Error('Credencial local inválida.');
 const key=await readFile(path+'.secrets.key');const decipher=createDecipheriv('aes-256-gcm',key,Buffer.from(value.iv,'base64'));decipher.setAuthTag(Buffer.from(value.tag,'base64'));return Buffer.concat([decipher.update(Buffer.from(value.data,'base64')),decipher.final()]).toString('utf8');
}
