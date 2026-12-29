-- OA-012-core-C2: extend the original warehouse anchor, no guessed default profile and no member grants.

BEGIN;
CREATE TABLE warehouse_profile (
  org_id TEXT NOT NULL, warehouse_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120 AND btrim(name)=name AND name !~ '[[:cntrl:]]' AND strpos(name,chr(1))=0 AND strpos(name,chr(2))=0 AND strpos(name,chr(3))=0 AND strpos(name,chr(4))=0 AND strpos(name,chr(5))=0 AND strpos(name,chr(6))=0 AND strpos(name,chr(7))=0 AND strpos(name,chr(8))=0 AND strpos(name,chr(9))=0 AND strpos(name,chr(10))=0 AND strpos(name,chr(11))=0 AND strpos(name,chr(12))=0 AND strpos(name,chr(13))=0 AND strpos(name,chr(14))=0 AND strpos(name,chr(15))=0 AND strpos(name,chr(16))=0 AND strpos(name,chr(17))=0 AND strpos(name,chr(18))=0 AND strpos(name,chr(19))=0 AND strpos(name,chr(20))=0 AND strpos(name,chr(21))=0 AND strpos(name,chr(22))=0 AND strpos(name,chr(23))=0 AND strpos(name,chr(24))=0 AND strpos(name,chr(25))=0 AND strpos(name,chr(26))=0 AND strpos(name,chr(27))=0 AND strpos(name,chr(28))=0 AND strpos(name,chr(29))=0 AND strpos(name,chr(30))=0 AND strpos(name,chr(31))=0 AND strpos(name,chr(127))=0),
  status TEXT NOT NULL CHECK(status IN ('ACTIVE','INACTIVE')),
  valid_from TEXT NOT NULL CHECK(valid_from ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND valid_from>='0001-01-01' AND valid_from<='9999-12-31' AND to_char(valid_from::date,'YYYY-MM-DD')=valid_from),
  valid_until_exclusive TEXT CHECK(valid_until_exclusive IS NULL OR (valid_until_exclusive ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND valid_until_exclusive>='0001-01-01' AND valid_until_exclusive<='9999-12-31' AND to_char(valid_until_exclusive::date,'YYYY-MM-DD')=valid_until_exclusive AND valid_until_exclusive>valid_from)),
  version BIGINT NOT NULL CHECK(version>=1),
  PRIMARY KEY(org_id,warehouse_id),
  FOREIGN KEY(org_id,warehouse_id) REFERENCES warehouse(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX warehouse_profile_active_idx ON warehouse_profile(org_id,status,valid_from,valid_until_exclusive,warehouse_id);
CREATE TABLE project_warehouse (
  org_id TEXT NOT NULL, project_id TEXT NOT NULL, warehouse_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('ACTIVE','INACTIVE')),
  valid_from TEXT NOT NULL CHECK(valid_from ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND valid_from>='0001-01-01' AND valid_from<='9999-12-31' AND to_char(valid_from::date,'YYYY-MM-DD')=valid_from),
  valid_until_exclusive TEXT CHECK(valid_until_exclusive IS NULL OR (valid_until_exclusive ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND valid_until_exclusive>='0001-01-01' AND valid_until_exclusive<='9999-12-31' AND to_char(valid_until_exclusive::date,'YYYY-MM-DD')=valid_until_exclusive AND valid_until_exclusive>valid_from)),
  version BIGINT NOT NULL CHECK(version>=1),
  PRIMARY KEY(org_id,project_id,warehouse_id),
  FOREIGN KEY(org_id,project_id) REFERENCES project_profile(org_id,project_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY(org_id,warehouse_id) REFERENCES warehouse_profile(org_id,warehouse_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX project_warehouse_target_idx ON project_warehouse(org_id,warehouse_id);
CREATE INDEX project_warehouse_effective_idx ON project_warehouse(org_id,project_id,status,valid_from,valid_until_exclusive,warehouse_id);
CREATE TABLE warehouse_master_audit_event (
  id TEXT PRIMARY KEY NOT NULL CHECK(id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  org_id TEXT NOT NULL, actor_id TEXT NOT NULL,
  request_id TEXT NOT NULL UNIQUE CHECK(request_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  operation TEXT NOT NULL CHECK(operation IN ('WAREHOUSE_CREATE','WAREHOUSE_PATCH','LINK_CREATE','LINK_PATCH')),
  warehouse_id TEXT NOT NULL, project_id TEXT,
  project_kind TEXT CHECK(project_kind IN ('BUSINESS','COMMON_POOL')),
  before_version BIGINT NOT NULL CHECK(before_version>=0),
  after_version BIGINT NOT NULL CHECK(after_version>=1 AND after_version=before_version+1),
  before_status TEXT NOT NULL CHECK(before_status IN ('NONE','UNCONFIGURED','ACTIVE','INACTIVE')),
  after_status TEXT NOT NULL CHECK(after_status IN ('ACTIVE','INACTIVE')),
  changed_mask INTEGER NOT NULL CHECK(changed_mask BETWEEN 1 AND 63),
  occurred_ms BIGINT NOT NULL CHECK(occurred_ms BETWEEN 0 AND 8640000000000000),
  CHECK((operation IN ('WAREHOUSE_CREATE','WAREHOUSE_PATCH') AND project_id IS NULL AND project_kind IS NULL)
    OR (operation IN ('LINK_CREATE','LINK_PATCH') AND project_id IS NOT NULL AND project_kind IS NOT NULL)),
  CHECK((operation IN ('WAREHOUSE_CREATE','LINK_CREATE') AND before_status='NONE' AND before_version=0)
    OR (operation='WAREHOUSE_PATCH' AND before_status='UNCONFIGURED' AND before_version=0)
    OR (operation IN ('WAREHOUSE_PATCH','LINK_PATCH') AND before_status IN ('ACTIVE','INACTIVE') AND before_version>=1)),
  UNIQUE(org_id,actor_id,operation,id),
  FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY(org_id,warehouse_id) REFERENCES warehouse_profile(org_id,warehouse_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY(org_id,project_id) REFERENCES project_profile(org_id,project_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY(org_id,project_id,warehouse_id) REFERENCES project_warehouse(org_id,project_id,warehouse_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX warehouse_master_audit_company_time_idx ON warehouse_master_audit_event(org_id,occurred_ms,id);
CREATE TABLE warehouse_master_command (
  org_id TEXT NOT NULL, actor_id TEXT NOT NULL, operation TEXT NOT NULL,
  idem_key TEXT NOT NULL CHECK(idem_key ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$'),
  request_hash TEXT NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
  audit_id TEXT NOT NULL UNIQUE,
  PRIMARY KEY(org_id,actor_id,operation,idem_key),
  FOREIGN KEY(org_id,actor_id,operation,audit_id) REFERENCES warehouse_master_audit_event(org_id,actor_id,operation,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
-- Two fixed actions, exact existing catalogue protections restored in the same migration.
DROP TRIGGER guard_permission_catalog ON permission;
DROP TRIGGER guard_role_permission_catalog ON role_permission;
INSERT INTO permission(code) VALUES ('master.warehouse.read'), ('master.warehouse.maintain');
INSERT INTO role_permission(role_code,permission_code) VALUES ('OWNER','master.warehouse.read'), ('FINANCE','master.warehouse.read'), ('WAREHOUSE','master.warehouse.read'), ('PURCHASER','master.warehouse.read'), ('SALESPERSON','master.warehouse.read'), ('OWNER','master.warehouse.maintain');
CREATE TRIGGER guard_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();
CREATE TRIGGER guard_role_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON role_permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();
UPDATE app_user SET auth_version=auth_version+1 WHERE EXISTS(SELECT 1 FROM user_role ur WHERE ur.org_id=app_user.org_id AND ur.user_id=app_user.id AND ur.role_code IN ('OWNER','FINANCE','WAREHOUSE','PURCHASER','SALESPERSON'));
CREATE TRIGGER guard_warehouse_identity_mutation BEFORE UPDATE OR DELETE ON warehouse FOR EACH ROW EXECUTE FUNCTION reject_master_mutation();
CREATE FUNCTION guard_warehouse_profile_transition() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Disable warehouse or relation instead of deleting'; END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.version<>1 THEN RAISE EXCEPTION 'Invalid warehouse initial version or scope'; END IF;
  ELSE
    IF NEW.org_id IS DISTINCT FROM OLD.org_id OR NEW.warehouse_id IS DISTINCT FROM OLD.warehouse_id OR NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'Warehouse immutable identity / CAS / active parent constraint'; END IF;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER guard_warehouse_profile_transition BEFORE INSERT OR UPDATE OR DELETE ON warehouse_profile FOR EACH ROW EXECUTE FUNCTION guard_warehouse_profile_transition();
CREATE FUNCTION guard_project_warehouse_transition() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Disable warehouse or relation instead of deleting'; END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.version<>1 OR NOT EXISTS(SELECT 1 FROM project_profile p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.kind IN ('BUSINESS','COMMON_POOL') AND p.status='ACTIVE') OR NOT EXISTS(SELECT 1 FROM warehouse_profile w WHERE w.org_id=NEW.org_id AND w.warehouse_id=NEW.warehouse_id AND w.status='ACTIVE') THEN RAISE EXCEPTION 'Invalid warehouse initial version or scope'; END IF;
  ELSE
    IF NEW.org_id IS DISTINCT FROM OLD.org_id OR NEW.project_id IS DISTINCT FROM OLD.project_id OR NEW.warehouse_id IS DISTINCT FROM OLD.warehouse_id OR NEW.version<>OLD.version+1 OR (NEW.status='ACTIVE' AND (NOT EXISTS(SELECT 1 FROM project_profile p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.kind IN ('BUSINESS','COMMON_POOL') AND p.status='ACTIVE') OR NOT EXISTS(SELECT 1 FROM warehouse_profile w WHERE w.org_id=NEW.org_id AND w.warehouse_id=NEW.warehouse_id AND w.status='ACTIVE'))) THEN RAISE EXCEPTION 'Warehouse immutable identity / CAS / active parent constraint'; END IF;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER guard_project_warehouse_transition BEFORE INSERT OR UPDATE OR DELETE ON project_warehouse FOR EACH ROW EXECUTE FUNCTION guard_project_warehouse_transition();
CREATE TRIGGER guard_warehouse_master_audit_event_mutation BEFORE UPDATE OR DELETE ON warehouse_master_audit_event FOR EACH ROW EXECUTE FUNCTION reject_master_mutation();
CREATE TRIGGER guard_warehouse_master_command_mutation BEFORE UPDATE OR DELETE ON warehouse_master_command FOR EACH ROW EXECUTE FUNCTION reject_master_mutation();
COMMIT;
