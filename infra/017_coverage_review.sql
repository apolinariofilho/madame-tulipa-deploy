ALTER TABLE ops.ai_preferences ADD COLUMN review_name text NOT NULL DEFAULT '' CHECK(length(review_name)<=120);
ALTER TABLE ops.ai_preferences ADD COLUMN review_phone text NOT NULL DEFAULT '' CHECK(review_phone='' OR review_phone ~ '^[0-9]{10,15}$');
ALTER TABLE ops.ai_preferences ADD COLUMN review_wait_minutes integer NOT NULL DEFAULT 30 CHECK(review_wait_minutes BETWEEN 5 AND 1440);
ALTER TABLE crm.pipeline_columns ADD COLUMN purpose text CHECK(purpose IS NULL OR purpose='coverage_review');
CREATE UNIQUE INDEX one_coverage_review_column ON crm.pipeline_columns(purpose) WHERE purpose IS NOT NULL AND deleted_at IS NULL;
DO $$ DECLARE target_position integer; BEGIN
 SELECT min(position) INTO target_position FROM crm.pipeline_columns WHERE stage='lost' AND deleted_at IS NULL;
 IF target_position IS NULL THEN SELECT COALESCE(max(position),-1)+1 INTO target_position FROM crm.pipeline_columns WHERE deleted_at IS NULL; END IF;
 UPDATE crm.pipeline_columns SET position=position+1 WHERE position>=target_position;
 INSERT INTO crm.pipeline_columns(id,name,stage,position,purpose) VALUES('coverage-review','Sem localização / viabilidade','qualified',target_position,'coverage_review');
END $$;
