import {hash,argon2id} from 'argon2';
import {randomUUID} from 'node:crypto';
import {pool} from '../apps/api/db.js';
const [email,name]=process.argv.slice(2);const password=process.env.ADMIN_PASSWORD;
if(!email||!name||!password||password.length<14)throw Error('Use ADMIN_PASSWORD (mínimo 14 caracteres) e npm run admin -- email "Nome". Sem senha padrão.');
try{const passwordHash=await hash(password,{type:argon2id,memoryCost:19456,timeCost:2,parallelism:1});const existing=await pool.query('SELECT id FROM identity.users WHERE lower(email)=lower($1) LIMIT 1',[email]);if(existing.rowCount){await pool.query('UPDATE identity.users SET name=$2,password_hash=$3,role=\'admin\' WHERE id=$1',[existing.rows[0].id,name,passwordHash]);console.log('Administrador atualizado.');}else{await pool.query('INSERT INTO identity.users(id,email,name,password_hash,role) VALUES($1,$2,$3,$4,\'admin\')',[randomUUID(),email.toLowerCase(),name,passwordHash]);console.log('Administrador criado.');}}finally{await pool.end();}
