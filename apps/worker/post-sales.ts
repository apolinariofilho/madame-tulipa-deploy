import {randomUUID} from 'node:crypto';
import {pool,tx,lock,audit,type DB} from '../api/db.js';
import {seedPostSales} from '../api/post-sales.js';
import {isHumanRequest} from '../../packages/contracts/domain.js';
import {inPostSaleWindow,postSaleMessage} from '../../packages/contracts/post-sales.js';
let nextCheck=0;
async function queue(db:DB,run:any,c:any,phone:string,text:string){
 const mid=randomUUID();await db.query("INSERT INTO messaging.messages(id,conversation_id,cycle_id,author,body,status) VALUES($1,$2,$3,'ai',$4,'pending')",[mid,c.id,c.active_cycle_id,text]);
 await audit(db,null,'post-sale.message',mid,{runId:run.id});
 await db.query('INSERT INTO integration.outbox(id,conversation_id,cycle_id,version,message_id,recipient,body) VALUES($1,$2,$3,$4,$5,$6,$7)',[randomUUID(),c.id,c.active_cycle_id,c.state_version,mid,phone,text]);
 await db.query('UPDATE crm.post_sale_runs SET last_message_id=$2,cycle_id=$3,updated_at=now() WHERE id=$1',[run.id,mid,c.active_cycle_id]);
}
export async function postSaleJob(){
 if(Date.now()<nextCheck||process.env.ENABLE_EXTERNAL_SENDS!=='true'||process.env.EVOLUTION_DISABLED==='true')return false;nextCheck=Date.now()+10000;
 await seedPostSales();const settings=(await pool.query("SELECT *,to_char(send_time,'HH24:MI') send_clock FROM ops.post_sale_settings WHERE id='default'")).rows[0];if(!settings.enabled)return false;
 const seen:string[]=[];let worked=false;for(let i=0;i<30;i++){const result=await tx(async db=>{await lock(db,'post-sale-processor');
  const run=(await db.query("SELECT f.*,p.name,p.phone FROM crm.post_sale_runs f JOIN crm.contacts p ON p.id=f.contact_id WHERE (f.state='active' OR (f.state='pending' AND f.scheduled_at<=now() AND $1::boolean)) AND NOT(f.id=ANY($2::uuid[])) ORDER BY f.updated_at LIMIT 1 FOR UPDATE OF f SKIP LOCKED",[inPostSaleWindow(settings.send_clock),seen])).rows[0];if(!run)return null;seen.push(run.id);
  await lock(db,run.conversation_id);let c=(await db.query('SELECT * FROM attendance.conversations WHERE id=$1 FOR UPDATE',[run.conversation_id])).rows[0];if(!c)return false;
  const pause=async(reason:string)=>{await db.query("UPDATE crm.post_sale_runs SET state='paused',reason=$2,updated_at=now() WHERE id=$1",[run.id,reason]);await db.query("UPDATE integration.outbox SET state='cancelled' WHERE state='pending' AND message_id IN(SELECT record_id::uuid FROM ops.audit_events WHERE action='post-sale.message' AND details->>'runId'=$1)",[run.id]);};
  const uncertain=(await db.query("SELECT 1 FROM integration.outbox WHERE conversation_id=$1 AND state='uncertain' LIMIT 1",[c.id])).rows[0];
  if(uncertain){await db.query("UPDATE crm.post_sale_runs SET state='uncertain',reason='Existe envio incerto: conferir antes de qualquer novo disparo.',updated_at=now() WHERE id=$1",[run.id]);return false;}
  const lost=(await db.query("SELECT stage FROM crm.opportunities WHERE contact_id=$1 ORDER BY created_at DESC LIMIT 1",[run.contact_id])).rows[0];if(lost?.stage==='lost'){await pause('Oportunidade encerrada como perdida; envio suspenso.');return false;}
  if(run.state==='pending'){
   if(!['waiting','closed'].includes(c.state)){await db.query("UPDATE crm.post_sale_runs SET reason='Atendimento em andamento: aguardando liberação.',updated_at=now(),scheduled_at=((now() AT TIME ZONE 'America/Sao_Paulo')::date+1+$2::time) AT TIME ZONE 'America/Sao_Paulo' WHERE id=$1",[run.id,settings.send_time]);return false;}
   if(c.state==='closed'){const cycle=randomUUID();await db.query('INSERT INTO attendance.cycles(id,conversation_id) VALUES($1,$2)',[cycle,c.id]);c=(await db.query("UPDATE attendance.conversations SET active_cycle_id=$2,state='waiting',assigned_user_id=NULL,state_version=state_version+1 WHERE id=$1 RETURNING *",[c.id,cycle])).rows[0];}
   await db.query("UPDATE crm.post_sale_runs SET state='active',started_at=now(),questions=$2,question_index=0,reason=NULL,updated_at=now() WHERE id=$1",[run.id,JSON.stringify(settings.questions)]);
   await queue(db,run,c,run.phone,postSaleMessage(settings.greeting,run.name)+'\n\n'+settings.questions[0]);await audit(db,null,'post-sale.started',run.id,{contactId:run.contact_id});return true;
  }
  if(c.state!=='waiting'||c.active_cycle_id!==run.cycle_id){await pause('Atendimento assumido ou atribuído novamente; pesquisa pausada.');return false;}
  const notice=(await db.query('SELECT created_at,status FROM messaging.messages WHERE id=$1',[run.last_message_id])).rows[0];if(notice?.status!=='accepted')return false;
  const answered=(run.answers||[]).map((a:any)=>a.messageId);
  const input=(await db.query("SELECT id,body,kind,created_at FROM messaging.messages WHERE cycle_id=$1 AND author='client' AND created_at>=date_trunc('second',$2::timestamptz) AND NOT(id=ANY($3::uuid[])) ORDER BY created_at,id LIMIT 1",[run.cycle_id,notice.created_at,answered])).rows[0];
  if(!input){await db.query('UPDATE crm.post_sale_runs SET updated_at=now() WHERE id=$1',[run.id]);return false;}
  if(input.kind!=='text'||isHumanRequest(input.body)||/\b(?:pare|parar|cancelar|sair|não quero|nao quero)\b/i.test(input.body)){await pause('Cliente pediu interrupção ou atendimento humano, ou enviou mídia.');return true;}
  const answers=[...run.answers,{question:run.questions[run.question_index],answer:input.body,messageId:input.id,receivedAt:input.created_at}];const index=run.question_index+1;const complete=index>=run.questions.length;
  await db.query("UPDATE crm.post_sale_runs SET answers=$2,question_index=$3,state=$4,completed_at=CASE WHEN $4='completed' THEN now() ELSE NULL END,updated_at=now() WHERE id=$1",[run.id,JSON.stringify(answers),index,complete?'completed':'active']);
  await queue(db,run,c,run.phone,complete?settings.thanks:run.questions[index]);return true;
 });if(result===null)break;worked=worked||result;}return worked;
}
