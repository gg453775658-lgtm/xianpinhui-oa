-- OA-01100: fixed feature catalogue; disabled role preconfiguration only, no business activation.

BEGIN;
CREATE TABLE feature_catalog (
 key TEXT NOT NULL,
 zone TEXT NOT NULL,
 status TEXT NOT NULL,
 prerequisites_json TEXT,
 CONSTRAINT fc_catalog_pk PRIMARY KEY(key),
 CHECK((zone='core' AND status='CORE_UNCONFIGURABLE') OR (zone IN ('delivery','smart') AND status='NOT_IMPLEMENTED'))
);
CREATE TABLE feature_flag_request (
 id TEXT NOT NULL CHECK(id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 org_id TEXT NOT NULL,
 feature_key TEXT NOT NULL,
 expected_version BIGINT NOT NULL,
 state TEXT NOT NULL,
 maker_id TEXT NOT NULL,
 created_ms BIGINT NOT NULL,
 role_count INTEGER NOT NULL,
 request_operation TEXT NOT NULL,
 event_id TEXT NOT NULL CHECK(event_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 CONSTRAINT fc_f_request_pk PRIMARY KEY(id),
 CONSTRAINT fc_req_scope_uk UNIQUE(org_id,feature_key,id),
 CONSTRAINT fc_req_maker_uk UNIQUE(org_id,feature_key,id,expected_version,maker_id),
 CHECK(state='DISABLED'),
 CHECK(request_operation='REQUESTED'),
 CHECK(role_count BETWEEN 0 AND 6),
 CHECK(expected_version BETWEEN 0 AND 9223372036854775806),
 CHECK(created_ms BETWEEN 0 AND 8640000000000000)
);
CREATE TABLE feature_flag_request_role (
 org_id TEXT NOT NULL,
 feature_key TEXT NOT NULL,
 request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 role_code TEXT NOT NULL,
 CONSTRAINT fc_f_request_role_pk PRIMARY KEY(org_id,feature_key,request_id,role_code)
);
CREATE TABLE feature_flag_decision (
 id TEXT NOT NULL CHECK(id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 org_id TEXT NOT NULL,
 feature_key TEXT NOT NULL,
 request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 expected_version BIGINT NOT NULL,
 maker_id TEXT NOT NULL,
 reviewer_id TEXT NOT NULL,
 operation TEXT NOT NULL,
 result_version BIGINT,
 reason TEXT,
 occurred_ms BIGINT NOT NULL,
 event_id TEXT NOT NULL CHECK(event_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 CONSTRAINT fc_f_decision_pk PRIMARY KEY(id),
 CONSTRAINT fc_dec_req_uk UNIQUE(org_id,feature_key,request_id),
 CONSTRAINT fc_dec_ver_uk UNIQUE(org_id,feature_key,request_id,id,result_version),
 CONSTRAINT fc_dec_id_uk UNIQUE(org_id,feature_key,request_id,id),
 CHECK(maker_id<>reviewer_id),
 CHECK(expected_version BETWEEN 0 AND 9223372036854775806),
 CHECK(occurred_ms BETWEEN 0 AND 8640000000000000),
 CHECK((operation='APPROVED' AND result_version IS NOT NULL AND result_version=expected_version+1 AND reason IS NULL) OR (operation='REJECTED' AND result_version IS NULL AND reason IS NOT NULL AND reason IN ('STALE_VERSION','POLICY_NOT_ACCEPTABLE','REQUEST_NOT_NEEDED')))
);
CREATE TABLE feature_flag_revision (
 org_id TEXT NOT NULL,
 feature_key TEXT NOT NULL,
 version BIGINT NOT NULL,
 request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 decision_id TEXT NOT NULL CHECK(decision_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 state TEXT NOT NULL,
 CONSTRAINT fc_f_revision_pk PRIMARY KEY(org_id,feature_key,version),
 CONSTRAINT fc_rev_dec_uk UNIQUE(org_id,feature_key,version,request_id,decision_id),
 CHECK(state='DISABLED'),
 CHECK(version>=1)
);
CREATE TABLE feature_flag (
 org_id TEXT NOT NULL,
 feature_key TEXT NOT NULL,
 version BIGINT NOT NULL,
 CONSTRAINT fc_flag_pk PRIMARY KEY(org_id,feature_key),
 CHECK(version>=1)
);
CREATE TABLE feature_config_event (
 id TEXT NOT NULL CHECK(id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 org_id TEXT NOT NULL,
 feature_key TEXT NOT NULL,
 request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 actor_id TEXT NOT NULL,
 operation TEXT NOT NULL,
 expected_version BIGINT NOT NULL,
 result_version BIGINT,
 decision_id TEXT CHECK(decision_id IS NULL OR (decision_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 occurred_ms BIGINT NOT NULL,
 CONSTRAINT fc_c_event_pk PRIMARY KEY(id),
 CONSTRAINT fc_event_obj_uk UNIQUE(org_id,feature_key,request_id,actor_id,operation,id),
 CONSTRAINT fc_event_op_uk UNIQUE(org_id,feature_key,request_id,operation),
 CHECK(expected_version BETWEEN 0 AND 9223372036854775806),
 CHECK(occurred_ms BETWEEN 0 AND 8640000000000000),
 CHECK((operation='REQUESTED' AND result_version IS NULL AND decision_id IS NULL) OR (operation='APPROVED' AND result_version=expected_version+1 AND decision_id IS NOT NULL AND result_version IS NOT NULL) OR (operation='REJECTED' AND result_version IS NULL AND decision_id IS NOT NULL))
);
CREATE TABLE feature_config_command (
 org_id TEXT NOT NULL,
 feature_key TEXT NOT NULL,
 request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 actor_id TEXT NOT NULL,
 operation TEXT NOT NULL,
 idem_key TEXT NOT NULL CHECK(idem_key ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$'),
 request_hash TEXT NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 event_id TEXT NOT NULL CHECK(event_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 CONSTRAINT fc_c_command_pk PRIMARY KEY(org_id,actor_id,operation,idem_key),
 CONSTRAINT fc_cmd_event_uk UNIQUE(event_id)
);
ALTER TABLE feature_flag_request ADD CONSTRAINT fc_req_org_fk FOREIGN KEY(org_id) REFERENCES organization(id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE feature_flag_request ADD CONSTRAINT fc_req_catalog_fk FOREIGN KEY(feature_key) REFERENCES feature_catalog(key) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE feature_flag_request ADD CONSTRAINT fc_req_maker_fk FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE feature_flag_request ADD CONSTRAINT fc_req_event_fk FOREIGN KEY(org_id,feature_key,id,maker_id,request_operation,event_id) REFERENCES feature_config_event(org_id,feature_key,request_id,actor_id,operation,id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE feature_flag_request_role ADD CONSTRAINT fc_rr_req_fk FOREIGN KEY(org_id,feature_key,request_id) REFERENCES feature_flag_request(org_id,feature_key,id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE feature_flag_request_role ADD CONSTRAINT fc_rr_role_fk FOREIGN KEY(role_code) REFERENCES role(code) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE feature_flag_decision ADD CONSTRAINT fc_dec_req_fk FOREIGN KEY(org_id,feature_key,request_id,expected_version,maker_id) REFERENCES feature_flag_request(org_id,feature_key,id,expected_version,maker_id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE feature_flag_decision ADD CONSTRAINT fc_dec_reviewer_fk FOREIGN KEY(org_id,reviewer_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE feature_flag_decision ADD CONSTRAINT fc_dec_event_fk FOREIGN KEY(org_id,feature_key,request_id,reviewer_id,operation,event_id) REFERENCES feature_config_event(org_id,feature_key,request_id,actor_id,operation,id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE feature_flag_decision ADD CONSTRAINT fc_dec_rev_fk FOREIGN KEY(org_id,feature_key,result_version,request_id,id) REFERENCES feature_flag_revision(org_id,feature_key,version,request_id,decision_id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE feature_flag_revision ADD CONSTRAINT fc_rev_dec_fk FOREIGN KEY(org_id,feature_key,request_id,decision_id,version) REFERENCES feature_flag_decision(org_id,feature_key,request_id,id,result_version) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE feature_flag ADD CONSTRAINT fc_flag_rev_fk FOREIGN KEY(org_id,feature_key,version) REFERENCES feature_flag_revision(org_id,feature_key,version) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE feature_config_event ADD CONSTRAINT fc_ev_req_fk FOREIGN KEY(org_id,feature_key,request_id) REFERENCES feature_flag_request(org_id,feature_key,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE feature_config_event ADD CONSTRAINT fc_ev_actor_fk FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE feature_config_event ADD CONSTRAINT fc_ev_dec_fk FOREIGN KEY(org_id,feature_key,request_id,decision_id) REFERENCES feature_flag_decision(org_id,feature_key,request_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE feature_config_event ADD CONSTRAINT fc_ev_cmd_fk FOREIGN KEY(id) REFERENCES feature_config_command(event_id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE feature_config_command ADD CONSTRAINT fc_cmd_ev_fk FOREIGN KEY(org_id,feature_key,request_id,actor_id,operation,event_id) REFERENCES feature_config_event(org_id,feature_key,request_id,actor_id,operation,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
INSERT INTO feature_catalog(key,zone,status,prerequisites_json) VALUES
('core.master','core','CORE_UNCONFIGURABLE',NULL),
('core.procurement','core','CORE_UNCONFIGURABLE',NULL),
('core.warehouse','core','CORE_UNCONFIGURABLE',NULL),
('core.sales','core','CORE_UNCONFIGURABLE',NULL),
('core.finance','core','CORE_UNCONFIGURABLE',NULL),
('core.invoice','core','CORE_UNCONFIGURABLE',NULL),
('core.admin','core','CORE_UNCONFIGURABLE',NULL),
('core.project','core','CORE_UNCONFIGURABLE',NULL),
('core.documents','core','CORE_UNCONFIGURABLE',NULL),
('delivery.orders','delivery','NOT_IMPLEMENTED','{"featureKeys":["delivery.prices"],"capabilityLabels":["core.ordinary-sales-draft-service"]}'),
('delivery.prices','delivery','NOT_IMPLEMENTED','{"featureKeys":[],"capabilityLabels":["core.customer-project-service","core.sku-unit-service","core.customer-grade-service","delivery.price-service"]}'),
('delivery.demand','delivery','NOT_IMPLEMENTED',NULL),
('delivery.rfq','delivery','NOT_IMPLEMENTED',NULL),
('delivery.pick','delivery','NOT_IMPLEMENTED',NULL),
('delivery.dispatch','delivery','NOT_IMPLEMENTED',NULL),
('delivery.inventoryOps','delivery','NOT_IMPLEMENTED',NULL),
('delivery.settlementReports','delivery','NOT_IMPLEMENTED',NULL),
('delivery.commissions','delivery','NOT_IMPLEMENTED',NULL),
('delivery.expenseAllocation','delivery','NOT_IMPLEMENTED',NULL),
('smart.aiIntake','smart','NOT_IMPLEMENTED','{"featureKeys":["delivery.orders","delivery.prices"],"capabilityLabels":["core.safe-attachment-service","smart.ai-intake-service"]}'),
('smart.aiCloudFree','smart','NOT_IMPLEMENTED','{"featureKeys":["smart.aiIntake"],"capabilityLabels":["smart.cloud-free-hard-gate"]}'),
('smart.merge','smart','NOT_IMPLEMENTED',NULL),
('smart.repurchase','smart','NOT_IMPLEMENTED',NULL),
('smart.commonList','smart','NOT_IMPLEMENTED',NULL),
('smart.cutoff','smart','NOT_IMPLEMENTED',NULL),
('smart.credit','smart','NOT_IMPLEMENTED',NULL),
('smart.orderChecks','smart','NOT_IMPLEMENTED',NULL),
('smart.actualWeight','smart','NOT_IMPLEMENTED',NULL),
('smart.reverseWorkflow','smart','NOT_IMPLEMENTED',NULL),
('smart.statementReview','smart','NOT_IMPLEMENTED',NULL),
('smart.tempZone','smart','NOT_IMPLEMENTED',NULL),
('smart.binPolicy','smart','NOT_IMPLEMENTED',NULL),
('smart.supplierScore','smart','NOT_IMPLEMENTED',NULL),
('smart.traceCode','smart','NOT_IMPLEMENTED',NULL),
('smart.foodSafetyExport','smart','NOT_IMPLEMENTED',NULL),
('smart.analytics','smart','NOT_IMPLEMENTED',NULL);
DROP TRIGGER guard_permission_catalog ON permission;
DROP TRIGGER guard_role_permission_catalog ON role_permission;
INSERT INTO permission(code) VALUES ('feature.config.read'),('feature.config.request'),('feature.config.review');
INSERT INTO role_permission(role_code,permission_code) VALUES ('OWNER','feature.config.read'),('OWNER','feature.config.request'),('OWNER','feature.config.review');
CREATE TRIGGER guard_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();
CREATE TRIGGER guard_role_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON role_permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();
UPDATE app_user SET auth_version=auth_version+1 WHERE EXISTS(SELECT 1 FROM user_role ur WHERE ur.org_id=app_user.org_id AND ur.user_id=app_user.id AND ur.role_code='OWNER');
CREATE FUNCTION fc_catalog_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'Invalid feature configuration invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER fc_catalog_insert BEFORE INSERT ON feature_catalog FOR EACH ROW EXECUTE FUNCTION fc_catalog_insert();
CREATE FUNCTION fc_roles_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF EXISTS(SELECT 1 FROM feature_flag_request_role x WHERE x.org_id=NEW.org_id AND x.feature_key=NEW.feature_key AND x.request_id=NEW.request_id AND x.role_code=NEW.role_code) OR EXISTS(SELECT 1 FROM feature_flag_request WHERE org_id=NEW.org_id AND feature_key=NEW.feature_key AND id=NEW.request_id) THEN RAISE EXCEPTION 'Invalid feature configuration invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER fc_roles_insert BEFORE INSERT ON feature_flag_request_role FOR EACH ROW EXECUTE FUNCTION fc_roles_insert();
CREATE FUNCTION fc_request_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF EXISTS(SELECT 1 FROM feature_flag_request x WHERE x.id=NEW.id) OR EXISTS(SELECT 1 FROM feature_flag_request x WHERE x.org_id=NEW.org_id AND x.feature_key=NEW.feature_key AND x.id=NEW.id) OR EXISTS(SELECT 1 FROM feature_flag_request x WHERE x.org_id=NEW.org_id AND x.feature_key=NEW.feature_key AND x.id=NEW.id AND x.expected_version=NEW.expected_version AND x.maker_id=NEW.maker_id) OR NOT (EXISTS(SELECT 1 FROM feature_catalog WHERE key=NEW.feature_key AND status='NOT_IMPLEMENTED')) OR NOT (EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='OWNER' JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='feature.config.request' WHERE u.org_id=NEW.org_id AND u.id=NEW.maker_id AND u.enabled=1)) OR NEW.expected_version<>(SELECT COALESCE(MAX(version),0) FROM feature_flag WHERE org_id=NEW.org_id AND feature_key=NEW.feature_key) OR (SELECT COUNT(*) FROM feature_flag_request_role WHERE org_id=NEW.org_id AND feature_key=NEW.feature_key AND request_id=NEW.id)<>NEW.role_count OR (NEW.expected_version>0 AND ((SELECT COUNT(*) FROM (SELECT previous_role.role_code FROM feature_flag h JOIN feature_flag_revision v ON v.org_id=h.org_id AND v.feature_key=h.feature_key AND v.version=h.version JOIN feature_flag_request_role previous_role ON previous_role.org_id=v.org_id AND previous_role.feature_key=v.feature_key AND previous_role.request_id=v.request_id WHERE h.org_id=NEW.org_id AND h.feature_key=NEW.feature_key) p)=NEW.role_count AND NOT EXISTS(SELECT r.role_code FROM feature_flag_request_role r WHERE r.org_id=NEW.org_id AND r.feature_key=NEW.feature_key AND r.request_id=NEW.id EXCEPT SELECT previous_role.role_code FROM feature_flag h JOIN feature_flag_revision v ON v.org_id=h.org_id AND v.feature_key=h.feature_key AND v.version=h.version JOIN feature_flag_request_role previous_role ON previous_role.org_id=v.org_id AND previous_role.feature_key=v.feature_key AND previous_role.request_id=v.request_id WHERE h.org_id=NEW.org_id AND h.feature_key=NEW.feature_key))) THEN RAISE EXCEPTION 'Invalid feature configuration invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER fc_request_insert BEFORE INSERT ON feature_flag_request FOR EACH ROW EXECUTE FUNCTION fc_request_insert();
CREATE FUNCTION fc_decision_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF EXISTS(SELECT 1 FROM feature_flag_decision x WHERE x.id=NEW.id) OR EXISTS(SELECT 1 FROM feature_flag_decision x WHERE x.org_id=NEW.org_id AND x.feature_key=NEW.feature_key AND x.request_id=NEW.request_id) OR EXISTS(SELECT 1 FROM feature_flag_decision x WHERE x.org_id=NEW.org_id AND x.feature_key=NEW.feature_key AND x.request_id=NEW.request_id AND x.id=NEW.id AND x.result_version=NEW.result_version) OR EXISTS(SELECT 1 FROM feature_flag_decision x WHERE x.org_id=NEW.org_id AND x.feature_key=NEW.feature_key AND x.request_id=NEW.request_id AND x.id=NEW.id) OR NOT (EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='OWNER' JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='feature.config.review' WHERE u.org_id=NEW.org_id AND u.id=NEW.reviewer_id AND u.enabled=1)) OR (NEW.operation='APPROVED' AND (NOT (EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='OWNER' JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='feature.config.request' WHERE u.org_id=NEW.org_id AND u.id=NEW.maker_id AND u.enabled=1)) OR NEW.expected_version<>(SELECT COALESCE(MAX(version),0) FROM feature_flag WHERE org_id=NEW.org_id AND feature_key=NEW.feature_key))) OR NOT EXISTS(SELECT 1 FROM feature_flag_request r WHERE r.org_id=NEW.org_id AND r.feature_key=NEW.feature_key AND r.id=NEW.request_id AND r.expected_version=NEW.expected_version AND r.maker_id=NEW.maker_id AND r.created_ms<=NEW.occurred_ms) THEN RAISE EXCEPTION 'Invalid feature configuration invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER fc_decision_insert BEFORE INSERT ON feature_flag_decision FOR EACH ROW EXECUTE FUNCTION fc_decision_insert();
CREATE FUNCTION fc_revision_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF EXISTS(SELECT 1 FROM feature_flag_revision x WHERE x.org_id=NEW.org_id AND x.feature_key=NEW.feature_key AND x.version=NEW.version) OR EXISTS(SELECT 1 FROM feature_flag_revision x WHERE x.org_id=NEW.org_id AND x.feature_key=NEW.feature_key AND x.version=NEW.version AND x.request_id=NEW.request_id AND x.decision_id=NEW.decision_id) OR (SELECT COALESCE(MAX(version),0) FROM feature_flag WHERE org_id=NEW.org_id AND feature_key=NEW.feature_key)>=9223372036854775807 OR NEW.version<>(SELECT COALESCE(MAX(version),0) FROM feature_flag WHERE org_id=NEW.org_id AND feature_key=NEW.feature_key)+1 OR NOT EXISTS(SELECT 1 FROM feature_flag_decision d WHERE d.org_id=NEW.org_id AND d.feature_key=NEW.feature_key AND d.request_id=NEW.request_id AND d.id=NEW.decision_id AND d.operation='APPROVED' AND d.result_version=NEW.version) THEN RAISE EXCEPTION 'Invalid feature configuration invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER fc_revision_insert BEFORE INSERT ON feature_flag_revision FOR EACH ROW EXECUTE FUNCTION fc_revision_insert();
CREATE FUNCTION fc_flag_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF EXISTS(SELECT 1 FROM feature_flag x WHERE x.org_id=NEW.org_id AND x.feature_key=NEW.feature_key) OR NEW.version<>1 OR NOT (EXISTS(SELECT 1 FROM feature_flag_revision v WHERE v.org_id=NEW.org_id AND v.feature_key=NEW.feature_key AND v.version=NEW.version)) THEN RAISE EXCEPTION 'Invalid feature configuration invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER fc_flag_insert BEFORE INSERT ON feature_flag FOR EACH ROW EXECUTE FUNCTION fc_flag_insert();
CREATE FUNCTION fc_flag_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.org_id<>OLD.org_id OR NEW.feature_key<>OLD.feature_key OR OLD.version>=9223372036854775807 OR NEW.version<>OLD.version+1 OR NOT (EXISTS(SELECT 1 FROM feature_flag_revision v WHERE v.org_id=NEW.org_id AND v.feature_key=NEW.feature_key AND v.version=NEW.version)) THEN RAISE EXCEPTION 'Invalid feature configuration invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER fc_flag_update BEFORE UPDATE ON feature_flag FOR EACH ROW EXECUTE FUNCTION fc_flag_update();
CREATE FUNCTION fc_advance() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN UPDATE feature_flag SET version=NEW.version WHERE org_id=NEW.org_id AND feature_key=NEW.feature_key; INSERT INTO feature_flag(org_id,feature_key,version) SELECT NEW.org_id,NEW.feature_key,NEW.version WHERE NOT EXISTS(SELECT 1 FROM feature_flag WHERE org_id=NEW.org_id AND feature_key=NEW.feature_key); RETURN NEW; END; $$;
CREATE TRIGGER fc_advance AFTER INSERT ON feature_flag_revision FOR EACH ROW EXECUTE FUNCTION fc_advance();
CREATE FUNCTION fc_event_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF EXISTS(SELECT 1 FROM feature_config_event x WHERE x.id=NEW.id) OR EXISTS(SELECT 1 FROM feature_config_event x WHERE x.org_id=NEW.org_id AND x.feature_key=NEW.feature_key AND x.request_id=NEW.request_id AND x.actor_id=NEW.actor_id AND x.operation=NEW.operation AND x.id=NEW.id) OR EXISTS(SELECT 1 FROM feature_config_event x WHERE x.org_id=NEW.org_id AND x.feature_key=NEW.feature_key AND x.request_id=NEW.request_id AND x.operation=NEW.operation) OR (NEW.operation='REQUESTED' AND NOT (EXISTS(SELECT 1 FROM feature_flag_request r WHERE r.org_id=NEW.org_id AND r.feature_key=NEW.feature_key AND r.id=NEW.request_id AND r.expected_version=NEW.expected_version AND r.maker_id=NEW.actor_id AND r.created_ms=NEW.occurred_ms AND r.event_id=NEW.id))) OR (NEW.operation<>'REQUESTED' AND NOT (EXISTS(SELECT 1 FROM feature_flag_decision d WHERE d.org_id=NEW.org_id AND d.feature_key=NEW.feature_key AND d.request_id=NEW.request_id AND d.id=NEW.decision_id AND d.expected_version=NEW.expected_version AND d.reviewer_id=NEW.actor_id AND d.operation=NEW.operation AND d.occurred_ms=NEW.occurred_ms AND d.event_id=NEW.id AND (d.result_version=NEW.result_version OR (d.result_version IS NULL AND NEW.result_version IS NULL))))) THEN RAISE EXCEPTION 'Invalid feature configuration invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER fc_event_insert BEFORE INSERT ON feature_config_event FOR EACH ROW EXECUTE FUNCTION fc_event_insert();
CREATE FUNCTION fc_command_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF EXISTS(SELECT 1 FROM feature_config_command x WHERE x.org_id=NEW.org_id AND x.actor_id=NEW.actor_id AND x.operation=NEW.operation AND x.idem_key=NEW.idem_key) OR EXISTS(SELECT 1 FROM feature_config_command x WHERE x.event_id=NEW.event_id) THEN RAISE EXCEPTION 'Invalid feature configuration invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER fc_command_insert BEFORE INSERT ON feature_config_command FOR EACH ROW EXECUTE FUNCTION fc_command_insert();
CREATE FUNCTION fc_catalog_no_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'Invalid feature configuration invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER fc_catalog_no_update BEFORE UPDATE ON feature_catalog FOR EACH ROW EXECUTE FUNCTION fc_catalog_no_update();
CREATE FUNCTION fc_catalog_no_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'Invalid feature configuration invariant'; END IF; RETURN OLD; END; $$;
CREATE TRIGGER fc_catalog_no_delete BEFORE DELETE ON feature_catalog FOR EACH ROW EXECUTE FUNCTION fc_catalog_no_delete();
CREATE FUNCTION fc_catalog_no_truncate() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Immutable feature configuration history'; END; $$;
CREATE TRIGGER fc_catalog_no_truncate BEFORE TRUNCATE ON feature_catalog FOR EACH STATEMENT EXECUTE FUNCTION fc_catalog_no_truncate();
CREATE FUNCTION fc_f_request_no_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'Invalid feature configuration invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER fc_f_request_no_update BEFORE UPDATE ON feature_flag_request FOR EACH ROW EXECUTE FUNCTION fc_f_request_no_update();
CREATE FUNCTION fc_f_request_no_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'Invalid feature configuration invariant'; END IF; RETURN OLD; END; $$;
CREATE TRIGGER fc_f_request_no_delete BEFORE DELETE ON feature_flag_request FOR EACH ROW EXECUTE FUNCTION fc_f_request_no_delete();
CREATE FUNCTION fc_f_request_no_truncate() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Immutable feature configuration history'; END; $$;
CREATE TRIGGER fc_f_request_no_truncate BEFORE TRUNCATE ON feature_flag_request FOR EACH STATEMENT EXECUTE FUNCTION fc_f_request_no_truncate();
CREATE FUNCTION fc_f_request_role_no_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'Invalid feature configuration invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER fc_f_request_role_no_update BEFORE UPDATE ON feature_flag_request_role FOR EACH ROW EXECUTE FUNCTION fc_f_request_role_no_update();
CREATE FUNCTION fc_f_request_role_no_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'Invalid feature configuration invariant'; END IF; RETURN OLD; END; $$;
CREATE TRIGGER fc_f_request_role_no_delete BEFORE DELETE ON feature_flag_request_role FOR EACH ROW EXECUTE FUNCTION fc_f_request_role_no_delete();
CREATE FUNCTION fc_f_request_role_no_truncate() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Immutable feature configuration history'; END; $$;
CREATE TRIGGER fc_f_request_role_no_truncate BEFORE TRUNCATE ON feature_flag_request_role FOR EACH STATEMENT EXECUTE FUNCTION fc_f_request_role_no_truncate();
CREATE FUNCTION fc_f_decision_no_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'Invalid feature configuration invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER fc_f_decision_no_update BEFORE UPDATE ON feature_flag_decision FOR EACH ROW EXECUTE FUNCTION fc_f_decision_no_update();
CREATE FUNCTION fc_f_decision_no_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'Invalid feature configuration invariant'; END IF; RETURN OLD; END; $$;
CREATE TRIGGER fc_f_decision_no_delete BEFORE DELETE ON feature_flag_decision FOR EACH ROW EXECUTE FUNCTION fc_f_decision_no_delete();
CREATE FUNCTION fc_f_decision_no_truncate() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Immutable feature configuration history'; END; $$;
CREATE TRIGGER fc_f_decision_no_truncate BEFORE TRUNCATE ON feature_flag_decision FOR EACH STATEMENT EXECUTE FUNCTION fc_f_decision_no_truncate();
CREATE FUNCTION fc_f_revision_no_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'Invalid feature configuration invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER fc_f_revision_no_update BEFORE UPDATE ON feature_flag_revision FOR EACH ROW EXECUTE FUNCTION fc_f_revision_no_update();
CREATE FUNCTION fc_f_revision_no_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'Invalid feature configuration invariant'; END IF; RETURN OLD; END; $$;
CREATE TRIGGER fc_f_revision_no_delete BEFORE DELETE ON feature_flag_revision FOR EACH ROW EXECUTE FUNCTION fc_f_revision_no_delete();
CREATE FUNCTION fc_f_revision_no_truncate() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Immutable feature configuration history'; END; $$;
CREATE TRIGGER fc_f_revision_no_truncate BEFORE TRUNCATE ON feature_flag_revision FOR EACH STATEMENT EXECUTE FUNCTION fc_f_revision_no_truncate();
CREATE FUNCTION fc_flag_no_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'Invalid feature configuration invariant'; END IF; RETURN OLD; END; $$;
CREATE TRIGGER fc_flag_no_delete BEFORE DELETE ON feature_flag FOR EACH ROW EXECUTE FUNCTION fc_flag_no_delete();
CREATE FUNCTION fc_flag_no_truncate() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Immutable feature configuration history'; END; $$;
CREATE TRIGGER fc_flag_no_truncate BEFORE TRUNCATE ON feature_flag FOR EACH STATEMENT EXECUTE FUNCTION fc_flag_no_truncate();
CREATE FUNCTION fc_c_event_no_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'Invalid feature configuration invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER fc_c_event_no_update BEFORE UPDATE ON feature_config_event FOR EACH ROW EXECUTE FUNCTION fc_c_event_no_update();
CREATE FUNCTION fc_c_event_no_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'Invalid feature configuration invariant'; END IF; RETURN OLD; END; $$;
CREATE TRIGGER fc_c_event_no_delete BEFORE DELETE ON feature_config_event FOR EACH ROW EXECUTE FUNCTION fc_c_event_no_delete();
CREATE FUNCTION fc_c_event_no_truncate() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Immutable feature configuration history'; END; $$;
CREATE TRIGGER fc_c_event_no_truncate BEFORE TRUNCATE ON feature_config_event FOR EACH STATEMENT EXECUTE FUNCTION fc_c_event_no_truncate();
CREATE FUNCTION fc_c_command_no_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'Invalid feature configuration invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER fc_c_command_no_update BEFORE UPDATE ON feature_config_command FOR EACH ROW EXECUTE FUNCTION fc_c_command_no_update();
CREATE FUNCTION fc_c_command_no_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'Invalid feature configuration invariant'; END IF; RETURN OLD; END; $$;
CREATE TRIGGER fc_c_command_no_delete BEFORE DELETE ON feature_config_command FOR EACH ROW EXECUTE FUNCTION fc_c_command_no_delete();
CREATE FUNCTION fc_c_command_no_truncate() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Immutable feature configuration history'; END; $$;
CREATE TRIGGER fc_c_command_no_truncate BEFORE TRUNCATE ON feature_config_command FOR EACH STATEMENT EXECUTE FUNCTION fc_c_command_no_truncate();
COMMIT;
