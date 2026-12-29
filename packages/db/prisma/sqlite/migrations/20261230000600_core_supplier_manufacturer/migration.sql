-- OA-012-core-C1: canonical supplier and actual manufacturer identities, explicit procurement channels. No quality decision or evidence records.
PRAGMA recursive_triggers=ON;
BEGIN;
CREATE TABLE supplier (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
  org_id TEXT NOT NULL REFERENCES organization(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  code TEXT NOT NULL CHECK(length(code) BETWEEN 1 AND 64 AND substr(code,1,1) GLOB '[A-Za-z0-9]' AND code NOT GLOB '*[^A-Za-z0-9_.:-]*'),
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120 AND trim(name)=name AND instr(name,char(0))=0 AND instr(name,char(1))=0 AND instr(name,char(2))=0 AND instr(name,char(3))=0 AND instr(name,char(4))=0 AND instr(name,char(5))=0 AND instr(name,char(6))=0 AND instr(name,char(7))=0 AND instr(name,char(8))=0 AND instr(name,char(9))=0 AND instr(name,char(10))=0 AND instr(name,char(11))=0 AND instr(name,char(12))=0 AND instr(name,char(13))=0 AND instr(name,char(14))=0 AND instr(name,char(15))=0 AND instr(name,char(16))=0 AND instr(name,char(17))=0 AND instr(name,char(18))=0 AND instr(name,char(19))=0 AND instr(name,char(20))=0 AND instr(name,char(21))=0 AND instr(name,char(22))=0 AND instr(name,char(23))=0 AND instr(name,char(24))=0 AND instr(name,char(25))=0 AND instr(name,char(26))=0 AND instr(name,char(27))=0 AND instr(name,char(28))=0 AND instr(name,char(29))=0 AND instr(name,char(30))=0 AND instr(name,char(31))=0 AND instr(name,char(127))=0),
  status TEXT NOT NULL CHECK(status IN ('ACTIVE','INACTIVE')),
  version BIGINT NOT NULL CHECK(typeof(version)='integer' AND version>=1),
  UNIQUE(org_id,id), UNIQUE(org_id,code)
);
CREATE TABLE manufacturer (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
  org_id TEXT NOT NULL REFERENCES organization(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  code TEXT NOT NULL CHECK(length(code) BETWEEN 1 AND 64 AND substr(code,1,1) GLOB '[A-Za-z0-9]' AND code NOT GLOB '*[^A-Za-z0-9_.:-]*'),
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120 AND trim(name)=name AND instr(name,char(0))=0 AND instr(name,char(1))=0 AND instr(name,char(2))=0 AND instr(name,char(3))=0 AND instr(name,char(4))=0 AND instr(name,char(5))=0 AND instr(name,char(6))=0 AND instr(name,char(7))=0 AND instr(name,char(8))=0 AND instr(name,char(9))=0 AND instr(name,char(10))=0 AND instr(name,char(11))=0 AND instr(name,char(12))=0 AND instr(name,char(13))=0 AND instr(name,char(14))=0 AND instr(name,char(15))=0 AND instr(name,char(16))=0 AND instr(name,char(17))=0 AND instr(name,char(18))=0 AND instr(name,char(19))=0 AND instr(name,char(20))=0 AND instr(name,char(21))=0 AND instr(name,char(22))=0 AND instr(name,char(23))=0 AND instr(name,char(24))=0 AND instr(name,char(25))=0 AND instr(name,char(26))=0 AND instr(name,char(27))=0 AND instr(name,char(28))=0 AND instr(name,char(29))=0 AND instr(name,char(30))=0 AND instr(name,char(31))=0 AND instr(name,char(127))=0),
  status TEXT NOT NULL CHECK(status IN ('ACTIVE','INACTIVE')),
  version BIGINT NOT NULL CHECK(typeof(version)='integer' AND version>=1),
  UNIQUE(org_id,id), UNIQUE(org_id,code)
);
CREATE TABLE project_supplier (
  org_id TEXT NOT NULL, project_id TEXT NOT NULL, supplier_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('ACTIVE','INACTIVE')),
  valid_from TEXT NOT NULL CHECK(length(valid_from)=10 AND valid_from>='0001-01-01' AND valid_from<='9999-12-31' AND COALESCE(strftime('%Y-%m-%d',valid_from,'+0 days')=valid_from,0)),
  valid_until_exclusive TEXT CHECK(valid_until_exclusive IS NULL OR (length(valid_until_exclusive)=10 AND valid_until_exclusive>='0001-01-01' AND valid_until_exclusive<='9999-12-31' AND COALESCE(strftime('%Y-%m-%d',valid_until_exclusive,'+0 days')=valid_until_exclusive,0) AND valid_until_exclusive>valid_from)),
  version BIGINT NOT NULL CHECK(typeof(version)='integer' AND version>=1),
  PRIMARY KEY(org_id,project_id,supplier_id),
  FOREIGN KEY(org_id,project_id) REFERENCES project_profile(org_id,project_id) ON DELETE RESTRICT ON UPDATE RESTRICT, FOREIGN KEY(org_id,supplier_id) REFERENCES supplier(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE TABLE supplier_manufacturer (
  org_id TEXT NOT NULL, supplier_id TEXT NOT NULL, manufacturer_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('ACTIVE','INACTIVE')),
  valid_from TEXT NOT NULL CHECK(length(valid_from)=10 AND valid_from>='0001-01-01' AND valid_from<='9999-12-31' AND COALESCE(strftime('%Y-%m-%d',valid_from,'+0 days')=valid_from,0)),
  valid_until_exclusive TEXT CHECK(valid_until_exclusive IS NULL OR (length(valid_until_exclusive)=10 AND valid_until_exclusive>='0001-01-01' AND valid_until_exclusive<='9999-12-31' AND COALESCE(strftime('%Y-%m-%d',valid_until_exclusive,'+0 days')=valid_until_exclusive,0) AND valid_until_exclusive>valid_from)),
  version BIGINT NOT NULL CHECK(typeof(version)='integer' AND version>=1),
  PRIMARY KEY(org_id,supplier_id,manufacturer_id),
  FOREIGN KEY(org_id,supplier_id) REFERENCES supplier(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT, FOREIGN KEY(org_id,manufacturer_id) REFERENCES manufacturer(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX project_supplier_supplier_idx ON project_supplier(org_id,supplier_id);
CREATE INDEX project_supplier_effective_idx ON project_supplier(org_id,project_id,status,valid_from,valid_until_exclusive,supplier_id);
CREATE INDEX supplier_manufacturer_manufacturer_idx ON supplier_manufacturer(org_id,manufacturer_id);
CREATE INDEX supplier_manufacturer_effective_idx ON supplier_manufacturer(org_id,supplier_id,status,valid_from,valid_until_exclusive,manufacturer_id);
CREATE TABLE party_master_audit_event (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
  org_id TEXT NOT NULL, actor_id TEXT NOT NULL,
  request_id TEXT NOT NULL UNIQUE CHECK(length(request_id)=36 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*'),
  operation TEXT NOT NULL CHECK(operation IN ('SUPPLIER_CREATE','SUPPLIER_PATCH','MANUFACTURER_CREATE','MANUFACTURER_PATCH','PROJECT_LINK_CREATE','PROJECT_LINK_PATCH','CHANNEL_LINK_CREATE','CHANNEL_LINK_PATCH')),
  project_id TEXT, supplier_id TEXT, manufacturer_id TEXT,
  project_kind TEXT CHECK(project_kind IN ('BUSINESS','COMMON_POOL')),
  before_version BIGINT NOT NULL CHECK(typeof(before_version)='integer' AND before_version>=0),
  after_version BIGINT NOT NULL CHECK(typeof(after_version)='integer' AND after_version>=1 AND after_version=before_version+1),
  before_status TEXT NOT NULL CHECK(before_status IN ('NONE','ACTIVE','INACTIVE')),
  after_status TEXT NOT NULL CHECK(after_status IN ('ACTIVE','INACTIVE')),
  changed_mask INTEGER NOT NULL CHECK(typeof(changed_mask)='integer' AND changed_mask BETWEEN 1 AND 63),
  occurred_ms BIGINT NOT NULL CHECK(typeof(occurred_ms)='integer' AND occurred_ms BETWEEN 0 AND 8640000000000000),
  CHECK((operation IN ('SUPPLIER_CREATE','SUPPLIER_PATCH') AND supplier_id IS NOT NULL AND manufacturer_id IS NULL AND project_id IS NULL AND project_kind IS NULL)
    OR (operation IN ('MANUFACTURER_CREATE','MANUFACTURER_PATCH') AND manufacturer_id IS NOT NULL AND supplier_id IS NULL AND project_id IS NULL AND project_kind IS NULL)
    OR (operation IN ('PROJECT_LINK_CREATE','PROJECT_LINK_PATCH') AND project_id IS NOT NULL AND project_kind IS NOT NULL AND supplier_id IS NOT NULL AND manufacturer_id IS NULL)
    OR (operation IN ('CHANNEL_LINK_CREATE','CHANNEL_LINK_PATCH') AND project_id IS NULL AND project_kind IS NULL AND supplier_id IS NOT NULL AND manufacturer_id IS NOT NULL)),
  CHECK((operation IN ('SUPPLIER_CREATE','MANUFACTURER_CREATE','PROJECT_LINK_CREATE','CHANNEL_LINK_CREATE') AND before_status='NONE' AND before_version=0)
    OR (operation IN ('SUPPLIER_PATCH','MANUFACTURER_PATCH','PROJECT_LINK_PATCH','CHANNEL_LINK_PATCH') AND before_status IN ('ACTIVE','INACTIVE') AND before_version>=1)),
  UNIQUE(org_id,actor_id,operation,id),
  FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY(org_id,supplier_id) REFERENCES supplier(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY(org_id,manufacturer_id) REFERENCES manufacturer(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY(org_id,project_id) REFERENCES project_profile(org_id,project_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY(org_id,project_id,supplier_id) REFERENCES project_supplier(org_id,project_id,supplier_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY(org_id,supplier_id,manufacturer_id) REFERENCES supplier_manufacturer(org_id,supplier_id,manufacturer_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX party_master_audit_company_time_idx ON party_master_audit_event(org_id,occurred_ms,id);
CREATE TABLE party_master_command (
  org_id TEXT NOT NULL, actor_id TEXT NOT NULL, operation TEXT NOT NULL,
  idem_key TEXT NOT NULL CHECK(length(idem_key) BETWEEN 1 AND 128 AND substr(idem_key,1,1) GLOB '[A-Za-z0-9]' AND idem_key NOT GLOB '*[^A-Za-z0-9_.:-]*'),
  request_hash TEXT NOT NULL CHECK(length(request_hash)=64 AND request_hash NOT GLOB '*[^0-9a-f]*'),
  audit_id TEXT NOT NULL UNIQUE,
  PRIMARY KEY(org_id,actor_id,operation,idem_key),
  FOREIGN KEY(org_id,actor_id,operation,audit_id) REFERENCES party_master_audit_event(org_id,actor_id,operation,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
-- Only OWNER receives the new canonical maintenance action. Old supplier.read/supplier.maintain remain unchanged.
DROP TRIGGER guard_permission_insert;
DROP TRIGGER guard_role_permission_insert;
INSERT INTO permission(code) VALUES ('master.party.maintain');
INSERT INTO role_permission(role_code,permission_code) VALUES ('OWNER','master.party.maintain');
CREATE TRIGGER guard_permission_insert BEFORE INSERT ON permission BEGIN SELECT RAISE(ABORT,'RBAC catalog is migration-owned'); END;
CREATE TRIGGER guard_role_permission_insert BEFORE INSERT ON role_permission BEGIN SELECT RAISE(ABORT,'RBAC catalog is migration-owned'); END;
UPDATE app_user SET auth_version=auth_version+1 WHERE EXISTS(SELECT 1 FROM user_role ur WHERE ur.org_id=app_user.org_id AND ur.user_id=app_user.id AND ur.role_code='OWNER');
CREATE TRIGGER guard_supplier_insert BEFORE INSERT ON supplier WHEN NEW.version<>1 OR EXISTS(SELECT 1 FROM supplier p WHERE p.id=NEW.id OR (p.org_id=NEW.org_id AND p.code=NEW.code)) BEGIN SELECT RAISE(ABORT,'Party initial version or identity conflict'); END;
CREATE TRIGGER guard_supplier_update BEFORE UPDATE ON supplier WHEN NEW.id IS NOT OLD.id OR NEW.org_id IS NOT OLD.org_id OR NEW.code IS NOT OLD.code OR NEW.version<>OLD.version+1 BEGIN SELECT RAISE(ABORT,'Party identity immutable / CAS'); END;
CREATE TRIGGER guard_supplier_delete BEFORE DELETE ON supplier BEGIN SELECT RAISE(ABORT,'Disable party instead of delete'); END;
CREATE TRIGGER guard_manufacturer_insert BEFORE INSERT ON manufacturer WHEN NEW.version<>1 OR EXISTS(SELECT 1 FROM manufacturer p WHERE p.id=NEW.id OR (p.org_id=NEW.org_id AND p.code=NEW.code)) BEGIN SELECT RAISE(ABORT,'Party initial version or identity conflict'); END;
CREATE TRIGGER guard_manufacturer_update BEFORE UPDATE ON manufacturer WHEN NEW.id IS NOT OLD.id OR NEW.org_id IS NOT OLD.org_id OR NEW.code IS NOT OLD.code OR NEW.version<>OLD.version+1 BEGIN SELECT RAISE(ABORT,'Party identity immutable / CAS'); END;
CREATE TRIGGER guard_manufacturer_delete BEFORE DELETE ON manufacturer BEGIN SELECT RAISE(ABORT,'Disable party instead of delete'); END;
CREATE TRIGGER guard_project_supplier_insert BEFORE INSERT ON project_supplier WHEN NEW.version<>1 OR EXISTS(SELECT 1 FROM project_supplier p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.supplier_id=NEW.supplier_id) OR NOT EXISTS(SELECT 1 FROM project_profile p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.kind IN ('BUSINESS','COMMON_POOL') AND p.status='ACTIVE') OR NOT EXISTS(SELECT 1 FROM supplier s WHERE s.org_id=NEW.org_id AND s.id=NEW.supplier_id AND s.status='ACTIVE') BEGIN SELECT RAISE(ABORT,'New relationship requires active eligible parents'); END;
CREATE TRIGGER guard_project_supplier_update BEFORE UPDATE ON project_supplier WHEN NEW.org_id IS NOT OLD.org_id OR NEW.project_id IS NOT OLD.project_id OR NEW.supplier_id IS NOT OLD.supplier_id OR NEW.version<>OLD.version+1 OR (NEW.status='ACTIVE' AND (NOT EXISTS(SELECT 1 FROM project_profile p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.kind IN ('BUSINESS','COMMON_POOL') AND p.status='ACTIVE') OR NOT EXISTS(SELECT 1 FROM supplier s WHERE s.org_id=NEW.org_id AND s.id=NEW.supplier_id AND s.status='ACTIVE'))) BEGIN SELECT RAISE(ABORT,'Party relationship immutable identity / active parents / CAS'); END;
CREATE TRIGGER guard_project_supplier_delete BEFORE DELETE ON project_supplier BEGIN SELECT RAISE(ABORT,'Disable party relationship instead of delete'); END;
CREATE TRIGGER guard_supplier_manufacturer_insert BEFORE INSERT ON supplier_manufacturer WHEN NEW.version<>1 OR EXISTS(SELECT 1 FROM supplier_manufacturer p WHERE p.org_id=NEW.org_id AND p.supplier_id=NEW.supplier_id AND p.manufacturer_id=NEW.manufacturer_id) OR NOT EXISTS(SELECT 1 FROM supplier s WHERE s.org_id=NEW.org_id AND s.id=NEW.supplier_id AND s.status='ACTIVE') OR NOT EXISTS(SELECT 1 FROM manufacturer m WHERE m.org_id=NEW.org_id AND m.id=NEW.manufacturer_id AND m.status='ACTIVE') BEGIN SELECT RAISE(ABORT,'New relationship requires active eligible parents'); END;
CREATE TRIGGER guard_supplier_manufacturer_update BEFORE UPDATE ON supplier_manufacturer WHEN NEW.org_id IS NOT OLD.org_id OR NEW.supplier_id IS NOT OLD.supplier_id OR NEW.manufacturer_id IS NOT OLD.manufacturer_id OR NEW.version<>OLD.version+1 OR (NEW.status='ACTIVE' AND (NOT EXISTS(SELECT 1 FROM supplier s WHERE s.org_id=NEW.org_id AND s.id=NEW.supplier_id AND s.status='ACTIVE') OR NOT EXISTS(SELECT 1 FROM manufacturer m WHERE m.org_id=NEW.org_id AND m.id=NEW.manufacturer_id AND m.status='ACTIVE'))) BEGIN SELECT RAISE(ABORT,'Party relationship immutable identity / active parents / CAS'); END;
CREATE TRIGGER guard_supplier_manufacturer_delete BEFORE DELETE ON supplier_manufacturer BEGIN SELECT RAISE(ABORT,'Disable party relationship instead of delete'); END;
CREATE TRIGGER guard_party_master_audit_event_replace BEFORE INSERT ON party_master_audit_event WHEN EXISTS(SELECT 1 FROM party_master_audit_event p WHERE p.id=NEW.id OR p.request_id=NEW.request_id) BEGIN SELECT RAISE(ABORT,'Party history conflict'); END;
CREATE TRIGGER guard_party_master_audit_event_update BEFORE UPDATE ON party_master_audit_event BEGIN SELECT RAISE(ABORT,'Party history immutable'); END;
CREATE TRIGGER guard_party_master_audit_event_delete BEFORE DELETE ON party_master_audit_event BEGIN SELECT RAISE(ABORT,'Party history immutable'); END;
CREATE TRIGGER guard_party_master_command_replace BEFORE INSERT ON party_master_command WHEN EXISTS(SELECT 1 FROM party_master_command p WHERE p.audit_id=NEW.audit_id OR (p.org_id=NEW.org_id AND p.actor_id=NEW.actor_id AND p.operation=NEW.operation AND p.idem_key=NEW.idem_key)) BEGIN SELECT RAISE(ABORT,'Party history conflict'); END;
CREATE TRIGGER guard_party_master_command_update BEFORE UPDATE ON party_master_command BEGIN SELECT RAISE(ABORT,'Party history immutable'); END;
CREATE TRIGGER guard_party_master_command_delete BEFORE DELETE ON party_master_command BEGIN SELECT RAISE(ABORT,'Party history immutable'); END;
COMMIT;
