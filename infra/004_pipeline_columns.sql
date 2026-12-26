CREATE TABLE crm.pipeline_columns(
 id text PRIMARY KEY,
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 60),
 stage text NOT NULL CHECK(stage IN('new','qualified','referred','negotiation','won','lost')),
 position int NOT NULL CHECK(position>=0),
 deleted_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO crm.pipeline_columns(id,name,stage,position) VALUES
 ('new','Novo','new',0),('qualified','Em qualificação','qualified',1),
 ('referred','Encaminhado','referred',2),('negotiation','Em negociação','negotiation',3),
 ('won','Ganho','won',4),('lost','Perdido','lost',5);
CREATE UNIQUE INDEX pipeline_column_name ON crm.pipeline_columns(lower(name)) WHERE deleted_at IS NULL;
ALTER TABLE crm.opportunities ADD COLUMN column_id text REFERENCES crm.pipeline_columns DEFAULT 'new';
UPDATE crm.opportunities SET column_id=stage;
ALTER TABLE crm.opportunities ALTER COLUMN column_id SET NOT NULL;
CREATE INDEX opportunities_column ON crm.opportunities(column_id);
