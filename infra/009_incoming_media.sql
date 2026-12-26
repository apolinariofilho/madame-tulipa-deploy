CREATE TABLE integration.media_fetch(message_id uuid PRIMARY KEY REFERENCES messaging.messages(id),attempts int NOT NULL DEFAULT 0,next_attempt_at timestamptz NOT NULL DEFAULT now());
