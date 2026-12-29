-- OA-012-core-C2: extend the original warehouse anchor, no guessed default profile and no member grants.
PRAGMA recursive_triggers=ON;
BEGIN;
CREATE TABLE warehouse_profile (
  org_id TEXT NOT NULL, warehouse_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120 AND trim(name)=name AND instr(name,char(0))=0 AND instr(name,char(1))=0 AND instr(name,char(2))=0 AND instr(name,char(3))=0 AND instr(name,char(4))=0 AND instr(name,char(5))=0 AND instr(name,char(6))=0 AND instr(name,char(7))=0 AND instr(name,char(8))=0 AND instr(name,char(9))=0 AND instr(name,char(10))=0 AND instr(name,char(11))=0 AND instr(name,char(12))=0 AND instr(name,char(13))=0 AND instr(name,char(14))=0 AND instr(name,char(15))=0 AND instr(name,char(16))=0 AND instr(name,char(17))=0 AND instr(name,char(18))=0 AND instr(name,char(19))=0 AND instr(name,char(20))=0 AND instr(name,char(21))=0 AND instr(name,char(22))=0 AND instr(name,char(23))=0 AND instr(name,char(24))=0 AND instr(name,char(25))=0 AND instr(name,char(26))=0 AND instr(name,char(27))=0 AND instr(name,char(28))=0 AND instr(name,char(29))=0 AND instr(name,char(30))=0 AND instr(name,char(31))=0 AND instr(name,char(127))=0),
  status TEXT NOT NULL CHECK(status IN ('ACTIVE','INACTIVE')),
  valid_from TEXT NOT NULL CHECK(length(valid_from)=10 AND valid_from>='0001-01-01' AND valid_from<='9999-12-31' AND COALESCE(strftime('%Y-%m-%d',valid_from,'+0 days')=valid_from,0)),
  valid_until_exclusive TEXT CHECK(valid_until_exclusive IS NULL OR (length(valid_until_exclusive)=10 AND valid_until_exclusive>='0001-01-01' AND valid_until_exclusive<='9999-12-31' AND COALESCE(strftime('%Y-%m-%d',valid_until_exclusive,'+0 days')=valid_until_exclusive,0) AND valid_until_exclusive>valid_from)),
  version BIGINT NOT NULL CHECK(typeof(version)='integer' AND version>=1),
  PRIMARY KEY(org_id,warehouse_id),
  FOREIGN KEY(org_id,warehouse_id) REFERENCES warehouse(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX warehouse_profile_active_idx ON warehouse_profile(org_id,status,valid_from,valid_until_exclusive,warehouse_id);
CREATE TABLE project_warehouse (
  org_id TEXT NOT NULL, project_id TEXT NOT NULL, warehouse_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('ACTIVE','INACTIVE')),
  valid_from TEXT NOT NULL CHECK(length(valid_from)=10 AND valid_from>='0001-01-01' AND valid_from<='9999-12-31' AND COALESCE(strftime('%Y-%m-%d',valid_from,'+0 days')=valid_from,0)),
  valid_until_exclusive TEXT CHECK(valid_until_exclusive IS NULL OR (length(valid_until_exclusive)=10 AND valid_until_exclusive>='0001-01-01' AND valid_until_exclusive<='9999-12-31' AND COALESCE(strftime('%Y-%m-%d',valid_until_exclusive,'+0 days')=valid_until_exclusive,0) AND valid_until_exclusive>valid_from)),
  version BIGINT NOT NULL CHECK(typeof(version)='integer' AND version>=1),
  PRIMARY KEY(org_id,project_id,warehouse_id),
  FOREIGN KEY(org_id,project_id) REFERENCES project_profile(org_id,project_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY(org_id,warehouse_id) REFERENCES warehouse_profile(org_id,warehouse_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX project_warehouse_target_idx ON project_warehouse(org_id,warehouse_id);
CREATE INDEX project_warehouse_effective_idx ON project_warehouse(org_id,project_id,status,valid_from,valid_until_exclusive,warehouse_id);
CREATE TABLE warehouse_master_audit_event (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
  org_id TEXT NOT NULL, actor_id TEXT NOT NULL,
  request_id TEXT NOT NULL UNIQUE CHECK(length(request_id)=36 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*'),
  operation TEXT NOT NULL CHECK(operation IN ('WAREHOUSE_CREATE','WAREHOUSE_PATCH','LINK_CREATE','LINK_PATCH')),
  warehouse_id TEXT NOT NULL, project_id TEXT,
  project_kind TEXT CHECK(project_kind IN ('BUSINESS','COMMON_POOL')),
  before_version BIGINT NOT NULL CHECK(typeof(before_version)='integer' AND before_version>=0),
  after_version BIGINT NOT NULL CHECK(typeof(after_version)='integer' AND after_version>=1 AND after_version=before_version+1),
  before_status TEXT NOT NULL CHECK(before_status IN ('NONE','UNCONFIGURED','ACTIVE','INACTIVE')),
  after_status TEXT NOT NULL CHECK(after_status IN ('ACTIVE','INACTIVE')),
  changed_mask INTEGER NOT NULL CHECK(typeof(changed_mask)='integer' AND changed_mask BETWEEN 1 AND 63),
  occurred_ms BIGINT NOT NULL CHECK(typeof(occurred_ms)='integer' AND occurred_ms BETWEEN 0 AND 8640000000000000),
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
  idem_key TEXT NOT NULL CHECK(length(idem_key) BETWEEN 1 AND 128 AND substr(idem_key,1,1) GLOB '[A-Za-z0-9]' AND idem_key NOT GLOB '*[^A-Za-z0-9_.:-]*'),
  request_hash TEXT NOT NULL CHECK(length(request_hash)=64 AND request_hash NOT GLOB '*[^0-9a-f]*'),
  audit_id TEXT NOT NULL UNIQUE,
  PRIMARY KEY(org_id,actor_id,operation,idem_key),
  FOREIGN KEY(org_id,actor_id,operation,audit_id) REFERENCES warehouse_master_audit_event(org_id,actor_id,operation,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
-- Two fixed actions, exact existing catalogue protections restored in the same migration.
DROP TRIGGER guard_permission_insert;
DROP TRIGGER guard_role_permission_insert;
INSERT INTO permission(code) VALUES ('master.warehouse.read'), ('master.warehouse.maintain');
INSERT INTO role_permission(role_code,permission_code) VALUES ('OWNER','master.warehouse.read'), ('FINANCE','master.warehouse.read'), ('WAREHOUSE','master.warehouse.read'), ('PURCHASER','master.warehouse.read'), ('SALESPERSON','master.warehouse.read'), ('OWNER','master.warehouse.maintain');
CREATE TRIGGER guard_permission_insert BEFORE INSERT ON permission BEGIN SELECT RAISE(ABORT,'RBAC catalog is migration-owned'); END;
CREATE TRIGGER guard_role_permission_insert BEFORE INSERT ON role_permission BEGIN SELECT RAISE(ABORT,'RBAC catalog is migration-owned'); END;
UPDATE app_user SET auth_version=auth_version+1 WHERE EXISTS(SELECT 1 FROM user_role ur WHERE ur.org_id=app_user.org_id AND ur.user_id=app_user.id AND ur.role_code IN ('OWNER','FINANCE','WAREHOUSE','PURCHASER','SALESPERSON'));
CREATE TRIGGER guard_warehouse_replace BEFORE INSERT ON warehouse WHEN EXISTS(SELECT 1 FROM warehouse w WHERE w.id=NEW.id OR (w.org_id=NEW.org_id AND w.code=NEW.code)) BEGIN SELECT RAISE(ABORT,'Warehouse anchor identity conflict'); END;
CREATE TRIGGER guard_warehouse_update BEFORE UPDATE ON warehouse BEGIN SELECT RAISE(ABORT,'Warehouse anchor immutable'); END;
CREATE TRIGGER guard_warehouse_delete BEFORE DELETE ON warehouse BEGIN SELECT RAISE(ABORT,'Disable profile instead of deleting warehouse'); END;
CREATE TRIGGER guard_warehouse_profile_insert BEFORE INSERT ON warehouse_profile WHEN NEW.version<>1 OR EXISTS(SELECT 1 FROM warehouse_profile w WHERE w.org_id=NEW.org_id AND w.warehouse_id=NEW.warehouse_id) BEGIN SELECT RAISE(ABORT,'Warehouse profile initial version or identity conflict'); END;
CREATE TRIGGER guard_warehouse_profile_update BEFORE UPDATE ON warehouse_profile WHEN NEW.org_id IS NOT OLD.org_id OR NEW.warehouse_id IS NOT OLD.warehouse_id OR NEW.version<>OLD.version+1 BEGIN SELECT RAISE(ABORT,'Warehouse profile immutable identity / CAS'); END;
CREATE TRIGGER guard_warehouse_profile_delete BEFORE DELETE ON warehouse_profile BEGIN SELECT RAISE(ABORT,'Disable warehouse profile instead of delete'); END;
CREATE TRIGGER guard_project_warehouse_insert BEFORE INSERT ON project_warehouse WHEN NEW.version<>1 OR EXISTS(SELECT 1 FROM project_warehouse w WHERE w.org_id=NEW.org_id AND w.project_id=NEW.project_id AND w.warehouse_id=NEW.warehouse_id) OR NOT EXISTS(SELECT 1 FROM project_profile p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.kind IN ('BUSINESS','COMMON_POOL') AND p.status='ACTIVE') OR NOT EXISTS(SELECT 1 FROM warehouse_profile w WHERE w.org_id=NEW.org_id AND w.warehouse_id=NEW.warehouse_id AND w.status='ACTIVE') BEGIN SELECT RAISE(ABORT,'New project warehouse requires active eligible parents'); END;
CREATE TRIGGER guard_project_warehouse_update BEFORE UPDATE ON project_warehouse WHEN NEW.org_id IS NOT OLD.org_id OR NEW.project_id IS NOT OLD.project_id OR NEW.warehouse_id IS NOT OLD.warehouse_id OR NEW.version<>OLD.version+1 OR (NEW.status='ACTIVE' AND (NOT EXISTS(SELECT 1 FROM project_profile p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.kind IN ('BUSINESS','COMMON_POOL') AND p.status='ACTIVE') OR NOT EXISTS(SELECT 1 FROM warehouse_profile w WHERE w.org_id=NEW.org_id AND w.warehouse_id=NEW.warehouse_id AND w.status='ACTIVE'))) BEGIN SELECT RAISE(ABORT,'Warehouse relation immutable identity / active parents / CAS'); END;
CREATE TRIGGER guard_project_warehouse_delete BEFORE DELETE ON project_warehouse BEGIN SELECT RAISE(ABORT,'Disable project warehouse instead of delete'); END;
CREATE TRIGGER guard_warehouse_master_audit_event_replace BEFORE INSERT ON warehouse_master_audit_event WHEN EXISTS(SELECT 1 FROM warehouse_master_audit_event w WHERE w.id=NEW.id OR w.request_id=NEW.request_id) BEGIN SELECT RAISE(ABORT,'Warehouse history conflict'); END;
CREATE TRIGGER guard_warehouse_master_audit_event_update BEFORE UPDATE ON warehouse_master_audit_event BEGIN SELECT RAISE(ABORT,'Warehouse history immutable'); END;
CREATE TRIGGER guard_warehouse_master_audit_event_delete BEFORE DELETE ON warehouse_master_audit_event BEGIN SELECT RAISE(ABORT,'Warehouse history immutable'); END;
CREATE TRIGGER guard_warehouse_master_command_replace BEFORE INSERT ON warehouse_master_command WHEN EXISTS(SELECT 1 FROM warehouse_master_command w WHERE w.audit_id=NEW.audit_id OR (w.org_id=NEW.org_id AND w.actor_id=NEW.actor_id AND w.operation=NEW.operation AND w.idem_key=NEW.idem_key)) BEGIN SELECT RAISE(ABORT,'Warehouse history conflict'); END;
CREATE TRIGGER guard_warehouse_master_command_update BEFORE UPDATE ON warehouse_master_command BEGIN SELECT RAISE(ABORT,'Warehouse history immutable'); END;
CREATE TRIGGER guard_warehouse_master_command_delete BEFORE DELETE ON warehouse_master_command BEGIN SELECT RAISE(ABORT,'Warehouse history immutable'); END;
COMMIT;
