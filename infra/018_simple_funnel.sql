-- Archive old columns, preserving contacts, opportunities and history.
UPDATE crm.pipeline_columns SET deleted_at=now() WHERE id NOT IN('new','qualified','won','lost') AND deleted_at IS NULL;
INSERT INTO crm.pipeline_columns(id,name,stage,position,purpose) VALUES
 ('new','Novo','new',0,NULL),('qualified','Qualificação','qualified',1,NULL),
 ('won','Ganho','won',2,NULL),('lost','Perdido','lost',3,NULL)
ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,stage=EXCLUDED.stage,position=EXCLUDED.position,purpose=NULL,deleted_at=NULL;
WITH resolved AS (
 SELECT o.id,CASE
  WHEN o.stage IN('won','lost') THEN o.stage
  WHEN col.purpose='coverage_review' THEN 'lost'
  WHEN EXISTS(SELECT 1 FROM crm.commercial_requests r WHERE r.contact_id=o.contact_id AND r.created_at>=o.created_at AND r.dispatch_state='accepted' AND NOT(r.data ? 'review')) THEN 'won'
  WHEN o.stage='new' AND NOT EXISTS(SELECT 1 FROM attendance.conversations c JOIN messaging.messages m ON m.conversation_id=c.id WHERE c.contact_id=o.contact_id AND m.author IN('ai','agent') AND m.status='accepted') THEN 'new'
  ELSE 'qualified' END target
 FROM crm.opportunities o LEFT JOIN crm.pipeline_columns col ON col.id=o.column_id
)
UPDATE crm.opportunities o SET stage=r.target,column_id=r.target FROM resolved r WHERE r.id=o.id;
