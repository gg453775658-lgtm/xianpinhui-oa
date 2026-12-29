-- OA-012-core-A: append project/customer master data, no existing anchors inferred or seeded.
PRAGMA recursive_triggers=ON;
BEGIN;
CREATE TABLE project_profile (
  org_id TEXT NOT NULL, project_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120 AND trim(name)=name AND instr(name,char(0))=0 AND instr(name,char(1))=0 AND instr(name,char(2))=0 AND instr(name,char(3))=0 AND instr(name,char(4))=0 AND instr(name,char(5))=0 AND instr(name,char(6))=0 AND instr(name,char(7))=0 AND instr(name,char(8))=0 AND instr(name,char(9))=0 AND instr(name,char(10))=0 AND instr(name,char(11))=0 AND instr(name,char(12))=0 AND instr(name,char(13))=0 AND instr(name,char(14))=0 AND instr(name,char(15))=0 AND instr(name,char(16))=0 AND instr(name,char(17))=0 AND instr(name,char(18))=0 AND instr(name,char(19))=0 AND instr(name,char(20))=0 AND instr(name,char(21))=0 AND instr(name,char(22))=0 AND instr(name,char(23))=0 AND instr(name,char(24))=0 AND instr(name,char(25))=0 AND instr(name,char(26))=0 AND instr(name,char(27))=0 AND instr(name,char(28))=0 AND instr(name,char(29))=0 AND instr(name,char(30))=0 AND instr(name,char(31))=0 AND instr(name,char(127))=0),
  kind TEXT NOT NULL CHECK(kind IN ('BUSINESS','COMMON_POOL','OVERHEAD')),
  status TEXT NOT NULL CHECK(status IN ('ACTIVE','INACTIVE')),
  valid_from TEXT NOT NULL CHECK(length(valid_from)=10 AND valid_from>='0001-01-01' AND valid_from<='9999-12-31' AND COALESCE(strftime('%Y-%m-%d',valid_from,'+0 days')=valid_from,0)),
  valid_until_exclusive TEXT CHECK(valid_until_exclusive IS NULL OR (length(valid_until_exclusive)=10 AND valid_until_exclusive>='0001-01-01' AND valid_until_exclusive<='9999-12-31' AND COALESCE(strftime('%Y-%m-%d',valid_until_exclusive,'+0 days')=valid_until_exclusive,0) AND valid_until_exclusive>valid_from)),
  version BIGINT NOT NULL CHECK(typeof(version)='integer' AND version>=1),
  PRIMARY KEY(org_id,project_id),
  FOREIGN KEY(org_id,project_id) REFERENCES project(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX project_profile_system_kind_uq ON project_profile(org_id,kind) WHERE kind IN ('COMMON_POOL','OVERHEAD');
CREATE INDEX project_profile_active_idx ON project_profile(org_id,status,valid_from,valid_until_exclusive,project_id);
CREATE TABLE customer (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
  org_id TEXT NOT NULL REFERENCES organization(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  code TEXT NOT NULL CHECK(length(code) BETWEEN 1 AND 64 AND substr(code,1,1) GLOB '[A-Za-z0-9]' AND code NOT GLOB '*[^A-Za-z0-9_.:-]*'),
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120 AND trim(name)=name AND instr(name,char(0))=0 AND instr(name,char(1))=0 AND instr(name,char(2))=0 AND instr(name,char(3))=0 AND instr(name,char(4))=0 AND instr(name,char(5))=0 AND instr(name,char(6))=0 AND instr(name,char(7))=0 AND instr(name,char(8))=0 AND instr(name,char(9))=0 AND instr(name,char(10))=0 AND instr(name,char(11))=0 AND instr(name,char(12))=0 AND instr(name,char(13))=0 AND instr(name,char(14))=0 AND instr(name,char(15))=0 AND instr(name,char(16))=0 AND instr(name,char(17))=0 AND instr(name,char(18))=0 AND instr(name,char(19))=0 AND instr(name,char(20))=0 AND instr(name,char(21))=0 AND instr(name,char(22))=0 AND instr(name,char(23))=0 AND instr(name,char(24))=0 AND instr(name,char(25))=0 AND instr(name,char(26))=0 AND instr(name,char(27))=0 AND instr(name,char(28))=0 AND instr(name,char(29))=0 AND instr(name,char(30))=0 AND instr(name,char(31))=0 AND instr(name,char(127))=0),
  status TEXT NOT NULL CHECK(status IN ('ACTIVE','INACTIVE')),
  version BIGINT NOT NULL CHECK(typeof(version)='integer' AND version>=1),
  UNIQUE(org_id,id), UNIQUE(org_id,code)
);
CREATE TABLE project_customer (
  org_id TEXT NOT NULL, project_id TEXT NOT NULL, customer_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('ACTIVE','INACTIVE')),
  valid_from TEXT NOT NULL CHECK(length(valid_from)=10 AND valid_from>='0001-01-01' AND valid_from<='9999-12-31' AND COALESCE(strftime('%Y-%m-%d',valid_from,'+0 days')=valid_from,0)),
  valid_until_exclusive TEXT CHECK(valid_until_exclusive IS NULL OR (length(valid_until_exclusive)=10 AND valid_until_exclusive>='0001-01-01' AND valid_until_exclusive<='9999-12-31' AND COALESCE(strftime('%Y-%m-%d',valid_until_exclusive,'+0 days')=valid_until_exclusive,0) AND valid_until_exclusive>valid_from)),
  version BIGINT NOT NULL CHECK(typeof(version)='integer' AND version>=1),
  PRIMARY KEY(org_id,project_id,customer_id),
  FOREIGN KEY(org_id,project_id) REFERENCES project_profile(org_id,project_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY(org_id,customer_id) REFERENCES customer(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX project_customer_customer_idx ON project_customer(org_id,customer_id);
CREATE INDEX project_customer_effective_idx ON project_customer(org_id,project_id,status,valid_from,valid_until_exclusive,customer_id);
CREATE TABLE master_audit_event (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
  org_id TEXT NOT NULL, actor_id TEXT NOT NULL,
  request_id TEXT NOT NULL UNIQUE CHECK(length(request_id)=36 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*'),
  operation TEXT NOT NULL CHECK(operation IN ('PROJECT_CREATE','PROJECT_PATCH','CUSTOMER_CREATE','CUSTOMER_PATCH','LINK_CREATE','LINK_PATCH')),
  project_id TEXT, customer_id TEXT,
  project_kind TEXT CHECK(project_kind IN ('BUSINESS','COMMON_POOL','OVERHEAD')),
  before_version BIGINT NOT NULL CHECK(typeof(before_version)='integer' AND before_version>=0),
  after_version BIGINT NOT NULL CHECK(typeof(after_version)='integer' AND after_version>=1 AND after_version=before_version+1),
  before_status TEXT NOT NULL CHECK(before_status IN ('NONE','UNCONFIGURED','ACTIVE','INACTIVE')),
  after_status TEXT NOT NULL CHECK(after_status IN ('ACTIVE','INACTIVE')),
  changed_mask INTEGER NOT NULL CHECK(typeof(changed_mask)='integer' AND changed_mask BETWEEN 1 AND 127),
  occurred_ms BIGINT NOT NULL CHECK(typeof(occurred_ms)='integer' AND occurred_ms BETWEEN 0 AND 8640000000000000),
  CHECK((operation IN ('PROJECT_CREATE','PROJECT_PATCH') AND project_id IS NOT NULL AND customer_id IS NULL AND project_kind IS NOT NULL)
    OR (operation IN ('CUSTOMER_CREATE','CUSTOMER_PATCH') AND project_id IS NULL AND customer_id IS NOT NULL AND project_kind IS NULL)
    OR (operation IN ('LINK_CREATE','LINK_PATCH') AND project_id IS NOT NULL AND customer_id IS NOT NULL AND project_kind='BUSINESS' AND project_kind IS NOT NULL)),
  CHECK((operation IN ('PROJECT_CREATE','CUSTOMER_CREATE','LINK_CREATE') AND before_status='NONE' AND before_version=0)
    OR (operation='PROJECT_PATCH' AND before_status='UNCONFIGURED' AND before_version=0)
    OR (operation IN ('PROJECT_PATCH','CUSTOMER_PATCH','LINK_PATCH') AND before_status IN ('ACTIVE','INACTIVE') AND before_version>=1)),
  UNIQUE(org_id,actor_id,operation,id),
  FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY(org_id,project_id) REFERENCES project_profile(org_id,project_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY(org_id,customer_id) REFERENCES customer(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY(org_id,project_id,customer_id) REFERENCES project_customer(org_id,project_id,customer_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX master_audit_company_time_idx ON master_audit_event(org_id,occurred_ms,id);
CREATE TABLE master_command (
  org_id TEXT NOT NULL, actor_id TEXT NOT NULL, operation TEXT NOT NULL,
  idem_key TEXT NOT NULL CHECK(length(idem_key) BETWEEN 1 AND 128 AND substr(idem_key,1,1) GLOB '[A-Za-z0-9]' AND idem_key NOT GLOB '*[^A-Za-z0-9_.:-]*'),
  request_hash TEXT NOT NULL CHECK(length(request_hash)=64 AND request_hash NOT GLOB '*[^0-9a-f]*'),
  audit_id TEXT NOT NULL UNIQUE,
  PRIMARY KEY(org_id,actor_id,operation,idem_key),
  FOREIGN KEY(org_id,actor_id,operation,audit_id) REFERENCES master_audit_event(org_id,actor_id,operation,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- Migration-owned permission catalogue: append these four actions only, then restore protection.
DROP TRIGGER guard_permission_insert;
DROP TRIGGER guard_role_permission_insert;
INSERT INTO permission(code) VALUES ('master.project.read'), ('master.customer.read'), ('master.project.maintain'), ('master.customer.maintain');
INSERT INTO role_permission(role_code,permission_code) VALUES ('OWNER','master.project.read'), ('FINANCE','master.project.read'), ('ADMIN','master.project.read'), ('WAREHOUSE','master.project.read'), ('PURCHASER','master.project.read'), ('SALESPERSON','master.project.read'), ('OWNER','master.customer.read'), ('FINANCE','master.customer.read'), ('SALESPERSON','master.customer.read'), ('OWNER','master.project.maintain'), ('OWNER','master.customer.maintain');
CREATE TRIGGER guard_permission_insert BEFORE INSERT ON permission BEGIN SELECT RAISE(ABORT,'RBAC catalog is migration-owned'); END;
CREATE TRIGGER guard_role_permission_insert BEFORE INSERT ON role_permission BEGIN SELECT RAISE(ABORT,'RBAC catalog is migration-owned'); END;
UPDATE app_user SET auth_version=auth_version+1
WHERE EXISTS(SELECT 1 FROM user_role ur WHERE ur.org_id=app_user.org_id AND ur.user_id=app_user.id AND ur.role_code IN ('OWNER','FINANCE','ADMIN','WAREHOUSE','PURCHASER','SALESPERSON'));
CREATE TRIGGER guard_project_identity_update BEFORE UPDATE ON project BEGIN SELECT RAISE(ABORT,'Project identity immutable'); END;
CREATE TRIGGER guard_project_delete BEFORE DELETE ON project BEGIN SELECT RAISE(ABORT,'Disable master data instead of deleting'); END;
CREATE TRIGGER guard_project_replace BEFORE INSERT ON project WHEN EXISTS(SELECT 1 FROM project p WHERE p.id=NEW.id OR (p.org_id=NEW.org_id AND p.code=NEW.code))
BEGIN SELECT RAISE(ABORT,'Project identity conflict'); END;
CREATE TRIGGER guard_project_profile_insert BEFORE INSERT ON project_profile WHEN NEW.version<>1 OR EXISTS(SELECT 1 FROM project_profile p WHERE p.org_id=NEW.org_id AND (p.project_id=NEW.project_id OR (NEW.kind IN ('COMMON_POOL','OVERHEAD') AND p.kind=NEW.kind)))
BEGIN SELECT RAISE(ABORT,'Master identity conflict or invalid initial version/scope'); END;
CREATE TRIGGER guard_project_profile_update BEFORE UPDATE ON project_profile WHEN NEW.org_id IS NOT OLD.org_id OR NEW.project_id IS NOT OLD.project_id OR NEW.kind IS NOT OLD.kind OR NEW.version<>OLD.version+1
BEGIN SELECT RAISE(ABORT,'Master identity immutable / CAS version'); END;
CREATE TRIGGER guard_project_profile_delete BEFORE DELETE ON project_profile
BEGIN SELECT RAISE(ABORT,'Disable master data instead of deleting'); END;
CREATE TRIGGER guard_customer_insert BEFORE INSERT ON customer WHEN NEW.version<>1 OR EXISTS(SELECT 1 FROM customer c WHERE c.id=NEW.id OR (c.org_id=NEW.org_id AND c.code=NEW.code))
BEGIN SELECT RAISE(ABORT,'Master identity conflict or invalid initial version/scope'); END;
CREATE TRIGGER guard_customer_update BEFORE UPDATE ON customer WHEN NEW.org_id IS NOT OLD.org_id OR NEW.id IS NOT OLD.id OR NEW.code IS NOT OLD.code OR NEW.version<>OLD.version+1
BEGIN SELECT RAISE(ABORT,'Master identity immutable / CAS version'); END;
CREATE TRIGGER guard_customer_delete BEFORE DELETE ON customer
BEGIN SELECT RAISE(ABORT,'Disable master data instead of deleting'); END;
CREATE TRIGGER guard_project_customer_insert BEFORE INSERT ON project_customer WHEN NEW.version<>1 OR EXISTS(SELECT 1 FROM project_customer c WHERE c.org_id=NEW.org_id AND c.project_id=NEW.project_id AND c.customer_id=NEW.customer_id) OR NOT EXISTS(SELECT 1 FROM project_profile p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.kind='BUSINESS' AND p.status='ACTIVE') OR NOT EXISTS(SELECT 1 FROM customer c WHERE c.org_id=NEW.org_id AND c.id=NEW.customer_id AND c.status='ACTIVE')
BEGIN SELECT RAISE(ABORT,'Master identity conflict or invalid initial version/scope'); END;
CREATE TRIGGER guard_project_customer_update BEFORE UPDATE ON project_customer WHEN NEW.org_id IS NOT OLD.org_id OR NEW.project_id IS NOT OLD.project_id OR NEW.customer_id IS NOT OLD.customer_id OR NEW.version<>OLD.version+1 OR (NEW.status='ACTIVE' AND (NOT EXISTS(SELECT 1 FROM project_profile p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.kind='BUSINESS' AND p.status='ACTIVE') OR NOT EXISTS(SELECT 1 FROM customer c WHERE c.org_id=NEW.org_id AND c.id=NEW.customer_id AND c.status='ACTIVE')))
BEGIN SELECT RAISE(ABORT,'Master identity immutable / CAS version'); END;
CREATE TRIGGER guard_project_customer_delete BEFORE DELETE ON project_customer
BEGIN SELECT RAISE(ABORT,'Disable master data instead of deleting'); END;
CREATE TRIGGER guard_master_audit_event_replace BEFORE INSERT ON master_audit_event WHEN EXISTS(SELECT 1 FROM master_audit_event a WHERE a.id=NEW.id OR a.request_id=NEW.request_id)
BEGIN SELECT RAISE(ABORT,'Master append-only identity conflict'); END;
CREATE TRIGGER guard_master_audit_event_update BEFORE UPDATE ON master_audit_event BEGIN SELECT RAISE(ABORT,'Master append-only record'); END;
CREATE TRIGGER guard_master_audit_event_delete BEFORE DELETE ON master_audit_event BEGIN SELECT RAISE(ABORT,'Master append-only record'); END;
CREATE TRIGGER guard_master_command_replace BEFORE INSERT ON master_command WHEN EXISTS(SELECT 1 FROM master_command a WHERE a.audit_id=NEW.audit_id OR (a.org_id=NEW.org_id AND a.actor_id=NEW.actor_id AND a.operation=NEW.operation AND a.idem_key=NEW.idem_key))
BEGIN SELECT RAISE(ABORT,'Master append-only identity conflict'); END;
CREATE TRIGGER guard_master_command_update BEFORE UPDATE ON master_command BEGIN SELECT RAISE(ABORT,'Master append-only record'); END;
CREATE TRIGGER guard_master_command_delete BEFORE DELETE ON master_command BEGIN SELECT RAISE(ABORT,'Master append-only record'); END;
COMMIT;
