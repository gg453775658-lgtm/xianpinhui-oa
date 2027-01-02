PRAGMA foreign_keys=OFF; PRAGMA legacy_alter_table=ON; BEGIN IMMEDIATE;
CREATE TEMP TABLE intake_schema_guard(n INTEGER NOT NULL CHECK(n=0));
INSERT INTO intake_schema_guard SELECT count(*) FROM sqlite_schema WHERE tbl_name='sales_order' AND type IN('trigger','index') AND sql IS NOT NULL AND name NOT IN('so_company_project_idx','so_identity_insert','so_immutable_sales_order_delete','so_immutable_sales_order_update');
CREATE TABLE intake028_sales_order (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
 org_id TEXT NOT NULL, project_id TEXT NOT NULL, doc_type TEXT NOT NULL CHECK(doc_type='SALES_ORDER'),
 source TEXT NOT NULL CHECK(source IN ('MANUAL','INTERNAL_PROXY','SMART_TEXT','DELIVERY_FILE','SMART_IMAGE')), channel TEXT NOT NULL CHECK(channel IN ('WEB','MINI')),
 maker_id TEXT NOT NULL, initial_header_version INTEGER NOT NULL CHECK(initial_header_version=1),
 source_object_id TEXT, source_version BIGINT,
 CHECK((source='MANUAL' AND source_object_id IS NULL AND source_version IS NULL) OR
       (source<>'MANUAL' AND source_object_id IS NOT NULL AND typeof(source_version)='integer' AND source_version>0)),
 FOREIGN KEY(org_id,project_id,source,source_object_id,source_version,id)
 REFERENCES delivery_order_source(org_id,project_id,source_kind,source_object_id,source_version,header_id) DEFERRABLE INITIALLY DEFERRED,
 UNIQUE(org_id,project_id,id),
 FOREIGN KEY(org_id,project_id) REFERENCES project_profile(org_id,project_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(org_id,project_id,id,doc_type,maker_id) REFERENCES doc_header(org_id,project_id,id,doc_type,maker_id) DEFERRABLE INITIALLY DEFERRED,
 FOREIGN KEY(org_id,project_id,id,initial_header_version) REFERENCES sales_order_event(org_id,project_id,header_id,header_version) DEFERRABLE INITIALLY DEFERRED
);
INSERT INTO intake028_sales_order SELECT * FROM sales_order;
DROP TABLE sales_order;
ALTER TABLE intake028_sales_order RENAME TO sales_order;
CREATE INDEX so_company_project_idx ON sales_order(org_id,project_id,id);
CREATE TRIGGER so_identity_insert BEFORE INSERT ON sales_order WHEN EXISTS(SELECT 1 FROM doc_header h WHERE h.id=NEW.id) OR NOT EXISTS(SELECT 1 FROM project_profile p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.kind ='BUSINESS' AND p.status='ACTIVE') OR NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='SALESPERSON'
       JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='sales.create'
       JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id WHERE u.org_id=NEW.org_id AND u.id=NEW.maker_id AND u.enabled=1) OR EXISTS(SELECT 1 FROM sales_order p WHERE p.id=NEW.id)
