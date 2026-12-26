CREATE TABLE integration.evolution_sync(instance text PRIMARY KEY,checkpoint timestamptz NOT NULL,updated_at timestamptz NOT NULL DEFAULT now());
