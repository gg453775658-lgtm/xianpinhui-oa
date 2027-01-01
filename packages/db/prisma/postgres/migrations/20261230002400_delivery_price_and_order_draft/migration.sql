-- Private candidate; register only on the frozen 02300 parent. No demo or live customer seed.
BEGIN;
-- Reuse SALES_ORDER; this evidence table is not a separate sales ledger.
CREATE TABLE delivery_price_terms (
 org_id TEXT NOT NULL,project_id TEXT NOT NULL,rule_id TEXT NOT NULL CHECK(rule_id ~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'),version BIGINT NOT NULL CHECK(version>0),
 sku_id TEXT NOT NULL,base_unit_id TEXT NOT NULL,base_unit_version BIGINT NOT NULL CHECK(base_unit_version>0),
 tier TEXT NOT NULL CHECK(tier IN('CONTRACT','CUSTOMER_GUIDANCE','CUSTOMER_GRADE','PROJECT_BASE')),
 customer_id TEXT,grade_id TEXT,valid_from TEXT NOT NULL,valid_until_exclusive TEXT,
 basis TEXT NOT NULL CHECK(basis IN('FIXED','RATIO')),base_price_e4 BIGINT NOT NULL CHECK(base_price_e4>0),
 numerator BIGINT NOT NULL CHECK(numerator>0),denominator BIGINT NOT NULL CHECK(denominator>0),
 tax_rate_bps BIGINT NOT NULL CHECK(tax_rate_bps BETWEEN 0 AND 10000),
 maker_id TEXT NOT NULL,request_id TEXT NOT NULL CHECK(request_id ~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'),created_ms BIGINT NOT NULL CHECK(created_ms>0),
 CHECK((tier IN('CONTRACT','CUSTOMER_GUIDANCE') AND customer_id IS NOT NULL AND grade_id IS NULL) OR
       (tier='CUSTOMER_GRADE' AND grade_id IS NOT NULL AND customer_id IS NULL) OR (tier='PROJECT_BASE' AND customer_id IS NULL AND grade_id IS NULL)),
 CHECK((basis='FIXED' AND numerator=1 AND denominator=1) OR (basis='RATIO' AND tier<>'CONTRACT')),
 CHECK(length(valid_from)=10 AND (valid_until_exclusive IS NULL OR length(valid_until_exclusive)=10 AND valid_until_exclusive>valid_from)),
 PRIMARY KEY(org_id,project_id,rule_id,version), UNIQUE(org_id,project_id,rule_id,version,maker_id),UNIQUE(org_id,maker_id,request_id),
 FOREIGN KEY(org_id,project_id,sku_id) REFERENCES project_sku(org_id,project_id,sku_id) ON UPDATE RESTRICT ON DELETE RESTRICT,FOREIGN KEY(org_id,project_id,customer_id) REFERENCES project_customer(org_id,project_id,customer_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
 FOREIGN KEY(org_id,grade_id) REFERENCES customer_grade(org_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT,FOREIGN KEY(org_id,sku_id,base_unit_id,base_unit_version) REFERENCES sku_unit_version(org_id,sku_id,unit_id,version) ON UPDATE RESTRICT ON DELETE RESTRICT,FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE INDEX delivery_price_scope ON delivery_price_terms(org_id,project_id,sku_id,tier,valid_from);
CREATE TABLE delivery_price_decision (
 org_id TEXT NOT NULL,project_id TEXT NOT NULL,rule_id TEXT NOT NULL,version BIGINT NOT NULL,
 maker_id TEXT NOT NULL,reviewer_id TEXT NOT NULL,decision TEXT NOT NULL CHECK(decision IN('APPROVED','REJECTED')),
 request_id TEXT NOT NULL CHECK(request_id ~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'),decided_ms BIGINT NOT NULL CHECK(decided_ms>0),CHECK(maker_id<>reviewer_id),
 PRIMARY KEY(org_id,project_id,rule_id,version),UNIQUE(org_id,reviewer_id,request_id),
 FOREIGN KEY(org_id,project_id,rule_id,version,maker_id) REFERENCES delivery_price_terms(org_id,project_id,rule_id,version,maker_id) ON UPDATE RESTRICT ON DELETE RESTRICT,FOREIGN KEY(org_id,reviewer_id) REFERENCES app_user(org_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE TABLE delivery_order_source (
 org_id TEXT NOT NULL,project_id TEXT NOT NULL,source_kind TEXT NOT NULL CHECK(source_kind IN('INTERNAL_PROXY','SMART_TEXT')),
 source_object_id TEXT NOT NULL CHECK(source_object_id ~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'),source_version BIGINT NOT NULL CHECK(source_version>0),
 header_id TEXT NOT NULL,actor_id TEXT NOT NULL,warehouse_id TEXT NOT NULL,customer_id TEXT NOT NULL,
 fingerprint TEXT NOT NULL CHECK(fingerprint ~ '^[a-f0-9]{64}$'),created_ms BIGINT NOT NULL CHECK(created_ms>0),
 PRIMARY KEY(org_id,project_id,source_kind,source_object_id,source_version),UNIQUE(org_id,project_id,source_kind,source_object_id,source_version,header_id),UNIQUE(org_id,project_id,header_id),
 FOREIGN KEY(org_id,project_id,header_id) REFERENCES sales_order(org_id,project_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT,FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT,
 FOREIGN KEY(org_id,project_id,warehouse_id) REFERENCES project_warehouse(org_id,project_id,warehouse_id) ON UPDATE RESTRICT ON DELETE RESTRICT,FOREIGN KEY(org_id,project_id,customer_id) REFERENCES project_customer(org_id,project_id,customer_id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE FUNCTION ds_reject_change_024() RETURNS TRIGGER LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'immutable history'; END; $$;
CREATE TRIGGER delivery_price_terms_immutable BEFORE UPDATE OR DELETE ON delivery_price_terms FOR EACH ROW EXECUTE FUNCTION ds_reject_change_024();
CREATE TRIGGER delivery_price_decision_immutable BEFORE UPDATE OR DELETE ON delivery_price_decision FOR EACH ROW EXECUTE FUNCTION ds_reject_change_024();
CREATE TRIGGER delivery_order_source_immutable BEFORE UPDATE OR DELETE ON delivery_order_source FOR EACH ROW EXECUTE FUNCTION ds_reject_change_024();
ALTER TABLE sales_order DROP CONSTRAINT sales_order_source_check;
ALTER TABLE sales_order ADD COLUMN source_object_id TEXT, ADD COLUMN source_version BIGINT,
 ADD CHECK((source='MANUAL' AND source_object_id IS NULL AND source_version IS NULL) OR
           (source IN('INTERNAL_PROXY','SMART_TEXT') AND source_object_id IS NOT NULL AND source_version IS NOT NULL AND source_version>0)),
 ADD CONSTRAINT ds_smart_not_installed CHECK(source<>'SMART_TEXT'),
 ADD CONSTRAINT ds_source_binding_024 FOREIGN KEY(org_id,project_id,source,source_object_id,source_version,id)
 REFERENCES delivery_order_source(org_id,project_id,source_kind,source_object_id,source_version,header_id) DEFERRABLE INITIALLY DEFERRED;
CREATE FUNCTION ds_check_binding_024() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM sales_order s JOIN sales_order_revision r ON r.org_id=s.org_id AND r.project_id=s.project_id AND r.header_id=s.id AND r.content_version=1
 WHERE s.id=NEW.header_id AND s.org_id=NEW.org_id AND s.project_id=NEW.project_id AND s.source=NEW.source_kind
 AND s.source_object_id=NEW.source_object_id AND s.source_version=NEW.source_version AND s.maker_id=NEW.actor_id
 AND r.warehouse_id=NEW.warehouse_id AND r.customer_id=NEW.customer_id) THEN RAISE EXCEPTION 'source scope mismatch'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER ds_binding_024 BEFORE INSERT ON delivery_order_source FOR EACH ROW EXECUTE FUNCTION ds_check_binding_024();
ALTER TABLE sales_order_revision DROP CONSTRAINT sales_order_revision_basis_reference_check;
ALTER TABLE sales_order_revision ADD CONSTRAINT ds_terms_024 CHECK(
 (length(basis_reference)=18 AND basis_reference ~ '^SO-MAN-20[0-9]{2}-[0-9]{6}$' AND right(basis_reference,6)<>'000000') OR
 basis_reference ~ '^SO-SRC-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
);
CREATE FUNCTION ds_validate_source_terms_024() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM sales_order o WHERE o.org_id=NEW.org_id AND o.project_id=NEW.project_id AND o.id=NEW.header_id
 AND ((o.source='MANUAL' AND NEW.basis_reference LIKE 'SO-MAN-%') OR (o.source<>'MANUAL' AND NEW.basis_reference='SO-SRC-'||o.source_object_id))) THEN RAISE EXCEPTION 'incorrect order terms source'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER ds_source_terms_024 BEFORE INSERT ON sales_order_revision FOR EACH ROW EXECUTE FUNCTION ds_validate_source_terms_024();
ALTER TABLE feature_flag_request DROP CONSTRAINT feature_flag_request_state_check, ADD CHECK(state='DISABLED' OR (state='ENABLED' AND feature_key IN('delivery.prices','delivery.orders','smart.aiIntake'))), ADD CONSTRAINT ds_feature_flag_request_smart_hold CHECK(feature_key<>'smart.aiIntake' OR state='DISABLED');
ALTER TABLE feature_flag_revision DROP CONSTRAINT feature_flag_revision_state_check, ADD CHECK(state='DISABLED' OR (state='ENABLED' AND feature_key IN('delivery.prices','delivery.orders','smart.aiIntake'))), ADD CONSTRAINT ds_feature_flag_revision_smart_hold CHECK(feature_key<>'smart.aiIntake' OR state='DISABLED');
CREATE FUNCTION ds_feature_state_match_024() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NOT EXISTS(SELECT 1 FROM feature_flag_request r WHERE r.org_id=NEW.org_id AND r.feature_key=NEW.feature_key AND r.id=NEW.request_id AND r.state=NEW.state) THEN RAISE EXCEPTION 'unapproved state'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER ds_feature_state_match_024 BEFORE INSERT ON feature_flag_revision FOR EACH ROW EXECUTE FUNCTION ds_feature_state_match_024();
CREATE OR REPLACE FUNCTION fc_request_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF EXISTS(SELECT 1 FROM feature_flag_request x WHERE x.id=NEW.id) OR EXISTS(SELECT 1 FROM feature_flag_request x WHERE x.org_id=NEW.org_id AND x.feature_key=NEW.feature_key AND x.id=NEW.id) OR EXISTS(SELECT 1 FROM feature_flag_request x WHERE x.org_id=NEW.org_id AND x.feature_key=NEW.feature_key AND x.id=NEW.id AND x.expected_version=NEW.expected_version AND x.maker_id=NEW.maker_id) OR NOT (EXISTS(SELECT 1 FROM feature_catalog WHERE key=NEW.feature_key AND status='NOT_IMPLEMENTED')) OR NOT (EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='OWNER' JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='feature.config.request' WHERE u.org_id=NEW.org_id AND u.id=NEW.maker_id AND u.enabled=1)) OR NEW.expected_version<>(SELECT COALESCE(MAX(version),0) FROM feature_flag WHERE org_id=NEW.org_id AND feature_key=NEW.feature_key) OR (SELECT COUNT(*) FROM feature_flag_request_role WHERE org_id=NEW.org_id AND feature_key=NEW.feature_key AND request_id=NEW.id)<>NEW.role_count OR (NEW.expected_version>0 AND (SELECT v.state FROM feature_flag h JOIN feature_flag_revision v ON v.org_id=h.org_id AND v.feature_key=h.feature_key AND v.version=h.version WHERE h.org_id=NEW.org_id AND h.feature_key=NEW.feature_key)=NEW.state AND ((SELECT COUNT(*) FROM (SELECT previous_role.role_code FROM feature_flag h JOIN feature_flag_revision v ON v.org_id=h.org_id AND v.feature_key=h.feature_key AND v.version=h.version JOIN feature_flag_request_role previous_role ON previous_role.org_id=v.org_id AND previous_role.feature_key=v.feature_key AND previous_role.request_id=v.request_id WHERE h.org_id=NEW.org_id AND h.feature_key=NEW.feature_key) p)=NEW.role_count AND NOT EXISTS(SELECT r.role_code FROM feature_flag_request_role r WHERE r.org_id=NEW.org_id AND r.feature_key=NEW.feature_key AND r.request_id=NEW.id EXCEPT SELECT previous_role.role_code FROM feature_flag h JOIN feature_flag_revision v ON v.org_id=h.org_id AND v.feature_key=h.feature_key AND v.version=h.version JOIN feature_flag_request_role previous_role ON previous_role.org_id=v.org_id AND previous_role.feature_key=v.feature_key AND previous_role.request_id=v.request_id WHERE h.org_id=NEW.org_id AND h.feature_key=NEW.feature_key))) THEN RAISE EXCEPTION 'Invalid feature configuration invariant'; END IF; RETURN NEW; END; $$;
CREATE TABLE delivery_proxy_intent (
 org_id TEXT NOT NULL,project_id TEXT NOT NULL,id TEXT NOT NULL,actor_id TEXT NOT NULL,warehouse_id TEXT NOT NULL,customer_id TEXT NOT NULL,
 request_id TEXT NOT NULL,proposal_json TEXT NOT NULL,plan_digest TEXT NOT NULL,created_ms BIGINT NOT NULL,
 PRIMARY KEY(org_id,project_id,id),UNIQUE(org_id,project_id,actor_id,request_id),CHECK(length(proposal_json) BETWEEN 2 AND 150000),CHECK(length(plan_digest)=64),
 FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id),FOREIGN KEY(org_id,project_id,warehouse_id) REFERENCES project_warehouse(org_id,project_id,warehouse_id),
 FOREIGN KEY(org_id,project_id,customer_id) REFERENCES project_customer(org_id,project_id,customer_id)
);
CREATE TABLE delivery_order_line_price (
 org_id TEXT NOT NULL,project_id TEXT NOT NULL,header_id TEXT NOT NULL,content_version INTEGER NOT NULL CHECK(content_version=1),line_id TEXT NOT NULL,
 line_ref TEXT NOT NULL,rule_id TEXT NOT NULL,rule_version BIGINT NOT NULL,
 PRIMARY KEY(org_id,project_id,header_id,line_id),UNIQUE(org_id,project_id,header_id,line_ref),
 FOREIGN KEY(org_id,project_id,header_id,content_version,line_id) REFERENCES sales_order_revision_line(org_id,project_id,header_id,content_version,line_id),
 FOREIGN KEY(org_id,project_id,rule_id,rule_version) REFERENCES delivery_price_decision(org_id,project_id,rule_id,version),
 FOREIGN KEY(org_id,project_id,header_id) REFERENCES delivery_order_source(org_id,project_id,header_id)
);
CREATE TRIGGER ds_delivery_proxy_intent_immutable BEFORE UPDATE OR DELETE ON delivery_proxy_intent FOR EACH ROW EXECUTE FUNCTION ds_reject_change_024();
CREATE TRIGGER ds_delivery_order_line_price_immutable BEFORE UPDATE OR DELETE ON delivery_order_line_price FOR EACH ROW EXECUTE FUNCTION ds_reject_change_024();
CREATE FUNCTION ds_proxy_source_024() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.source_kind='INTERNAL_PROXY' AND NOT EXISTS(SELECT 1 FROM delivery_proxy_intent i WHERE i.org_id=NEW.org_id AND i.project_id=NEW.project_id AND i.id=NEW.source_object_id
 AND i.actor_id=NEW.actor_id AND i.warehouse_id=NEW.warehouse_id AND i.customer_id=NEW.customer_id AND i.plan_digest=NEW.fingerprint AND NEW.source_version=1) THEN RAISE EXCEPTION 'draft source or quoted terms invalid'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER ds_proxy_source_024 BEFORE INSERT ON delivery_order_source FOR EACH ROW EXECUTE FUNCTION ds_proxy_source_024();
CREATE FUNCTION ds_line_price_024() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NOT EXISTS(SELECT 1 FROM delivery_price_decision d JOIN delivery_price_terms t ON t.org_id=d.org_id AND t.project_id=d.project_id AND t.rule_id=d.rule_id AND t.version=d.version
 JOIN sales_order_revision_line l ON l.org_id=t.org_id AND l.project_id=t.project_id AND l.sku_id=t.sku_id AND l.base_unit_id=t.base_unit_id AND l.base_unit_version=t.base_unit_version
 WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.rule_id=NEW.rule_id AND d.version=NEW.rule_version AND d.decision='APPROVED' AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id) THEN RAISE EXCEPTION 'draft source or quoted terms invalid'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER ds_line_price_024 BEFORE INSERT ON delivery_order_line_price FOR EACH ROW EXECUTE FUNCTION ds_line_price_024();
CREATE TABLE delivery_price_end_request (
 org_id TEXT NOT NULL,project_id TEXT NOT NULL,id TEXT NOT NULL,rule_id TEXT NOT NULL,rule_version BIGINT NOT NULL,until_exclusive TEXT NOT NULL,
 maker_id TEXT NOT NULL,idem_id TEXT NOT NULL,created_ms BIGINT NOT NULL,PRIMARY KEY(org_id,project_id,id),UNIQUE(org_id,project_id,id,maker_id),UNIQUE(org_id,project_id,maker_id,idem_id),
 FOREIGN KEY(org_id,project_id,rule_id,rule_version) REFERENCES delivery_price_decision(org_id,project_id,rule_id,version),FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id)
);
CREATE INDEX delivery_price_end_lookup ON delivery_price_end_request(org_id,project_id,rule_id,rule_version);
CREATE TABLE delivery_price_end_decision (
 org_id TEXT NOT NULL,project_id TEXT NOT NULL,request_id TEXT NOT NULL,maker_id TEXT NOT NULL,reviewer_id TEXT NOT NULL,idem_id TEXT NOT NULL,decision TEXT NOT NULL CHECK(decision IN('APPROVED','REJECTED')),decided_ms BIGINT NOT NULL,
 CHECK(maker_id<>reviewer_id),PRIMARY KEY(org_id,project_id,request_id),UNIQUE(org_id,project_id,reviewer_id,idem_id),
 FOREIGN KEY(org_id,project_id,request_id,maker_id) REFERENCES delivery_price_end_request(org_id,project_id,id,maker_id),FOREIGN KEY(org_id,reviewer_id) REFERENCES app_user(org_id,id)
);
CREATE TRIGGER ds_delivery_price_end_request_immutable BEFORE UPDATE OR DELETE ON delivery_price_end_request FOR EACH ROW EXECUTE FUNCTION ds_reject_change_024();
CREATE TRIGGER ds_delivery_price_end_decision_immutable BEFORE UPDATE OR DELETE ON delivery_price_end_decision FOR EACH ROW EXECUTE FUNCTION ds_reject_change_024();
COMMIT;
