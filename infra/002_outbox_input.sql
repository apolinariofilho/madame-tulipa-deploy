ALTER TABLE integration.outbox ADD COLUMN input_id uuid REFERENCES messaging.messages;
