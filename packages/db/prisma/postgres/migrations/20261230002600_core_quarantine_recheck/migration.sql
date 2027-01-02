-- C-B5A-01. Append-only non-posting inspection journal; no stock or financial movement.
BEGIN;
CREATE TABLE quarantine_recheck_case (
 id TEXT PRIMARY KEY, org_id TEXT NOT NULL, project_id TEXT NOT NULL, warehouse_id TEXT NOT NULL,
 source_kind TEXT NOT NULL CHECK(source_kind IN ('PROCUREMENT','REFUSED_RETURN','SIGNED_RETURN')),
 source_layer_id TEXT NOT NULL, original_layer_id TEXT NOT NULL REFERENCES cost_layer(id),
 lot_id TEXT NOT NULL REFERENCES production_lot(id), sku_id TEXT NOT NULL, base_unit_id TEXT NOT NULL,
 base_unit_version BIGINT NOT NULL CHECK(base_unit_version=1), round_no BIGINT NOT NULL CHECK(round_no>0),
 expected_qty_e3 BIGINT NOT NULL CHECK(expected_qty_e3>0), observed_qty_e3 BIGINT NOT NULL CHECK(observed_qty_e3>=0),
 inspection_day TEXT NOT NULL, physical_result TEXT NOT NULL CHECK(physical_result IN ('CHECKED_NO_VISIBLE_ABNORMALITY','ABNORMAL','NOT_CONFIRMED')),
 maker_id TEXT NOT NULL, first_version BIGINT NOT NULL DEFAULT 1 CHECK(first_version=1),
 UNIQUE(org_id,project_id,warehouse_id,source_kind,source_layer_id,round_no),
 UNIQUE(org_id,project_id,warehouse_id,id),
 FOREIGN KEY(org_id,project_id,warehouse_id) REFERENCES project_warehouse(org_id,project_id,warehouse_id),
 FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id)
);
CREATE TABLE quarantine_recheck_event (
 case_id TEXT NOT NULL, version BIGINT NOT NULL CHECK(version IN (1,2)),
 org_id TEXT NOT NULL, project_id TEXT NOT NULL, warehouse_id TEXT NOT NULL,
 state TEXT NOT NULL CHECK((version=1 AND state='SUBMITTED') OR
 (version=2 AND state IN ('CANCELLED','REVIEWED_CONTINUE_QUARANTINE','REVIEWED_RELEASE_PENDING'))),
 actor_id TEXT NOT NULL, day TEXT NOT NULL, occurred_ms BIGINT NOT NULL CHECK(occurred_ms>=0),
 reason_code TEXT NOT NULL CHECK(reason_code IN ('ROUTINE_RECHECK','QUANTITY_DIFFERENCE','EVIDENCE_INCOMPLETE','PRODUCT_CONDITION','SHELF_LIFE','OTHER_HOLD','CHECKS_CONFIRMED','ENTRY_WITHDRAWN')), rule_version BIGINT CHECK(rule_version>0),
 evidence_count INTEGER NOT NULL CHECK(evidence_count BETWEEN 0 AND 5),
 idem_key TEXT NOT NULL, request_hash TEXT NOT NULL CHECK(length(request_hash)=64), trace_id TEXT NOT NULL,
 PRIMARY KEY(case_id,version), UNIQUE(org_id,project_id,warehouse_id,actor_id,idem_key),
 FOREIGN KEY(org_id,project_id,warehouse_id,case_id) REFERENCES quarantine_recheck_case(org_id,project_id,warehouse_id,id),
 FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id)
);
CREATE TABLE quarantine_recheck_evidence (
 org_id TEXT NOT NULL, project_id TEXT NOT NULL, warehouse_id TEXT NOT NULL,
 case_id TEXT NOT NULL, event_version BIGINT NOT NULL CHECK(event_version IN (1,2)),
 slot TEXT NOT NULL CHECK(slot IN ('SUPPLIER_BUSINESS_LICENSE','MANUFACTURER_BUSINESS_LICENSE','MANUFACTURER_SC_LICENSE','BATCH_INSPECTION_REPORT','BATCH_CONFORMITY_CERTIFICATE')),
 check_state TEXT NOT NULL CHECK(check_state IN ('CURRENT_APPROVED','NOT_CONFIRMED')),
 record_id TEXT, record_version BIGINT, review_revision BIGINT,
 PRIMARY KEY(case_id,event_version,slot),
 CHECK((check_state='CURRENT_APPROVED' AND record_id IS NOT NULL AND record_version>0 AND review_revision>0 AND record_version IS NOT NULL AND review_revision IS NOT NULL) OR
 (check_state='NOT_CONFIRMED' AND record_id IS NULL AND record_version IS NULL AND review_revision IS NULL)),
 FOREIGN KEY(org_id,project_id,warehouse_id,case_id) REFERENCES quarantine_recheck_case(org_id,project_id,warehouse_id,id),
 FOREIGN KEY(org_id,project_id,record_id,record_version,review_revision) REFERENCES evidence_event(org_id,project_id,record_id,version,revision),
 FOREIGN KEY(case_id,event_version) REFERENCES quarantine_recheck_event(case_id,version) DEFERRABLE INITIALLY DEFERRED
);

