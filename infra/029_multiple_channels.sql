ALTER TABLE attendance.conversations ADD COLUMN channel_instance text;
-- Existing WhatsApp message IDs already contain the instance that received them.
UPDATE attendance.conversations c SET channel_instance=(
 SELECT split_part(m.external_id,':',2) FROM messaging.messages m
 WHERE m.conversation_id=c.id AND m.external_id LIKE 'whatsapp:%:%'
 ORDER BY m.created_at DESC,m.id DESC LIMIT 1
);
ALTER TABLE attendance.conversations DROP CONSTRAINT conversations_contact_id_key;
CREATE UNIQUE INDEX conversations_contact_channel ON attendance.conversations(contact_id,channel_instance) NULLS NOT DISTINCT;
