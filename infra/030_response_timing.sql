ALTER TABLE integration.jobs ADD COLUMN response_due_at timestamptz;
ALTER TABLE integration.jobs ADD COLUMN response_deadline_at timestamptz;
ALTER TABLE integration.outbox ADD COLUMN available_at timestamptz NOT NULL DEFAULT now();
CREATE INDEX outbox_available ON integration.outbox(available_at,created_at) WHERE state='pending';
