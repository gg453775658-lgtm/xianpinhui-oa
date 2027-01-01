-- Private candidate; register only on the frozen 02300 parent. No demo or live customer seed.
PRAGMA recursive_triggers=ON;
BEGIN;
-- Text-only; no OCR/upload provider route. Human-reviewed inputs never generate postings or tax invoices.
CREATE TABLE ai_intake_job (
 org_id TEXT NOT NULL,project_id TEXT NOT NULL,id TEXT NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(id,char(0))=0),version BIGINT NOT NULL CHECK(typeof(version)='integer' AND version>0),
 warehouse_id TEXT NOT NULL,customer_id TEXT NOT NULL,maker_id TEXT NOT NULL,source_text TEXT NOT NULL,
 source_sha TEXT NOT NULL CHECK(length(source_sha)=64 AND source_sha NOT GLOB '*[^0-9a-f]*' AND instr(source_sha,char(0))=0),request_id TEXT NOT NULL CHECK(length(request_id)=36 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(request_id,char(0))=0),
 created_ms BIGINT NOT NULL CHECK(typeof(created_ms)='integer' AND created_ms>0),CHECK(length(CAST(source_text AS BLOB)) BETWEEN 1 AND 32768),
 PRIMARY KEY(org_id,project_id,id,version),UNIQUE(org_id,project_id,maker_id,request_id),
 FOREIGN KEY(org_id,project_id,warehouse_id) REFERENCES project_warehouse(org_id,project_id,warehouse_id) ON UPDATE RESTRICT ON DELETE RESTRICT,FOREIGN KEY(org_id,project_id,customer_id) REFERENCES project_customer(org_id,project_id,customer_id) ON UPDATE RESTRICT ON DELETE RESTRICT,FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE TABLE ai_intake_line (
 org_id TEXT NOT NULL,project_id TEXT NOT NULL,job_id TEXT NOT NULL,job_version BIGINT NOT NULL,
 position INTEGER NOT NULL CHECK(typeof(position)='integer' AND position>0),line_kind TEXT NOT NULL CHECK(line_kind IN('BLANK','CUSTOMER_HINT','PROJECT_HINT','ITEM_HINT','DELIVERY_HINT','TOTAL_HINT','MANUAL')),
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
CREATE TRIGGER smart_alias_request_no_update BEFORE UPDATE ON smart_alias_request BEGIN SELECT RAISE(ABORT,'immutable alias history'); END;
CREATE TRIGGER smart_alias_request_no_delete BEFORE DELETE ON smart_alias_request BEGIN SELECT RAISE(ABORT,'immutable alias history'); END;
CREATE TRIGGER smart_alias_decision_no_update BEFORE UPDATE ON smart_alias_decision BEGIN SELECT RAISE(ABORT,'immutable alias history'); END;
CREATE TRIGGER smart_alias_decision_no_delete BEFORE DELETE ON smart_alias_decision BEGIN SELECT RAISE(ABORT,'immutable alias history'); END;
CREATE TABLE customer_alias (
 org_id TEXT NOT NULL,project_id TEXT NOT NULL,id TEXT NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(id,char(0))=0),version BIGINT NOT NULL CHECK(typeof(version)='integer' AND version>0),
 customer_id TEXT NOT NULL,normalized_label TEXT NOT NULL CHECK(length(normalized_label) BETWEEN 1 AND 120),

 maker_id TEXT NOT NULL,reviewer_id TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN('ACTIVE','INACTIVE')),
 CHECK(maker_id<>reviewer_id),PRIMARY KEY(org_id,project_id,id,version),FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT,FOREIGN KEY(org_id,reviewer_id) REFERENCES app_user(org_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT,

 FOREIGN KEY(org_id,project_id,customer_id) REFERENCES project_customer(org_id,project_id,customer_id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE TRIGGER customer_alias_must_be_approved BEFORE INSERT ON customer_alias WHEN NOT EXISTS(SELECT 1 FROM smart_alias_request r JOIN smart_alias_decision d ON d.org_id=r.org_id AND d.project_id=r.project_id AND d.request_id=r.id
 WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.alias_id=NEW.id AND r.expected_version=NEW.version-1 AND r.customer_id=NEW.customer_id
 AND r.normalized_label=NEW.normalized_label AND r.target_status=NEW.status AND r.maker_id=NEW.maker_id AND d.reviewer_id=NEW.reviewer_id AND d.decision='APPROVED' AND r.kind='CUSTOMER') BEGIN SELECT RAISE(ABORT,'alias not approved'); END;
CREATE INDEX customer_alias_target ON customer_alias(org_id,project_id,customer_id,normalized_label);
CREATE TABLE sku_alias (
 org_id TEXT NOT NULL,project_id TEXT NOT NULL,id TEXT NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(id,char(0))=0),version BIGINT NOT NULL CHECK(typeof(version)='integer' AND version>0),
 customer_id TEXT NOT NULL,normalized_label TEXT NOT NULL CHECK(length(normalized_label) BETWEEN 1 AND 120),
 sku_id TEXT NOT NULL,unit_id TEXT NOT NULL,unit_version BIGINT NOT NULL CHECK(typeof(unit_version)='integer' AND unit_version>0),
 unit_label TEXT NOT NULL CHECK(length(unit_label) BETWEEN 1 AND 80),
 maker_id TEXT NOT NULL,reviewer_id TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN('ACTIVE','INACTIVE')),
 CHECK(maker_id<>reviewer_id),PRIMARY KEY(org_id,project_id,id,version),FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT,FOREIGN KEY(org_id,reviewer_id) REFERENCES app_user(org_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT,
 FOREIGN KEY(org_id,project_id,sku_id) REFERENCES project_sku(org_id,project_id,sku_id) ON UPDATE RESTRICT ON DELETE RESTRICT,FOREIGN KEY(org_id,sku_id,unit_id,unit_version) REFERENCES sku_unit_version(org_id,sku_id,unit_id,version) ON UPDATE RESTRICT ON DELETE RESTRICT,
 FOREIGN KEY(org_id,project_id,customer_id) REFERENCES project_customer(org_id,project_id,customer_id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE TRIGGER sku_alias_must_be_approved BEFORE INSERT ON sku_alias WHEN NOT EXISTS(SELECT 1 FROM smart_alias_request r JOIN smart_alias_decision d ON d.org_id=r.org_id AND d.project_id=r.project_id AND d.request_id=r.id
 WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.alias_id=NEW.id AND r.expected_version=NEW.version-1 AND r.customer_id=NEW.customer_id
 AND r.normalized_label=NEW.normalized_label AND r.target_status=NEW.status AND r.maker_id=NEW.maker_id AND d.reviewer_id=NEW.reviewer_id AND d.decision='APPROVED' AND r.kind='SKU_UNIT' AND r.sku_id=NEW.sku_id AND r.unit_id=NEW.unit_id AND r.unit_version=NEW.unit_version AND r.unit_label=NEW.unit_label) BEGIN SELECT RAISE(ABORT,'alias not approved'); END;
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
 reviewer_id TEXT NOT NULL,command_digest TEXT NOT NULL CHECK(length(command_digest)=64),fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64 AND fingerprint NOT GLOB '*[^0-9a-f]*' AND instr(fingerprint,char(0))=0),confirmed_ms BIGINT NOT NULL CHECK(typeof(confirmed_ms)='integer' AND confirmed_ms>0),
 PRIMARY KEY(org_id,project_id,job_id,job_version),FOREIGN KEY(org_id,project_id,job_id,job_version) REFERENCES ai_intake_job(org_id,project_id,id,version) ON UPDATE RESTRICT ON DELETE RESTRICT,
 FOREIGN KEY(org_id,project_id,source_kind,job_id,job_version) REFERENCES delivery_order_source(org_id,project_id,source_kind,source_object_id,source_version) DEFERRABLE INITIALLY DEFERRED,FOREIGN KEY(org_id,reviewer_id) REFERENCES app_user(org_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE TRIGGER ai_intake_review_line_no_update BEFORE UPDATE ON ai_intake_review_line BEGIN SELECT RAISE(ABORT,'immutable text review'); END;
CREATE TRIGGER ai_intake_review_line_no_delete BEFORE DELETE ON ai_intake_review_line BEGIN SELECT RAISE(ABORT,'immutable text review'); END;
CREATE TRIGGER ai_intake_job_no_update BEFORE UPDATE ON ai_intake_job BEGIN SELECT RAISE(ABORT,'immutable history'); END;
CREATE TRIGGER ai_intake_job_no_delete BEFORE DELETE ON ai_intake_job BEGIN SELECT RAISE(ABORT,'immutable history'); END;
CREATE TRIGGER ai_intake_line_no_update BEFORE UPDATE ON ai_intake_line BEGIN SELECT RAISE(ABORT,'immutable history'); END;
CREATE TRIGGER ai_intake_line_no_delete BEFORE DELETE ON ai_intake_line BEGIN SELECT RAISE(ABORT,'immutable history'); END;
CREATE TRIGGER customer_alias_no_update BEFORE UPDATE ON customer_alias BEGIN SELECT RAISE(ABORT,'immutable history'); END;
CREATE TRIGGER customer_alias_no_delete BEFORE DELETE ON customer_alias BEGIN SELECT RAISE(ABORT,'immutable history'); END;
CREATE TRIGGER sku_alias_no_update BEFORE UPDATE ON sku_alias BEGIN SELECT RAISE(ABORT,'immutable history'); END;
CREATE TRIGGER sku_alias_no_delete BEFORE DELETE ON sku_alias BEGIN SELECT RAISE(ABORT,'immutable history'); END;
CREATE TRIGGER ai_intake_confirmation_no_update BEFORE UPDATE ON ai_intake_confirmation BEGIN SELECT RAISE(ABORT,'immutable history'); END;
CREATE TRIGGER ai_intake_confirmation_no_delete BEFORE DELETE ON ai_intake_confirmation BEGIN SELECT RAISE(ABORT,'immutable history'); END;
-- Remove the temporary denial only once a real, matching text source is required.
DROP TRIGGER ds_smart_not_installed;
CREATE TRIGGER ds_smart_source_025 BEFORE INSERT ON delivery_order_source WHEN NEW.source_kind='SMART_TEXT' AND NOT EXISTS(
 SELECT 1 FROM ai_intake_job j JOIN ai_intake_confirmation c ON c.org_id=j.org_id AND c.project_id=j.project_id AND c.job_id=j.id AND c.job_version=j.version AND c.reviewer_id=NEW.actor_id AND c.fingerprint=NEW.fingerprint WHERE j.org_id=NEW.org_id AND j.project_id=NEW.project_id AND j.id=NEW.source_object_id
 AND j.version=NEW.source_version AND j.warehouse_id=NEW.warehouse_id AND j.customer_id=NEW.customer_id)
 BEGIN SELECT RAISE(ABORT,'missing text source'); END;
DROP TRIGGER ds_feature_flag_request_smart_hold;
DROP TRIGGER ds_feature_flag_revision_smart_hold;
COMMIT;