ALTER TABLE quarantine_recheck_case ADD FOREIGN KEY(id,first_version) REFERENCES quarantine_recheck_event(case_id,version) DEFERRABLE INITIALLY DEFERRED;
CREATE FUNCTION qr26_case_check() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF (NOT EXISTS (SELECT 1 FROM cost_layer l JOIN goods_receipt g ON g.id=l.receipt_id AND g.layer_id=l.id AND g.posting_id=l.posting_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.warehouse_id=NEW.warehouse_id AND l.id=NEW.original_layer_id AND l.sku_id=NEW.sku_id AND l.lot_id=NEW.lot_id AND l.base_unit_id=NEW.base_unit_id AND l.base_unit_version=NEW.base_unit_version AND ((NEW.source_kind='PROCUREMENT' AND l.id=NEW.source_layer_id AND l.bucket='QUARANTINE' AND NOT EXISTS(SELECT 1 FROM stock_out_move m WHERE m.layer_id=l.id) AND l.qty_e3=NEW.expected_qty_e3) OR (NEW.source_kind='REFUSED_RETURN' AND EXISTS(SELECT 1 FROM rejected_return_post_line r JOIN rejected_return_request h ON h.id=r.request_id WHERE h.org_id=l.org_id AND h.project_id=l.project_id AND h.warehouse_id=l.warehouse_id AND r.returned_layer_id=NEW.source_layer_id AND r.original_layer_id=l.id AND r.lot_id=l.lot_id AND r.qty_e3=NEW.expected_qty_e3)) OR (NEW.source_kind='SIGNED_RETURN' AND EXISTS(SELECT 1 FROM signed_return_post_line r JOIN signed_return_request h ON h.id=r.request_id JOIN s19_transit_source t ON t.transit_line_id=r.transit_line_id JOIN stock_out_move m ON m.id=t.out_move_id AND m.layer_id=l.id WHERE h.org_id=l.org_id AND h.project_id=l.project_id AND h.warehouse_id=l.warehouse_id AND r.returned_layer_id=NEW.source_layer_id AND r.lot_id=l.lot_id AND r.qty_e3=NEW.expected_qty_e3)))) OR NEW.round_no <> 1+COALESCE((SELECT MAX(c.round_no) FROM quarantine_recheck_case c WHERE c.org_id=NEW.org_id AND c.project_id=NEW.project_id AND c.warehouse_id=NEW.warehouse_id AND c.source_kind=NEW.source_kind AND c.source_layer_id=NEW.source_layer_id),0) OR EXISTS(SELECT 1 FROM quarantine_recheck_case c WHERE c.org_id=NEW.org_id AND c.project_id=NEW.project_id AND c.warehouse_id=NEW.warehouse_id AND c.source_kind=NEW.source_kind AND c.source_layer_id=NEW.source_layer_id AND NOT EXISTS(SELECT 1 FROM quarantine_recheck_event e WHERE e.case_id=c.id AND e.version=2))) THEN RAISE EXCEPTION 'Invalid quarantine recheck history'; END IF; RETURN NEW; END $$;
CREATE TRIGGER qr26_case_insert BEFORE INSERT ON quarantine_recheck_case FOR EACH ROW EXECUTE FUNCTION qr26_case_check();
CREATE TRIGGER qr26_case_frozen BEFORE UPDATE OR DELETE ON quarantine_recheck_case FOR EACH ROW EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER qr26_case_truncate BEFORE TRUNCATE ON quarantine_recheck_case FOR EACH STATEMENT EXECUTE FUNCTION i23_immutable_fn();
CREATE FUNCTION qr26_event_check() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF ((NEW.rule_version IS NOT NULL AND NOT EXISTS (SELECT 1 FROM quarantine_recheck_case c JOIN compliance_rule_revision pr ON pr.org_id=c.org_id AND pr.project_id=c.project_id AND pr.sku_id=c.sku_id AND pr.version=NEW.rule_version WHERE c.id=NEW.case_id)) OR NEW.evidence_count<>(SELECT COUNT(*) FROM quarantine_recheck_evidence v WHERE v.case_id=NEW.case_id AND v.event_version=NEW.version) OR NOT EXISTS(SELECT 1 FROM quarantine_recheck_case c WHERE c.id=NEW.case_id AND c.inspection_day<=NEW.day AND ((NEW.version=1 AND c.maker_id=NEW.actor_id) OR (NEW.version=2 AND EXISTS(SELECT 1 FROM quarantine_recheck_event e WHERE e.case_id=c.id AND e.version=1 AND e.occurred_ms<=NEW.occurred_ms) AND ((NEW.state='CANCELLED' AND c.maker_id=NEW.actor_id) OR (NEW.state<>'CANCELLED' AND c.maker_id<>NEW.actor_id))))) OR (NEW.state='REVIEWED_RELEASE_PENDING' AND (NEW.rule_version IS NULL OR NEW.evidence_count<3 OR EXISTS(SELECT 1 FROM quarantine_recheck_evidence v WHERE v.case_id=NEW.case_id AND v.event_version=NEW.version AND v.check_state<>'CURRENT_APPROVED') OR NOT EXISTS(SELECT 1 FROM quarantine_recheck_case c WHERE c.id=NEW.case_id AND c.physical_result='CHECKED_NO_VISIBLE_ABNORMALITY' AND c.expected_qty_e3=c.observed_qty_e3)))) THEN RAISE EXCEPTION 'Invalid quarantine recheck history'; END IF; RETURN NEW; END $$;
CREATE TRIGGER qr26_event_insert BEFORE INSERT ON quarantine_recheck_event FOR EACH ROW EXECUTE FUNCTION qr26_event_check();
CREATE TRIGGER qr26_event_frozen BEFORE UPDATE OR DELETE ON quarantine_recheck_event FOR EACH ROW EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER qr26_event_truncate BEFORE TRUNCATE ON quarantine_recheck_event FOR EACH STATEMENT EXECUTE FUNCTION i23_immutable_fn();
CREATE FUNCTION qr26_evidence_check() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF EXISTS(SELECT 1 FROM quarantine_recheck_event e WHERE e.case_id=NEW.case_id AND e.version=NEW.event_version) THEN RAISE EXCEPTION 'Invalid quarantine recheck history'; END IF; RETURN NEW; END $$;
CREATE TRIGGER qr26_evidence_insert BEFORE INSERT ON quarantine_recheck_evidence FOR EACH ROW EXECUTE FUNCTION qr26_evidence_check();
CREATE TRIGGER qr26_evidence_frozen BEFORE UPDATE OR DELETE ON quarantine_recheck_evidence FOR EACH ROW EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER qr26_evidence_truncate BEFORE TRUNCATE ON quarantine_recheck_evidence FOR EACH STATEMENT EXECUTE FUNCTION i23_immutable_fn();
DROP TRIGGER guard_permission_catalog ON permission;
DROP TRIGGER guard_role_permission_catalog ON role_permission;
INSERT INTO permission(code) VALUES ('quarantine.recheck.read'),('quarantine.recheck.record'),('quarantine.recheck.review');
INSERT INTO role_permission(role_code,permission_code) VALUES ('OWNER','quarantine.recheck.read'),('ADMIN','quarantine.recheck.read'),('WAREHOUSE','quarantine.recheck.read'),('WAREHOUSE','quarantine.recheck.record'),('ADMIN','quarantine.recheck.review');
CREATE TRIGGER guard_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();
CREATE TRIGGER guard_role_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON role_permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();
UPDATE app_user SET auth_version=auth_version+1 WHERE EXISTS(SELECT 1 FROM user_role ur WHERE ur.org_id=app_user.org_id AND ur.user_id=app_user.id AND ur.role_code IN ('OWNER','ADMIN','WAREHOUSE'));
COMMIT;
