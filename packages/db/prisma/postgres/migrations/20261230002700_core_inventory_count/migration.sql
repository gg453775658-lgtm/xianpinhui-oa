BEGIN;
-- Observation and variance journals only. No inventory/financial movement.
CREATE TABLE inventory_count_task (
 id TEXT PRIMARY KEY NOT NULL, org_id TEXT NOT NULL, project_id TEXT NOT NULL, warehouse_id TEXT NOT NULL,
 title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 80), creator_id TEXT NOT NULL, primary_id TEXT NOT NULL, secondary_id TEXT NOT NULL CHECK(primary_id<>secondary_id),
 snapshot_ms BIGINT NOT NULL CHECK(snapshot_ms>=0), business_day TEXT NOT NULL, line_count INTEGER NOT NULL CHECK(line_count BETWEEN 1 AND 200), first_version BIGINT NOT NULL DEFAULT 1 CHECK(first_version=1),
 UNIQUE(org_id,project_id,warehouse_id,id),
 FOREIGN KEY(org_id,project_id,warehouse_id) REFERENCES project_warehouse(org_id,project_id,warehouse_id),
 FOREIGN KEY(org_id,creator_id) REFERENCES app_user(org_id,id), FOREIGN KEY(org_id,primary_id) REFERENCES app_user(org_id,id), FOREIGN KEY(org_id,secondary_id) REFERENCES app_user(org_id,id)
);
CREATE TABLE inventory_count_task_line (
 id TEXT PRIMARY KEY NOT NULL, task_id TEXT NOT NULL, org_id TEXT NOT NULL, project_id TEXT NOT NULL, warehouse_id TEXT NOT NULL,
 source_kind TEXT NOT NULL CHECK(source_kind IN ('PROCUREMENT','REFUSED_RETURN','SIGNED_RETURN')), source_layer_id TEXT NOT NULL, source_round BIGINT NOT NULL CHECK(source_round>=1),
 original_layer_id TEXT NOT NULL REFERENCES cost_layer(id), lot_id TEXT NOT NULL REFERENCES production_lot(id), sku_id TEXT NOT NULL, base_unit_id TEXT NOT NULL, base_unit_version BIGINT NOT NULL CHECK(base_unit_version=1),
 bucket TEXT NOT NULL CHECK(bucket IN ('QUALIFIED','QUARANTINE')), expected_qty_e3 BIGINT NOT NULL CHECK(expected_qty_e3>0), watermark TEXT NOT NULL CHECK(length(watermark)=64),
 UNIQUE(task_id,id), UNIQUE(task_id,source_kind,source_layer_id), CONSTRAINT ic27_layer_round_key UNIQUE(org_id,project_id,warehouse_id,source_kind,source_layer_id,source_round),
 FOREIGN KEY(org_id,project_id,warehouse_id,task_id) REFERENCES inventory_count_task(org_id,project_id,warehouse_id,id)
);
CREATE TABLE inventory_count_event (
 task_id TEXT NOT NULL, version BIGINT NOT NULL CHECK(version BETWEEN 1 AND 4), org_id TEXT NOT NULL, project_id TEXT NOT NULL, warehouse_id TEXT NOT NULL,
 state TEXT NOT NULL CHECK((version=1 AND state='WAIT_PRIMARY') OR (version=2 AND state='WAIT_SECONDARY') OR (version=3 AND state='WAIT_REVIEW') OR
 (version=4 AND state IN ('REVIEWED_MATCH','REVIEWED_VARIANCE','RECOUNT_REQUIRED','STALE_RECOUNT')) OR (version>1 AND state='CANCELLED')),
 actor_id TEXT NOT NULL, occurred_ms BIGINT NOT NULL, business_day TEXT NOT NULL, reason_code TEXT, idem_key TEXT NOT NULL, request_hash TEXT NOT NULL CHECK(length(request_hash)=64), trace_id TEXT NOT NULL,
 PRIMARY KEY(task_id,version), CONSTRAINT ic27_event_key UNIQUE(org_id,project_id,warehouse_id,actor_id,idem_key), FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id),
 FOREIGN KEY(org_id,project_id,warehouse_id,task_id) REFERENCES inventory_count_task(org_id,project_id,warehouse_id,id)
);
CREATE TABLE inventory_count_observation (
 task_id TEXT NOT NULL, line_id TEXT NOT NULL, org_id TEXT NOT NULL, event_version BIGINT NOT NULL, stage TEXT NOT NULL CHECK((stage='PRIMARY' AND event_version=2) OR (stage='SECONDARY' AND event_version=3)),
 actor_id TEXT NOT NULL, actual_count_day TEXT NOT NULL, observed_qty_e3 BIGINT NOT NULL CHECK(observed_qty_e3>=0),
 PRIMARY KEY(task_id,line_id,stage), FOREIGN KEY(task_id,line_id) REFERENCES inventory_count_task_line(task_id,id), FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id),
 FOREIGN KEY(task_id,event_version) REFERENCES inventory_count_event(task_id,version) DEFERRABLE INITIALLY DEFERRED
);
ALTER TABLE inventory_count_task ADD CONSTRAINT ic27_first_event FOREIGN KEY(id,first_version) REFERENCES inventory_count_event(task_id,version) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX count27_scope_idx ON inventory_count_task(org_id,project_id,warehouse_id,id);
CREATE FUNCTION c27_inventory_count_task_line_check() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NOT EXISTS(SELECT 1 FROM cost_layer c JOIN goods_receipt g ON g.id=c.receipt_id AND g.layer_id=c.id AND g.posting_id=c.posting_id
 WHERE c.org_id=NEW.org_id AND c.project_id=NEW.project_id AND c.warehouse_id=NEW.warehouse_id AND c.id=NEW.original_layer_id AND c.lot_id=NEW.lot_id AND c.sku_id=NEW.sku_id AND c.base_unit_id=NEW.base_unit_id AND c.base_unit_version=NEW.base_unit_version
 AND ((NEW.source_kind='PROCUREMENT' AND NEW.source_layer_id=c.id AND NEW.bucket=c.bucket AND NEW.expected_qty_e3=c.qty_e3-COALESCE((SELECT SUM(m.qty_e3) FROM stock_out_move m WHERE m.layer_id=c.id),0))
 OR (NEW.source_kind='REFUSED_RETURN' AND NEW.bucket='QUARANTINE' AND EXISTS(SELECT 1 FROM rejected_return_post_line l JOIN rejected_return_request r ON r.id=l.request_id WHERE r.org_id=c.org_id AND r.project_id=c.project_id AND r.warehouse_id=c.warehouse_id AND l.returned_layer_id=NEW.source_layer_id AND l.original_layer_id=c.id AND l.lot_id=c.lot_id AND l.qty_e3=NEW.expected_qty_e3))
 OR (NEW.source_kind='SIGNED_RETURN' AND NEW.bucket='QUARANTINE' AND EXISTS(SELECT 1 FROM signed_return_post_line l JOIN signed_return_request r ON r.id=l.request_id JOIN s19_transit_source t ON t.transit_line_id=l.transit_line_id JOIN stock_out_move m ON m.id=t.out_move_id WHERE r.org_id=c.org_id AND r.project_id=c.project_id AND r.warehouse_id=c.warehouse_id AND l.returned_layer_id=NEW.source_layer_id AND m.layer_id=c.id AND l.lot_id=c.lot_id AND l.qty_e3=NEW.expected_qty_e3)))) OR EXISTS(SELECT 1 FROM inventory_count_event e WHERE e.task_id=NEW.task_id) OR NEW.source_round<>1+COALESCE((SELECT MAX(l.source_round) FROM inventory_count_task_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.warehouse_id=NEW.warehouse_id AND l.source_kind=NEW.source_kind AND l.source_layer_id=NEW.source_layer_id),0) OR EXISTS(SELECT 1 FROM inventory_count_task_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.warehouse_id=NEW.warehouse_id AND l.source_kind=NEW.source_kind AND l.source_layer_id=NEW.source_layer_id AND NOT EXISTS(SELECT 1 FROM inventory_count_event e WHERE e.task_id=l.task_id AND e.state IN ('CANCELLED','RECOUNT_REQUIRED','STALE_RECOUNT','REVIEWED_MATCH','REVIEWED_VARIANCE'))) THEN RAISE EXCEPTION 'Invalid count journal transition'; END IF; RETURN NEW; END $$;
