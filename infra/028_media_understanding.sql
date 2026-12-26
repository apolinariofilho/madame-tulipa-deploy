CREATE TABLE messaging.media_understanding(
 message_id uuid PRIMARY KEY REFERENCES messaging.messages(id) ON DELETE CASCADE,
 state text NOT NULL CHECK(state IN('processing','ready','unreadable','failed')),
 body text NOT NULL DEFAULT '' CHECK(length(body)<=20000),
 notice text NOT NULL DEFAULT '' CHECK(length(notice)<=1000),
 model text NOT NULL DEFAULT '',attempts int NOT NULL DEFAULT 0,
 lease_until timestamptz,last_error text,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX media_understanding_pending ON messaging.media_understanding(state,lease_until) WHERE state='processing';
