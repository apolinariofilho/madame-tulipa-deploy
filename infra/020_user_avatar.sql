-- Nullable so older backups without this optional field remain restorable.
ALTER TABLE identity.users ADD COLUMN IF NOT EXISTS avatar text DEFAULT '';
