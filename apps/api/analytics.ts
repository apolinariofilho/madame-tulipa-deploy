import type {DB} from './db.js';
import type {Actor} from '../../packages/contracts/domain.js';
/** All aggregates run over the complete authorized scope, independently of list limits. */
export async function analytics(db:DB,actor:Actor,days:number|null){
 const result=await db.query(`
 WITH bounds AS (
  SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date today,
   CASE WHEN $4::int IS NULL THEN NULL ELSE
   (((now() AT TIME ZONE 'America/Sao_Paulo')::date-($4::int-1))::timestamp AT TIME ZONE 'America/Sao_Paulo') END since
 ), contacts AS MATERIALIZED (
  SELECT p.id,p.region,p.created_at FROM crm.contacts p WHERE ($1::boolean OR p.owner_id=$2::uuid OR p.region=ANY($3::text[]))
 ), opps AS MATERIALIZED (SELECT o.id,o.contact_id,o.stage,o.created_at,o.source,o.column_id FROM crm.opportunities o JOIN contacts p ON p.id=o.contact_id),
 convs AS MATERIALIZED (SELECT c.id,c.contact_id,c.state FROM attendance.conversations c JOIN contacts p ON p.id=c.contact_id),
 cycles AS MATERIALIZED (SELECT cy.id,cy.conversation_id,cy.opened_at,cy.closed_at,cy.closed_by FROM attendance.cycles cy JOIN convs c ON c.id=cy.conversation_id),
 sales AS MATERIALIZED (SELECT s.id,s.contact_id,s.total,s.status,s.created_at FROM crm.sales s JOIN contacts p ON p.id=s.contact_id),
 messages AS MATERIALIZED (SELECT m.created_at,m.author FROM messaging.messages m JOIN convs c ON c.id=m.conversation_id),
 selected_opps AS (SELECT o.* FROM opps o,bounds b WHERE b.since IS NULL OR o.created_at>=b.since),
 selected_cycles AS (SELECT c.* FROM cycles c,bounds b WHERE b.since IS NULL OR c.opened_at>=b.since),
 finished AS (SELECT c.* FROM cycles c,bounds b WHERE c.closed_at IS NOT NULL AND (b.since IS NULL OR c.closed_at>=b.since)),
 selected_sales AS (SELECT s.* FROM sales s,bounds b WHERE b.since IS NULL OR s.created_at>=b.since),
 forwarded AS MATERIALIZED (SELECT r.id,CASE WHEN jsonb_typeof(r.data->'plan'->'total')='number' THEN (r.data->'plan'->>'total')::numeric ELSE 0 END total FROM crm.commercial_requests r JOIN contacts p ON p.id=r.contact_id CROSS JOIN bounds b WHERE r.dispatch_state='accepted' AND NOT(r.data ? 'review') AND r.data ? 'plan' AND (b.since IS NULL OR r.updated_at>=b.since)),
 calendar AS (SELECT generate_series(COALESCE((since AT TIME ZONE 'America/Sao_Paulo')::date,today-89),today,interval '1 day')::date AS day FROM bounds),
 daily_contacts AS (SELECT (created_at AT TIME ZONE 'America/Sao_Paulo')::date AS day,count(*) n FROM contacts GROUP BY 1),
 daily_messages AS (SELECT (created_at AT TIME ZONE 'America/Sao_Paulo')::date AS day,count(*) FILTER(WHERE author='client') inbound,count(*) FILTER(WHERE author IN('ai','agent')) outbound FROM messages GROUP BY 1),
 daily_closed AS (SELECT (closed_at AT TIME ZONE 'America/Sao_Paulo')::date AS day,count(*) n FROM finished GROUP BY 1),
 daily_sales AS (SELECT (created_at AT TIME ZONE 'America/Sao_Paulo')::date AS day,sum(total) revenue,count(*) n FROM selected_sales WHERE status='confirmed' GROUP BY 1)
 SELECT jsonb_build_object(
  'totals',jsonb_build_object(
   'contacts',(SELECT count(*) FROM contacts),'newContacts',(SELECT count(*) FROM contacts p,bounds b WHERE b.since IS NULL OR p.created_at>=b.since),
   'openOpportunities',(SELECT count(*) FROM opps WHERE stage NOT IN('won','lost')),
   'opportunities',(SELECT count(*) FROM selected_opps),'won',(SELECT count(*) FROM selected_opps WHERE stage='won'),'lost',(SELECT count(*) FROM selected_opps WHERE stage='lost'),
   'cyclesStarted',(SELECT count(*) FROM selected_cycles),'cyclesFinished',(SELECT count(*) FROM finished),
   'cohortCompleted',(SELECT count(*) FROM selected_cycles WHERE closed_at IS NOT NULL),
   'avgDurationMinutes',(SELECT COALESCE(round(avg(EXTRACT(EPOCH FROM(closed_at-opened_at))/60)::numeric,1),0) FROM finished),
   'forwardedValue',(SELECT COALESCE(sum(total),0) FROM forwarded),'forwardedCount',(SELECT count(*) FROM forwarded),
   'revenue',(SELECT COALESCE(sum(total),0) FROM selected_sales WHERE status='confirmed'),
   'sales',(SELECT count(*) FROM selected_sales WHERE status='confirmed'),'cancelledSales',(SELECT count(*) FROM selected_sales WHERE status='cancelled'),
   'inbound',(SELECT count(*) FROM messages m,bounds b WHERE m.author='client' AND (b.since IS NULL OR m.created_at>=b.since)),
   'outbound',(SELECT count(*) FROM messages m,bounds b WHERE m.author IN('ai','agent') AND (b.since IS NULL OR m.created_at>=b.since)),
   'followups',(SELECT count(*) FROM crm.post_sale_runs f JOIN contacts p ON p.id=f.contact_id WHERE f.state IN('pending','active')),
   'overdueFollowups',(SELECT count(*) FROM crm.post_sale_runs f JOIN contacts p ON p.id=f.contact_id WHERE f.state='pending' AND f.scheduled_at<now())
  ),
  'funnel',COALESCE((SELECT jsonb_agg(x) FROM(SELECT stage,count(*) count FROM opps GROUP BY stage)x),'[]'::jsonb),
  'columns',COALESCE((SELECT jsonb_agg(x ORDER BY x.position) FROM (SELECT c.id,c.name,c.stage,c.position,count(o.id) count FROM crm.pipeline_columns c LEFT JOIN opps o ON o.column_id=c.id WHERE c.deleted_at IS NULL GROUP BY c.id,c.name,c.stage,c.position)x),'[]'::jsonb),
  'states',COALESCE((SELECT jsonb_agg(x) FROM(SELECT state,count(*) count FROM convs GROUP BY state)x),'[]'::jsonb),
  'daily',COALESCE((SELECT jsonb_agg(jsonb_build_object('day',to_char(c.day,'YYYY-MM-DD'),'contacts',COALESCE(p.n,0),'inbound',COALESCE(m.inbound,0),'outbound',COALESCE(m.outbound,0),'finished',COALESCE(f.n,0),'revenue',COALESCE(s.revenue,0),'sales',COALESCE(s.n,0)) ORDER BY c.day) FROM calendar c LEFT JOIN daily_contacts p USING(day) LEFT JOIN daily_messages m USING(day) LEFT JOIN daily_closed f USING(day) LEFT JOIN daily_sales s USING(day)),'[]'::jsonb),
  'sources',COALESCE((SELECT jsonb_agg(x) FROM(SELECT source,count(*) count,count(*) FILTER(WHERE stage='won') won FROM selected_opps GROUP BY source ORDER BY count(*) DESC LIMIT 10)x),'[]'::jsonb),
  'regions',COALESCE((SELECT jsonb_agg(x) FROM(SELECT COALESCE(p.region,'Sem região') region,count(*) count,count(*) FILTER(WHERE o.stage='won') won FROM selected_opps o JOIN contacts p ON p.id=o.contact_id GROUP BY p.region ORDER BY count(*) DESC LIMIT 10)x),'[]'::jsonb),
  'team',COALESCE((SELECT jsonb_agg(x) FROM(SELECT COALESCE(u.name,'Automação') name,count(*) finished,round(avg(EXTRACT(EPOCH FROM(c.closed_at-c.opened_at))/60)::numeric,1) duration FROM finished c LEFT JOIN identity.users u ON u.id=c.closed_by GROUP BY u.id,u.name ORDER BY count(*) DESC LIMIT 20)x),'[]'::jsonb),
  'generatedAt',now(),'days',$4::int
 ) analytics`,[actor.role!=='agent',actor.id,actor.regions,days]);
 return result.rows[0].analytics;
}

