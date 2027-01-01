-- Private candidate; register only on the frozen 02300 parent. No demo or live customer seed.
BEGIN;
-- Text-only; no OCR/upload provider route. Human-reviewed inputs never generate postings or tax invoices.
CREATE TABLE ai_intake_job (
 org_id TEXT NOT NULL,project_id TEXT NOT NULL,id TEXT NOT NULL CHECK(id ~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'),version BIGINT NOT NULL CHECK(version>0),
 warehouse_id TEXT NOT NULL,customer_id TEXT NOT NULL,maker_id TEXT NOT NULL,source_text TEXT NOT NULL,
 source_sha TEXT NOT NULL CHECK(source_sha ~ '^[a-f0-9]{64}$'),request_id TEXT NOT NULL CHECK(request_id ~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'),
 created_ms BIGINT NOT NULL CHECK(created_ms>0),CHECK(octet_length(source_text) BETWEEN 1 AND 32768),
 PRIMARY KEY(org_id,project_id,id,version),UNIQUE(org_id,project_id,maker_id,request_id),
 FOREIGN KEY(org_id,project_id,warehouse_id) REFERENCES project_warehouse(org_id,project_id,warehouse_id) ON UPDATE RESTRICT ON DELETE RESTRICT,FOREIGN KEY(org_id,project_id,customer_id) REFERENCES project_customer(org_id,project_id,customer_id) ON UPDATE RESTRICT ON DELETE RESTRICT,FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE TABLE ai_intake_line (
 org_id TEXT NOT NULL,project_id TEXT NOT NULL,job_id TEXT NOT NULL,job_version BIGINT NOT NULL,
 position INTEGER NOT NULL CHECK(position>0),line_kind TEXT NOT NULL CHECK(line_kind IN('BLANK','CUSTOMER_HINT','PROJECT_HINT','ITEM_HINT','DELIVERY_HINT','TOTAL_HINT','MANUAL')),
 PRIMARY KEY(org_id,project_id,job_id,job_version,position),FOREIGN KEY(org_id,project_id,job_id,job_version) REFERENCES ai_intake_job(org_id,project_id,id,version) ON UPDATE RESTRICT ON DELETE RESTRICT
);
-- Independent alias stewardship: each accepted mapping references another OWNER's separate decision.
CREATE TABLE smart_alias_request (
 org_id TEXT NOT NULL,project_id TEXT NOT NULL,id TEXT NOT NULL,alias_id TEXT NOT NULL,expected_version BIGINT NOT NULL CHECK(expected_version>=0),
 kind TEXT NOT NULL CHECK(kind IN('CUSTOMER','SKU_UNIT')),customer_id TEXT NOT NULL,normalized_label TEXT NOT NULL CHECK(length(normalized_label) BETWEEN 1 AND 120),
 sku_id TEXT,unit_id TEXT,unit_version BIGINT,unit_label TEXT,target_status TEXT NOT NULL CHECK(target_status IN('ACTIVE','INACTIVE')),
 maker_id TEXT NOT NULL,idem_id TEXT NOT NULL,created_ms BIGINT NOT NULL,
 CHECK((kind='CUSTOMER' AND sku_id IS NULL AND unit_id IS NULL AND unit_version IS NULL AND unit_label IS NULL) OR
       (kind='SKU_UNIT' AND sku_id IS NOT NULL AND unit_id IS NOT NULL AND unit_version IS NOT NULL AND unit_version>0 AND unit_label IS NOT NULL AND length(unit_label) BETWEEN 1 AND 80)),
 PRIMARY KEY(org_id,project_id,id),UNIQUE(org_id,project_id,id,maker_id),UNIQUE(org_id,project_id,maker_id,idem_id),
 FOREIGN KEY(org_id,project_id,customer_id) REFERENCES project_customer(org_id,project_id,customer_id), FOREIGN KEY(org_id,project_id,sku_id) REFERENCES project_sku(org_id,project_id,sku_id),
 FOREIGN KEY(org_id,sku_id,unit_id,unit_version) REFERENCES sku_unit_version(org_id,sku_id,unit_id,version),
 FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id)
);
CREATE INDEX smart_alias_requests_by_object ON smart_alias_request(org_id,project_id,alias_id,expected_version);
CREATE TABLE smart_alias_decision (
 org_id TEXT NOT NULL,project_id TEXT NOT NULL,request_id TEXT NOT NULL,maker_id TEXT NOT NULL,reviewer_id TEXT NOT NULL,idem_id TEXT NOT NULL,
 decision TEXT NOT NULL CHECK(decision IN('APPROVED','REJECTED')),decided_ms BIGINT NOT NULL, CHECK(maker_id<>reviewer_id),
 PRIMARY KEY(org_id,project_id,request_id),UNIQUE(org_id,project_id,reviewer_id,idem_id),
 FOREIGN KEY(org_id,project_id,request_id,maker_id) REFERENCES smart_alias_request(org_id,project_id,id,maker_id),FOREIGN KEY(org_id,reviewer_id) REFERENCES app_user(org_id,id)
);
CREATE TRIGGER smart_alias_request_immutable BEFORE UPDATE OR DELETE ON smart_alias_request FOR EACH ROW EXECUTE FUNCTION ds_reject_change_024();
CREATE TRIGGER smart_alias_decision_immutable BEFORE UPDATE OR DELETE ON smart_alias_decision FOR EACH ROW EXECUTE FUNCTION ds_reject_change_024();
CREATE TABLE customer_alias (
 org_id TEXT NOT NULL,project_id TEXT NOT NULL,id TEXT NOT NULL CHECK(id ~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'),version BIGINT NOT NULL CHECK(version>0),
 customer_id TEXT NOT NULL,normalized_label TEXT NOT NULL CHECK(length(normalized_label) BETWEEN 1 AND 120),

 maker_id TEXT NOT NULL,reviewer_id TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN('ACTIVE','INACTIVE')),
 CHECK(maker_id<>reviewer_id),PRIMARY KEY(org_id,project_id,id,version),FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT,FOREIGN KEY(org_id,reviewer_id) REFERENCES app_user(org_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT,

 FOREIGN KEY(org_id,project_id,customer_id) REFERENCES project_customer(org_id,project_id,customer_id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE FUNCTION customer_alias_must_be_approved() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NOT EXISTS(SELECT 1 FROM smart_alias_request r JOIN smart_alias_decision d ON d.org_id=r.org_id AND d.project_id=r.project_id AND d.request_id=r.id
 WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.alias_id=NEW.id AND r.expected_version=NEW.version-1 AND r.customer_id=NEW.customer_id
 AND r.normalized_label=NEW.normalized_label AND r.target_status=NEW.status AND r.maker_id=NEW.maker_id AND d.reviewer_id=NEW.reviewer_id AND d.decision='APPROVED' AND r.kind='CUSTOMER') THEN RAISE EXCEPTION 'alias not approved'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER customer_alias_must_be_approved BEFORE INSERT ON customer_alias FOR EACH ROW EXECUTE FUNCTION customer_alias_must_be_approved();
CREATE INDEX customer_alias_target ON customer_alias(org_id,project_id,customer_id,normalized_label);
CREATE TABLE sku_alias (
 org_id TEXT NOT NULL,project_id TEXT NOT NULL,id TEXT NOT NULL CHECK(id ~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'),version BIGINT NOT NULL CHECK(version>0),
 customer_id TEXT NOT NULL,normalized_label TEXT NOT NULL CHECK(length(normalized_label) BETWEEN 1 AND 120),
 sku_id TEXT NOT NULL,unit_id TEXT NOT NULL,unit_version BIGINT NOT NULL CHECK(unit_version>0),
 unit_label TEXT NOT NULL CHECK(length(unit_label) BETWEEN 1 AND 80),
 maker_id TEXT NOT NULL,reviewer_id TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN('ACTIVE','INACTIVE')),
 CHECK(maker_id<>reviewer_id),PRIMARY KEY(org_id,project_id,id,version),FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT,FOREIGN KEY(org_id,reviewer_id) REFERENCES app_user(org_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT,
 FOREIGN KEY(org_id,project_id,sku_id) REFERENCES project_sku(org_id,project_id,sku_id) ON UPDATE RESTRICT ON DELETE RESTRICT,FOREIGN KEY(org_id,sku_id,unit_id,unit_version) REFERENCES sku_unit_version(org_id,sku_id,unit_id,version) ON UPDATE RESTRICT ON DELETE RESTRICT,
 FOREIGN KEY(org_id,project_id,customer_id) REFERENCES project_customer(org_id,project_id,customer_id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE FUNCTION sku_alias_must_be_approved() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NOT EXISTS(SELECT 1 FROM smart_alias_request r JOIN smart_alias_decision d ON d.org_id=r.org_id AND d.project_id=r.project_id AND d.request_id=r.id
 WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.alias_id=NEW.id AND r.expected_version=NEW.version-1 AND r.customer_id=NEW.customer_id
 AND r.normalized_label=NEW.normalized_label AND r.target_status=NEW.status AND r.maker_id=NEW.maker_id AND d.reviewer_id=NEW.reviewer_id AND d.decision='APPROVED' AND r.kind='SKU_UNIT' AND r.sku_id=NEW.sku_id AND r.unit_id=NEW.unit_id AND r.unit_version=NEW.unit_version AND r.unit_label=NEW.unit_label) THEN RAISE EXCEPTION 'alias not approved'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER sku_alias_must_be_approved BEFORE INSERT ON sku_alias FOR EACH ROW EXECUTE FUNCTION sku_alias_must_be_approved();
CREATE INDEX sku_alias_target ON sku_alias(org_id,project_id,customer_id,normalized_label);
CREATE TABLE ai_intake_review_line (
 org_id TEXT NOT NULL,project_id TEXT NOT NULL,job_id TEXT NOT NULL,job_version BIGINT NOT NULL,position INTEGER NOT NULL,
 decision TEXT NOT NULL CHECK(decision IN('KEEP','DROP','NOTE')),line_ref TEXT,reason TEXT NOT NULL CHECK(length(reason) BETWEEN 1 AND 256),
 alias_id TEXT,alias_version BIGINT,confirmed_customer_id TEXT,system_gross_cents BIGINT,observed_gross_cents BIGINT,
 CHECK(confirmed_customer_id IS NULL OR (decision='NOTE' AND alias_id IS NULL)),
 CHECK((alias_id IS NULL AND alias_version IS NULL) OR (alias_id IS NOT NULL AND alias_version IS NOT NULL AND alias_version>0)),
 CHECK((decision='KEEP' AND line_ref IS NOT NULL AND system_gross_cents IS NOT NULL AND system_gross_cents>0) OR
       (decision<>'KEEP' AND line_ref IS NULL AND system_gross_cents IS NULL)),
 PRIMARY KEY(org_id,project_id,job_id,job_version,position),UNIQUE(org_id,project_id,job_id,job_version,line_ref),
 FOREIGN KEY(org_id,project_id,job_id,job_version,position) REFERENCES ai_intake_line(org_id,project_id,job_id,job_version,position)
);
CREATE TABLE ai_intake_confirmation (
 org_id TEXT NOT NULL,project_id TEXT NOT NULL,job_id TEXT NOT NULL,job_version BIGINT NOT NULL,source_kind TEXT NOT NULL CHECK(source_kind='SMART_TEXT'),
 reviewer_id TEXT NOT NULL,command_digest TEXT NOT NULL CHECK(length(command_digest)=64),fingerprint TEXT NOT NULL CHECK(fingerprint ~ '^[a-f0-9]{64}$'),confirmed_ms BIGINT NOT NULL CHECK(confirmed_ms>0),
 PRIMARY KEY(org_id,project_id,job_id,job_version),FOREIGN KEY(org_id,project_id,job_id,job_version) REFERENCES ai_intake_job(org_id,project_id,id,version) ON UPDATE RESTRICT ON DELETE RESTRICT,
 FOREIGN KEY(org_id,project_id,source_kind,job_id,job_version) REFERENCES delivery_order_source(org_id,project_id,source_kind,source_object_id,source_version) DEFERRABLE INITIALLY DEFERRED,FOREIGN KEY(org_id,reviewer_id) REFERENCES app_user(org_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE TRIGGER ai_intake_review_line_immutable BEFORE UPDATE OR DELETE ON ai_intake_review_line FOR EACH ROW EXECUTE FUNCTION ds_reject_change_024();
CREATE TRIGGER ai_intake_job_immutable BEFORE UPDATE OR DELETE ON ai_intake_job FOR EACH ROW EXECUTE FUNCTION ds_reject_change_024();
CREATE TRIGGER ai_intake_line_immutable BEFORE UPDATE OR DELETE ON ai_intake_line FOR EACH ROW EXECUTE FUNCTION ds_reject_change_024();
CREATE TRIGGER customer_alias_immutable BEFORE UPDATE OR DELETE ON customer_alias FOR EACH ROW EXECUTE FUNCTION ds_reject_change_024();
CREATE TRIGGER sku_alias_immutable BEFORE UPDATE OR DELETE ON sku_alias FOR EACH ROW EXECUTE FUNCTION ds_reject_change_024();
CREATE TRIGGER ai_intake_confirmation_immutable BEFORE UPDATE OR DELETE ON ai_intake_confirmation FOR EACH ROW EXECUTE FUNCTION ds_reject_change_024();
ALTER TABLE sales_order DROP CONSTRAINT ds_smart_not_installed;
CREATE FUNCTION ds_check_text_source_025() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.source_kind='SMART_TEXT' AND NOT EXISTS(SELECT 1 FROM ai_intake_job j JOIN ai_intake_confirmation c ON c.org_id=j.org_id AND c.project_id=j.project_id AND c.job_id=j.id AND c.job_version=j.version AND c.reviewer_id=NEW.actor_id AND c.fingerprint=NEW.fingerprint WHERE j.org_id=NEW.org_id AND j.project_id=NEW.project_id AND j.id=NEW.source_object_id
 AND j.version=NEW.source_version AND j.warehouse_id=NEW.warehouse_id AND j.customer_id=NEW.customer_id) THEN RAISE EXCEPTION 'missing text source'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER ds_smart_source_025 BEFORE INSERT ON delivery_order_source FOR EACH ROW EXECUTE FUNCTION ds_check_text_source_025();
ALTER TABLE feature_flag_request DROP CONSTRAINT ds_feature_flag_request_smart_hold;
ALTER TABLE feature_flag_revision DROP CONSTRAINT ds_feature_flag_revision_smart_hold;
COMMIT;
