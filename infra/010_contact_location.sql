ALTER TABLE crm.contacts ADD COLUMN location text NOT NULL DEFAULT '' CHECK(length(location)<=300);
