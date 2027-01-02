BEGIN;
DO $$ DECLARE oldname text; BEGIN SELECT conname INTO STRICT oldname FROM pg_constraint c WHERE conrelid='sales_order'::regclass AND contype='c' AND pg_get_constraintdef(c.oid) LIKE '%SMART_TEXT%' AND (SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM unnest(c.conkey) k JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k)=ARRAY['source','source_object_id','source_version']::text[]; EXECUTE format('ALTER TABLE sales_order DROP CONSTRAINT %I',oldname); END $$;
ALTER TABLE sales_order ADD CONSTRAINT intake028_sales_order_type CHECK((source='MANUAL' AND source_object_id IS NULL AND source_version IS NULL) OR (source IN ('INTERNAL_PROXY','SMART_TEXT','DELIVERY_FILE','SMART_IMAGE') AND source_object_id IS NOT NULL AND source_version>0 AND source_version IS NOT NULL));
DO $$ DECLARE oldname text; BEGIN SELECT conname INTO STRICT oldname FROM pg_constraint c WHERE conrelid='delivery_order_source'::regclass AND contype='c' AND pg_get_constraintdef(c.oid) LIKE '%SMART_TEXT%' AND (SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM unnest(c.conkey) k JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k)=ARRAY['source_kind']::text[]; EXECUTE format('ALTER TABLE delivery_order_source DROP CONSTRAINT %I',oldname); END $$;
ALTER TABLE delivery_order_source ADD CONSTRAINT intake028_delivery_order_source_type CHECK(source_kind IN('INTERNAL_PROXY','SMART_TEXT','DELIVERY_FILE','SMART_IMAGE'));
DO $$ DECLARE oldname text; BEGIN SELECT conname INTO STRICT oldname FROM pg_constraint c WHERE conrelid='feature_flag_request'::regclass AND contype='c' AND pg_get_constraintdef(c.oid) LIKE '%smart.aiIntake%' AND (SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM unnest(c.conkey) k JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k)=ARRAY['feature_key','state']::text[]; EXECUTE format('ALTER TABLE feature_flag_request DROP CONSTRAINT %I',oldname); END $$;
ALTER TABLE feature_flag_request ADD CONSTRAINT intake028_feature_flag_request_type CHECK(state='DISABLED' OR (state='ENABLED' AND feature_key IN('delivery.prices','delivery.orders','smart.aiIntake','delivery.fileImport','smart.imageIntake')));
DO $$ DECLARE oldname text; BEGIN SELECT conname INTO STRICT oldname FROM pg_constraint c WHERE conrelid='feature_flag_revision'::regclass AND contype='c' AND pg_get_constraintdef(c.oid) LIKE '%smart.aiIntake%' AND (SELECT array_agg(a.attname::text ORDER BY a.attname::text) FROM unnest(c.conkey) k JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k)=ARRAY['feature_key','state']::text[]; EXECUTE format('ALTER TABLE feature_flag_revision DROP CONSTRAINT %I',oldname); END $$;
ALTER TABLE feature_flag_revision ADD CONSTRAINT intake028_feature_flag_revision_type CHECK(state='DISABLED' OR (state='ENABLED' AND feature_key IN('delivery.prices','delivery.orders','smart.aiIntake','delivery.fileImport','smart.imageIntake')));
DROP TRIGGER fc_catalog_insert ON feature_catalog;
INSERT INTO feature_catalog(key,zone,status,prerequisites_json) VALUES
 ('delivery.fileImport','delivery','NOT_IMPLEMENTED','{"featureKeys":["delivery.orders","delivery.prices"],"capabilityLabels":["intake.private-original","intake.human-confirm"]}'),
 ('smart.imageIntake','smart','NOT_IMPLEMENTED','{"featureKeys":["smart.aiIntake","delivery.orders","delivery.prices"],"capabilityLabels":["intake.private-original","intake.local-image","intake.human-confirm"]}');
CREATE TRIGGER fc_catalog_insert BEFORE INSERT ON feature_catalog FOR EACH ROW EXECUTE FUNCTION fc_catalog_insert();