BEGIN SELECT RAISE(ABORT,'Invalid sales plan invariant'); END;
CREATE TRIGGER so_immutable_sales_order_delete BEFORE DELETE ON sales_order WHEN TRUE
BEGIN SELECT RAISE(ABORT,'Invalid sales plan invariant'); END;
CREATE TRIGGER so_immutable_sales_order_update BEFORE UPDATE ON sales_order WHEN TRUE
BEGIN SELECT RAISE(ABORT,'Invalid sales plan invariant'); END;
INSERT INTO intake_schema_guard SELECT count(*) FROM sqlite_schema WHERE tbl_name='delivery_order_source' AND type IN('trigger','index') AND sql IS NOT NULL AND name NOT IN('delivery_order_source_no_delete','delivery_order_source_no_update','ds_binding_024','ds_proxy_source_024','ds_smart_source_025');
CREATE TABLE intake028_delivery_order_source (
 org_id TEXT NOT NULL,project_id TEXT NOT NULL,source_kind TEXT NOT NULL CHECK(source_kind IN('INTERNAL_PROXY','SMART_TEXT','DELIVERY_FILE','SMART_IMAGE')),
 source_object_id TEXT NOT NULL CHECK(length(source_object_id)=36 AND substr(source_object_id,9,1)='-' AND substr(source_object_id,14,1)='-' AND substr(source_object_id,19,1)='-' AND substr(source_object_id,24,1)='-' AND length(replace(source_object_id,'-',''))=32 AND replace(source_object_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(source_object_id,char(0))=0),source_version BIGINT NOT NULL CHECK(typeof(source_version)='integer' AND source_version>0),
 header_id TEXT NOT NULL,actor_id TEXT NOT NULL,warehouse_id TEXT NOT NULL,customer_id TEXT NOT NULL,
 fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64 AND fingerprint NOT GLOB '*[^0-9a-f]*' AND instr(fingerprint,char(0))=0),created_ms BIGINT NOT NULL CHECK(typeof(created_ms)='integer' AND created_ms>0),
 PRIMARY KEY(org_id,project_id,source_kind,source_object_id,source_version),UNIQUE(org_id,project_id,source_kind,source_object_id,source_version,header_id),UNIQUE(org_id,project_id,header_id),
 FOREIGN KEY(org_id,project_id,header_id) REFERENCES sales_order(org_id,project_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT,FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT,
 FOREIGN KEY(org_id,project_id,warehouse_id) REFERENCES project_warehouse(org_id,project_id,warehouse_id) ON UPDATE RESTRICT ON DELETE RESTRICT,FOREIGN KEY(org_id,project_id,customer_id) REFERENCES project_customer(org_id,project_id,customer_id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
INSERT INTO intake028_delivery_order_source SELECT * FROM delivery_order_source;
DROP TABLE delivery_order_source;
ALTER TABLE intake028_delivery_order_source RENAME TO delivery_order_source;
CREATE TRIGGER delivery_order_source_no_delete BEFORE DELETE ON delivery_order_source BEGIN SELECT RAISE(ABORT,'immutable history'); END;
CREATE TRIGGER delivery_order_source_no_update BEFORE UPDATE ON delivery_order_source BEGIN SELECT RAISE(ABORT,'immutable history'); END;
CREATE TRIGGER ds_binding_024 BEFORE INSERT ON delivery_order_source WHEN NOT EXISTS(
 SELECT 1 FROM sales_order s JOIN sales_order_revision r ON r.org_id=s.org_id AND r.project_id=s.project_id AND r.header_id=s.id AND r.content_version=1
 WHERE s.id=NEW.header_id AND s.org_id=NEW.org_id AND s.project_id=NEW.project_id AND s.source=NEW.source_kind
 AND s.source_object_id=NEW.source_object_id AND s.source_version=NEW.source_version AND s.maker_id=NEW.actor_id
 AND r.warehouse_id=NEW.warehouse_id AND r.customer_id=NEW.customer_id)
 BEGIN SELECT RAISE(ABORT,'source scope mismatch'); END;
CREATE TRIGGER ds_proxy_source_024 BEFORE INSERT ON delivery_order_source WHEN NEW.source_kind='INTERNAL_PROXY' AND NOT EXISTS(SELECT 1 FROM delivery_proxy_intent i WHERE i.org_id=NEW.org_id AND i.project_id=NEW.project_id AND i.id=NEW.source_object_id
 AND i.actor_id=NEW.actor_id AND i.warehouse_id=NEW.warehouse_id AND i.customer_id=NEW.customer_id AND i.plan_digest=NEW.fingerprint AND NEW.source_version=1) BEGIN SELECT RAISE(ABORT,'invalid proxy source'); END;
CREATE TRIGGER ds_smart_source_025 BEFORE INSERT ON delivery_order_source WHEN NEW.source_kind='SMART_TEXT' AND NOT EXISTS(
 SELECT 1 FROM ai_intake_job j JOIN ai_intake_confirmation c ON c.org_id=j.org_id AND c.project_id=j.project_id AND c.job_id=j.id AND c.job_version=j.version AND c.reviewer_id=NEW.actor_id AND c.fingerprint=NEW.fingerprint WHERE j.org_id=NEW.org_id AND j.project_id=NEW.project_id AND j.id=NEW.source_object_id
 AND j.version=NEW.source_version AND j.warehouse_id=NEW.warehouse_id AND j.customer_id=NEW.customer_id)
 BEGIN SELECT RAISE(ABORT,'missing text source'); END;
INSERT INTO intake_schema_guard SELECT count(*) FROM sqlite_schema WHERE tbl_name='feature_flag_request' AND type IN('trigger','index') AND sql IS NOT NULL AND name NOT IN('fc_f_request_no_delete','fc_f_request_no_update','fc_request_insert');
CREATE TABLE intake028_feature_flag_request (
 id TEXT NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
 org_id TEXT NOT NULL,
 feature_key TEXT NOT NULL,
 expected_version BIGINT NOT NULL CHECK(typeof(expected_version)='integer'),
 state TEXT NOT NULL,
 maker_id TEXT NOT NULL,
 created_ms BIGINT NOT NULL CHECK(typeof(created_ms)='integer'),
 role_count INTEGER NOT NULL CHECK(typeof(role_count)='integer'),
 request_operation TEXT NOT NULL,
 event_id TEXT NOT NULL CHECK(length(event_id)=36 AND substr(event_id,9,1)='-' AND substr(event_id,14,1)='-' AND substr(event_id,19,1)='-' AND substr(event_id,24,1)='-' AND length(replace(event_id,'-',''))=32 AND replace(event_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 CONSTRAINT fc_f_request_pk PRIMARY KEY(id),
 CONSTRAINT fc_req_scope_uk UNIQUE(org_id,feature_key,id),
 CONSTRAINT fc_req_maker_uk UNIQUE(org_id,feature_key,id,expected_version,maker_id),
 CHECK(state='DISABLED' OR (state='ENABLED' AND feature_key IN('delivery.prices','delivery.orders','smart.aiIntake','delivery.fileImport','smart.imageIntake'))),
 CHECK(request_operation='REQUESTED'),
 CHECK(role_count BETWEEN 0 AND 6),
 CHECK(expected_version BETWEEN 0 AND 9223372036854775806),
 CHECK(created_ms BETWEEN 0 AND 8640000000000000),
 CONSTRAINT fc_req_org_fk FOREIGN KEY(org_id) REFERENCES organization(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT fc_req_catalog_fk FOREIGN KEY(feature_key) REFERENCES feature_catalog(key) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT fc_req_maker_fk FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT fc_req_event_fk FOREIGN KEY(org_id,feature_key,id,maker_id,request_operation,event_id) REFERENCES feature_config_event(org_id,feature_key,request_id,actor_id,operation,id) DEFERRABLE INITIALLY DEFERRED
);
INSERT INTO intake028_feature_flag_request SELECT * FROM feature_flag_request;
DROP TABLE feature_flag_request;
ALTER TABLE intake028_feature_flag_request RENAME TO feature_flag_request;
CREATE TRIGGER fc_f_request_no_delete BEFORE DELETE ON feature_flag_request WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid feature configuration invariant'); END;
CREATE TRIGGER fc_f_request_no_update BEFORE UPDATE ON feature_flag_request WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid feature configuration invariant'); END;
CREATE TRIGGER fc_request_insert BEFORE INSERT ON feature_flag_request WHEN EXISTS(SELECT 1 FROM feature_flag_request x WHERE x.id=NEW.id) OR EXISTS(SELECT 1 FROM feature_flag_request x WHERE x.org_id=NEW.org_id AND x.feature_key=NEW.feature_key AND x.id=NEW.id) OR EXISTS(SELECT 1 FROM feature_flag_request x WHERE x.org_id=NEW.org_id AND x.feature_key=NEW.feature_key AND x.id=NEW.id AND x.expected_version=NEW.expected_version AND x.maker_id=NEW.maker_id) OR NOT (EXISTS(SELECT 1 FROM feature_catalog WHERE key=NEW.feature_key AND status='NOT_IMPLEMENTED')) OR NOT (EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='OWNER' JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='feature.config.request' WHERE u.org_id=NEW.org_id AND u.id=NEW.maker_id AND u.enabled=1)) OR NEW.expected_version<>(SELECT COALESCE(MAX(version),0) FROM feature_flag WHERE org_id=NEW.org_id AND feature_key=NEW.feature_key) OR (SELECT COUNT(*) FROM feature_flag_request_role WHERE org_id=NEW.org_id AND feature_key=NEW.feature_key AND request_id=NEW.id)<>NEW.role_count OR (NEW.expected_version>0 AND (SELECT v.state FROM feature_flag h JOIN feature_flag_revision v ON v.org_id=h.org_id AND v.feature_key=h.feature_key AND v.version=h.version WHERE h.org_id=NEW.org_id AND h.feature_key=NEW.feature_key)=NEW.state AND ((SELECT COUNT(*) FROM (SELECT previous_role.role_code FROM feature_flag h JOIN feature_flag_revision v ON v.org_id=h.org_id AND v.feature_key=h.feature_key AND v.version=h.version JOIN feature_flag_request_role previous_role ON previous_role.org_id=v.org_id AND previous_role.feature_key=v.feature_key AND previous_role.request_id=v.request_id WHERE h.org_id=NEW.org_id AND h.feature_key=NEW.feature_key) p)=NEW.role_count AND NOT EXISTS(SELECT r.role_code FROM feature_flag_request_role r WHERE r.org_id=NEW.org_id AND r.feature_key=NEW.feature_key AND r.request_id=NEW.id EXCEPT SELECT previous_role.role_code FROM feature_flag h JOIN feature_flag_revision v ON v.org_id=h.org_id AND v.feature_key=h.feature_key AND v.version=h.version JOIN feature_flag_request_role previous_role ON previous_role.org_id=v.org_id AND previous_role.feature_key=v.feature_key AND previous_role.request_id=v.request_id WHERE h.org_id=NEW.org_id AND h.feature_key=NEW.feature_key))) BEGIN SELECT RAISE(ABORT,'Invalid feature configuration invariant'); END;
INSERT INTO intake_schema_guard SELECT count(*) FROM sqlite_schema WHERE tbl_name='feature_flag_revision' AND type IN('trigger','index') AND sql IS NOT NULL AND name NOT IN('ds_feature_state_match_024','fc_advance','fc_f_revision_no_delete','fc_f_revision_no_update','fc_revision_insert');
CREATE TABLE intake028_feature_flag_revision (
 org_id TEXT NOT NULL,
 feature_key TEXT NOT NULL,
 version BIGINT NOT NULL CHECK(typeof(version)='integer'),
 request_id TEXT NOT NULL CHECK(length(request_id)=36 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 decision_id TEXT NOT NULL CHECK(length(decision_id)=36 AND substr(decision_id,9,1)='-' AND substr(decision_id,14,1)='-' AND substr(decision_id,19,1)='-' AND substr(decision_id,24,1)='-' AND length(replace(decision_id,'-',''))=32 AND replace(decision_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 state TEXT NOT NULL,
 CONSTRAINT fc_f_revision_pk PRIMARY KEY(org_id,feature_key,version),
 CONSTRAINT fc_rev_dec_uk UNIQUE(org_id,feature_key,version,request_id,decision_id),
 CHECK(state='DISABLED' OR (state='ENABLED' AND feature_key IN('delivery.prices','delivery.orders','smart.aiIntake','delivery.fileImport','smart.imageIntake'))),
 CHECK(version>=1),
 CONSTRAINT fc_rev_dec_fk FOREIGN KEY(org_id,feature_key,request_id,decision_id,version) REFERENCES feature_flag_decision(org_id,feature_key,request_id,id,result_version) ON DELETE RESTRICT ON UPDATE RESTRICT
);
INSERT INTO intake028_feature_flag_revision SELECT * FROM feature_flag_revision;
DROP TABLE feature_flag_revision;
ALTER TABLE intake028_feature_flag_revision RENAME TO feature_flag_revision;
CREATE TRIGGER ds_feature_state_match_024 BEFORE INSERT ON feature_flag_revision WHEN NOT EXISTS(SELECT 1 FROM feature_flag_request r WHERE r.org_id=NEW.org_id AND r.feature_key=NEW.feature_key AND r.id=NEW.request_id AND r.state=NEW.state) BEGIN SELECT RAISE(ABORT,'unapproved state'); END;
CREATE TRIGGER fc_advance AFTER INSERT ON feature_flag_revision BEGIN UPDATE feature_flag SET version=NEW.version WHERE org_id=NEW.org_id AND feature_key=NEW.feature_key; INSERT INTO feature_flag(org_id,feature_key,version) SELECT NEW.org_id,NEW.feature_key,NEW.version WHERE NOT EXISTS(SELECT 1 FROM feature_flag WHERE org_id=NEW.org_id AND feature_key=NEW.feature_key); END;
CREATE TRIGGER fc_f_revision_no_delete BEFORE DELETE ON feature_flag_revision WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid feature configuration invariant'); END;
CREATE TRIGGER fc_f_revision_no_update BEFORE UPDATE ON feature_flag_revision WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid feature configuration invariant'); END;
CREATE TRIGGER fc_revision_insert BEFORE INSERT ON feature_flag_revision WHEN EXISTS(SELECT 1 FROM feature_flag_revision x WHERE x.org_id=NEW.org_id AND x.feature_key=NEW.feature_key AND x.version=NEW.version) OR EXISTS(SELECT 1 FROM feature_flag_revision x WHERE x.org_id=NEW.org_id AND x.feature_key=NEW.feature_key AND x.version=NEW.version AND x.request_id=NEW.request_id AND x.decision_id=NEW.decision_id) OR (SELECT COALESCE(MAX(version),0) FROM feature_flag WHERE org_id=NEW.org_id AND feature_key=NEW.feature_key)>=9223372036854775807 OR NEW.version<>(SELECT COALESCE(MAX(version),0) FROM feature_flag WHERE org_id=NEW.org_id AND feature_key=NEW.feature_key)+1 OR NOT EXISTS(SELECT 1 FROM feature_flag_decision d WHERE d.org_id=NEW.org_id AND d.feature_key=NEW.feature_key AND d.request_id=NEW.request_id AND d.id=NEW.decision_id AND d.operation='APPROVED' AND d.result_version=NEW.version) BEGIN SELECT RAISE(ABORT,'Invalid feature configuration invariant'); END;
DROP TRIGGER fc_catalog_insert;
INSERT INTO feature_catalog(key,zone,status,prerequisites_json) VALUES
 ('delivery.fileImport','delivery','NOT_IMPLEMENTED','{"featureKeys":["delivery.orders","delivery.prices"],"capabilityLabels":["intake.private-original","intake.human-confirm"]}'),
 ('smart.imageIntake','smart','NOT_IMPLEMENTED','{"featureKeys":["smart.aiIntake","delivery.orders","delivery.prices"],"capabilityLabels":["intake.private-original","intake.local-image","intake.human-confirm"]}');
CREATE TRIGGER fc_catalog_insert BEFORE INSERT ON feature_catalog WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid feature configuration invariant'); END;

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

CREATE TRIGGER intake_origin_update BEFORE UPDATE ON intake_origin BEGIN SELECT RAISE(ABORT,'immutable intake history'); END;
CREATE TRIGGER intake_origin_delete BEFORE DELETE ON intake_origin BEGIN SELECT RAISE(ABORT,'immutable intake history'); END;
CREATE TRIGGER intake_capture_update BEFORE UPDATE ON intake_capture BEGIN SELECT RAISE(ABORT,'immutable intake history'); END;
CREATE TRIGGER intake_capture_delete BEFORE DELETE ON intake_capture BEGIN SELECT RAISE(ABORT,'immutable intake history'); END;
CREATE TRIGGER intake_review_update BEFORE UPDATE ON intake_review BEGIN SELECT RAISE(ABORT,'immutable intake history'); END;
CREATE TRIGGER intake_review_delete BEFORE DELETE ON intake_review BEGIN SELECT RAISE(ABORT,'immutable intake history'); END;
CREATE TRIGGER intake028_source BEFORE INSERT ON delivery_order_source WHEN NEW.source_kind IN('DELIVERY_FILE','SMART_IMAGE') AND NOT EXISTS(
 SELECT 1 FROM intake_review r JOIN intake_origin i USING(org_id,project_id,kind,id)
 WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.kind=NEW.source_kind AND r.id=NEW.source_object_id AND r.version=NEW.source_version AND r.fingerprint=NEW.fingerprint
 AND r.actor_id=NEW.actor_id AND i.actor_id=NEW.actor_id AND i.warehouse_id=NEW.warehouse_id AND i.customer_id=NEW.customer_id
 AND r.version=(SELECT MAX(c.version) FROM intake_capture c WHERE c.org_id=r.org_id AND c.project_id=r.project_id AND c.kind=r.kind AND c.id=r.id)) BEGIN SELECT RAISE(ABORT,'intake review required'); END;
INSERT INTO intake_schema_guard SELECT count(*) FROM pragma_foreign_key_check;DROP TABLE intake_schema_guard; COMMIT; PRAGMA legacy_alter_table=OFF; PRAGMA foreign_keys=ON;
