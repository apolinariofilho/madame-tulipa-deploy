import {hash,argon2id} from 'argon2';
import {randomUUID} from 'node:crypto';
import {pool} from '../apps/api/db.js';
const [email,name]=process.argv.slice(2);const password=process.env.ADMIN_PASSWORD;
if(!email||!name||!password||password.length<14)throw Error('Use ADMIN_PASSWORD (mínimo 14 caracteres) e npm run admin -- email "Nome". Sem senha padrão.');
try{if((await pool.query('SELECT 1 FROM identity.users WHERE role=\'admin\'')).rowCount)throw Error('Administrador inicial já existe.');await pool.query('INSERT INTO identity.users(id,email,name,password_hash,role) VALUES($1,$2,$3,$4,\'admin\')',[randomUUID(),email.toLowerCase(),name,await hash(password,{type:argon2id,memoryCost:19456,timeCost:2,parallelism:1})]);console.log('Administrador criado. Remova ADMIN_PASSWORD do ambiente.');}finally{await pool.end();}