-- No enablement or example data. The original and review are scoped to the operator, never public attachments.
CREATE TABLE intake_origin(
 org_id TEXT NOT NULL,project_id TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('DELIVERY_FILE','SMART_IMAGE')),
 id TEXT NOT NULL,warehouse_id TEXT NOT NULL,customer_id TEXT NOT NULL,actor_id TEXT NOT NULL,namespace TEXT,external_ref TEXT,
 CHECK((namespace IS NULL AND external_ref IS NULL) OR (kind='DELIVERY_FILE' AND namespace IS NOT NULL AND external_ref IS NOT NULL AND length(namespace) BETWEEN 1 AND 80 AND length(external_ref) BETWEEN 1 AND 120)),
 PRIMARY KEY(org_id,project_id,kind,id),CONSTRAINT intake_origin_external_identity UNIQUE(org_id,project_id,kind,namespace,external_ref),
 FOREIGN KEY(org_id,project_id,warehouse_id) REFERENCES project_warehouse(org_id,project_id,warehouse_id),
 FOREIGN KEY(org_id,project_id,customer_id) REFERENCES project_customer(org_id,project_id,customer_id),
 FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id));
CREATE TABLE intake_capture(
 org_id TEXT NOT NULL,project_id TEXT NOT NULL,kind TEXT NOT NULL,id TEXT NOT NULL,version BIGINT NOT NULL CHECK(version>0),
 request_id TEXT NOT NULL,command_digest TEXT NOT NULL CHECK(length(command_digest)=64),content_digest TEXT NOT NULL CHECK(length(content_digest)=64),
 original_b64 TEXT NOT NULL CHECK(length(original_b64) BETWEEN 4 AND 5592408),media_type TEXT NOT NULL CHECK(media_type IN('text/csv','image/png','image/jpeg')),
 candidate_json TEXT NOT NULL,mapping_version TEXT NOT NULL,created_ms BIGINT NOT NULL,
 PRIMARY KEY(org_id,project_id,kind,id,version),CONSTRAINT intake_capture_request_key UNIQUE(org_id,project_id,kind,request_id),
 FOREIGN KEY(org_id,project_id,kind,id) REFERENCES intake_origin(org_id,project_id,kind,id));
CREATE TABLE intake_review(
 org_id TEXT NOT NULL,project_id TEXT NOT NULL,kind TEXT NOT NULL,id TEXT NOT NULL,version BIGINT NOT NULL,
 fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64),plan_digest TEXT NOT NULL CHECK(length(plan_digest)=64),decision_json TEXT NOT NULL,actor_id TEXT NOT NULL,created_ms BIGINT NOT NULL,
 PRIMARY KEY(org_id,project_id,kind,id,version,fingerprint),FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id),
 FOREIGN KEY(org_id,project_id,kind,id,version) REFERENCES intake_capture(org_id,project_id,kind,id,version));
CREATE UNIQUE INDEX intake_one_order_per_object ON delivery_order_source(org_id,project_id,source_kind,source_object_id) WHERE source_kind IN ('DELIVERY_FILE','SMART_IMAGE');

CREATE TRIGGER intake_origin_immutable BEFORE UPDATE OR DELETE ON intake_origin FOR EACH ROW EXECUTE FUNCTION ds_reject_change_024();
CREATE TRIGGER intake_capture_immutable BEFORE UPDATE OR DELETE ON intake_capture FOR EACH ROW EXECUTE FUNCTION ds_reject_change_024();
CREATE TRIGGER intake_review_immutable BEFORE UPDATE OR DELETE ON intake_review FOR EACH ROW EXECUTE FUNCTION ds_reject_change_024();
CREATE FUNCTION intake028_check() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.source_kind IN('DELIVERY_FILE','SMART_IMAGE') AND NOT EXISTS(
 SELECT 1 FROM intake_review r JOIN intake_origin i USING(org_id,project_id,kind,id)
 WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.kind=NEW.source_kind AND r.id=NEW.source_object_id AND r.version=NEW.source_version AND r.fingerprint=NEW.fingerprint
 AND r.actor_id=NEW.actor_id AND i.actor_id=NEW.actor_id AND i.warehouse_id=NEW.warehouse_id AND i.customer_id=NEW.customer_id
 AND r.version=(SELECT MAX(c.version) FROM intake_capture c WHERE c.org_id=r.org_id AND c.project_id=r.project_id AND c.kind=r.kind AND c.id=r.id)) THEN RAISE EXCEPTION 'intake review required'; END IF; RETURN NEW; END $$;
CREATE TRIGGER intake028_source BEFORE INSERT ON delivery_order_source FOR EACH ROW EXECUTE FUNCTION intake028_check();
COMMIT;