CREATE TRIGGER c27_inventory_count_task_line_ins BEFORE INSERT ON inventory_count_task_line FOR EACH ROW EXECUTE FUNCTION c27_inventory_count_task_line_check();
CREATE FUNCTION c27_inventory_count_observation_check() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF EXISTS(SELECT 1 FROM inventory_count_event e WHERE e.task_id=NEW.task_id AND e.version>=NEW.event_version) OR NOT EXISTS(SELECT 1 FROM inventory_count_task t WHERE t.id=NEW.task_id AND t.org_id=NEW.org_id AND NEW.actual_count_day>=t.business_day AND ((NEW.stage='PRIMARY' AND NEW.actor_id=t.primary_id) OR (NEW.stage='SECONDARY' AND NEW.actor_id=t.secondary_id))) THEN RAISE EXCEPTION 'Invalid count journal transition'; END IF; RETURN NEW; END $$;
CREATE TRIGGER c27_inventory_count_observation_ins BEFORE INSERT ON inventory_count_observation FOR EACH ROW EXECUTE FUNCTION c27_inventory_count_observation_check();
CREATE FUNCTION c27_inventory_count_event_check() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.version<>1+COALESCE((SELECT MAX(e.version) FROM inventory_count_event e WHERE e.task_id=NEW.task_id),0) OR EXISTS(SELECT 1 FROM inventory_count_event e WHERE e.task_id=NEW.task_id AND (e.state IN ('CANCELLED','RECOUNT_REQUIRED','STALE_RECOUNT','REVIEWED_MATCH','REVIEWED_VARIANCE') OR e.occurred_ms>NEW.occurred_ms)) OR NOT EXISTS(SELECT 1 FROM inventory_count_task t WHERE t.id=NEW.task_id AND t.line_count=(SELECT COUNT(*) FROM inventory_count_task_line l WHERE l.task_id=t.id) AND NEW.occurred_ms>=t.snapshot_ms AND ((NEW.state='WAIT_PRIMARY' AND NEW.actor_id=t.creator_id) OR (NEW.state IN ('WAIT_SECONDARY','WAIT_REVIEW') AND NEW.actor_id=CASE WHEN NEW.version=2 THEN t.primary_id ELSE t.secondary_id END AND t.line_count=(SELECT COUNT(*) FROM inventory_count_observation o WHERE o.task_id=t.id AND o.event_version=NEW.version AND o.actor_id=NEW.actor_id AND o.actual_count_day<=NEW.business_day)) OR NEW.state='CANCELLED' OR (NEW.version=4 AND NEW.actor_id NOT IN(t.primary_id,t.secondary_id)))) THEN RAISE EXCEPTION 'Invalid count journal transition'; END IF; RETURN NEW; END $$;
CREATE TRIGGER c27_inventory_count_event_ins BEFORE INSERT ON inventory_count_event FOR EACH ROW EXECUTE FUNCTION c27_inventory_count_event_check();
CREATE TRIGGER c27_inventory_count_task_frozen BEFORE UPDATE OR DELETE ON inventory_count_task FOR EACH ROW EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER c27_inventory_count_task_trunc BEFORE TRUNCATE ON inventory_count_task FOR EACH STATEMENT EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER c27_inventory_count_task_line_frozen BEFORE UPDATE OR DELETE ON inventory_count_task_line FOR EACH ROW EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER c27_inventory_count_task_line_trunc BEFORE TRUNCATE ON inventory_count_task_line FOR EACH STATEMENT EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER c27_inventory_count_event_frozen BEFORE UPDATE OR DELETE ON inventory_count_event FOR EACH ROW EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER c27_inventory_count_event_trunc BEFORE TRUNCATE ON inventory_count_event FOR EACH STATEMENT EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER c27_inventory_count_observation_frozen BEFORE UPDATE OR DELETE ON inventory_count_observation FOR EACH ROW EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER c27_inventory_count_observation_trunc BEFORE TRUNCATE ON inventory_count_observation FOR EACH STATEMENT EXECUTE FUNCTION i23_immutable_fn();
DROP TRIGGER guard_permission_catalog ON permission;
DROP TRIGGER guard_role_permission_catalog ON role_permission;
INSERT INTO permission(code) VALUES ('inventory.count.read'),('inventory.count.assign'),('inventory.count.record'),('inventory.count.review');
INSERT INTO role_permission(role_code,permission_code) VALUES ('OWNER','inventory.count.read'),('FINANCE','inventory.count.read'),('WAREHOUSE','inventory.count.read'),('OWNER','inventory.count.assign'),('WAREHOUSE','inventory.count.record'),('OWNER','inventory.count.review');
CREATE TRIGGER guard_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();
CREATE TRIGGER guard_role_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON role_permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();
UPDATE app_user SET auth_version=auth_version+1 WHERE EXISTS(SELECT 1 FROM user_role ur WHERE ur.org_id=app_user.org_id AND ur.user_id=app_user.id AND ur.role_code IN ('OWNER','FINANCE','WAREHOUSE'));
COMMIT;
