CREATE TABLE IF NOT EXISTS identity.role_permissions(role text PRIMARY KEY CHECK(role IN ('admin','manager','agent')),permissions jsonb NOT NULL,updated_at timestamptz NOT NULL DEFAULT now());
