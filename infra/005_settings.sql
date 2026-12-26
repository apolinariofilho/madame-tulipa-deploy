CREATE TABLE crm.consultants(id uuid PRIMARY KEY,name text NOT NULL,region text NOT NULL,phone text NOT NULL,active boolean NOT NULL DEFAULT true);
CREATE TABLE ops.ai_preferences(id text PRIMARY KEY CHECK(id='assistant'),enabled boolean NOT NULL DEFAULT true,greeting text NOT NULL);
INSERT INTO ops.ai_preferences(id,greeting) VALUES('assistant','Olá! Bem-vindo à Madame Tulipa. Qual produto você procura e em qual cidade está?');
