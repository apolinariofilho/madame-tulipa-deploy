CREATE TABLE ops.post_sale_settings(
 id text PRIMARY KEY CHECK(id='default'),enabled boolean NOT NULL DEFAULT true,
 delay_days integer NOT NULL DEFAULT 3 CHECK(delay_days BETWEEN 1 AND 365),
 send_time time NOT NULL DEFAULT '09:00',timezone text NOT NULL DEFAULT 'America/Sao_Paulo' CHECK(timezone='America/Sao_Paulo'),
 greeting text NOT NULL DEFAULT 'Oi, {{nome}}! Tudo bem? Como foi seu evento? Gostaríamos de saber como foi a sua experiência com a Madame Tulipa.',
 questions jsonb NOT NULL DEFAULT '["Como você avalia a qualidade do chopp?","A entrega e a instalação ocorreram como combinado?","Você indicaria a Madame Tulipa? Tem alguma sugestão para nós?"]',
 thanks text NOT NULL DEFAULT 'Obrigado por compartilhar sua experiência! Seu retorno é muito importante para nós.',
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO ops.post_sale_settings(id) VALUES('default');
CREATE TABLE crm.post_sale_runs(
 id uuid PRIMARY KEY,request_id uuid NOT NULL UNIQUE REFERENCES crm.commercial_requests ON DELETE CASCADE,
 contact_id uuid NOT NULL REFERENCES crm.contacts ON DELETE CASCADE,
 conversation_id uuid NOT NULL REFERENCES attendance.conversations ON DELETE CASCADE,
 event_date date,scheduled_at timestamptz,
 state text NOT NULL CHECK(state IN('needs_date','pending','active','completed','paused','cancelled','uncertain')),
 question_index integer NOT NULL DEFAULT 0,questions jsonb NOT NULL DEFAULT '[]',answers jsonb NOT NULL DEFAULT '[]',
 last_message_id uuid REFERENCES messaging.messages,cycle_id uuid REFERENCES attendance.cycles,
 reason text,started_at timestamptz,completed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX post_sale_due ON crm.post_sale_runs(scheduled_at) WHERE state='pending';
