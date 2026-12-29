-- OA-012-core-B: SKU/immutable unit conversion versions and explicit project relations only.
PRAGMA recursive_triggers=ON;
BEGIN;
CREATE TABLE sku (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
  org_id TEXT NOT NULL REFERENCES organization(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  code TEXT NOT NULL CHECK(length(code) BETWEEN 1 AND 64 AND substr(code,1,1) GLOB '[A-Za-z0-9]' AND code NOT GLOB '*[^A-Za-z0-9_.:-]*'),
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120 AND trim(name)=name AND instr(name,char(0))=0 AND instr(name,char(1))=0 AND instr(name,char(2))=0 AND instr(name,char(3))=0 AND instr(name,char(4))=0 AND instr(name,char(5))=0 AND instr(name,char(6))=0 AND instr(name,char(7))=0 AND instr(name,char(8))=0 AND instr(name,char(9))=0 AND instr(name,char(10))=0 AND instr(name,char(11))=0 AND instr(name,char(12))=0 AND instr(name,char(13))=0 AND instr(name,char(14))=0 AND instr(name,char(15))=0 AND instr(name,char(16))=0 AND instr(name,char(17))=0 AND instr(name,char(18))=0 AND instr(name,char(19))=0 AND instr(name,char(20))=0 AND instr(name,char(21))=0 AND instr(name,char(22))=0 AND instr(name,char(23))=0 AND instr(name,char(24))=0 AND instr(name,char(25))=0 AND instr(name,char(26))=0 AND instr(name,char(27))=0 AND instr(name,char(28))=0 AND instr(name,char(29))=0 AND instr(name,char(30))=0 AND instr(name,char(31))=0 AND instr(name,char(127))=0),
  spec TEXT NOT NULL CHECK(length(spec) BETWEEN 0 AND 200 AND trim(spec)=spec AND instr(spec,char(0))=0 AND instr(spec,char(1))=0 AND instr(spec,char(2))=0 AND instr(spec,char(3))=0 AND instr(spec,char(4))=0 AND instr(spec,char(5))=0 AND instr(spec,char(6))=0 AND instr(spec,char(7))=0 AND instr(spec,char(8))=0 AND instr(spec,char(9))=0 AND instr(spec,char(10))=0 AND instr(spec,char(11))=0 AND instr(spec,char(12))=0 AND instr(spec,char(13))=0 AND instr(spec,char(14))=0 AND instr(spec,char(15))=0 AND instr(spec,char(16))=0 AND instr(spec,char(17))=0 AND instr(spec,char(18))=0 AND instr(spec,char(19))=0 AND instr(spec,char(20))=0 AND instr(spec,char(21))=0 AND instr(spec,char(22))=0 AND instr(spec,char(23))=0 AND instr(spec,char(24))=0 AND instr(spec,char(25))=0 AND instr(spec,char(26))=0 AND instr(spec,char(27))=0 AND instr(spec,char(28))=0 AND instr(spec,char(29))=0 AND instr(spec,char(30))=0 AND instr(spec,char(31))=0 AND instr(spec,char(127))=0),
  status TEXT NOT NULL CHECK(status IN ('ACTIVE','INACTIVE')),
  version BIGINT NOT NULL CHECK(typeof(version)='integer' AND version>=1),
  base_unit_id TEXT NOT NULL CHECK(length(base_unit_id)=36 AND substr(base_unit_id,9,1)='-' AND substr(base_unit_id,14,1)='-' AND substr(base_unit_id,19,1)='-' AND substr(base_unit_id,24,1)='-' AND length(replace(base_unit_id,'-',''))=32 AND replace(base_unit_id,'-','') NOT GLOB '*[^0-9a-f]*'),
  base_version BIGINT NOT NULL DEFAULT 1 CHECK(typeof(base_version)='integer' AND base_version=1),
  UNIQUE(org_id,id), UNIQUE(org_id,code),
  FOREIGN KEY(org_id,id,base_unit_id,base_version) REFERENCES sku_unit_version(org_id,sku_id,unit_id,version) ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE sku_unit (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
  org_id TEXT NOT NULL, sku_id TEXT NOT NULL,
  code TEXT NOT NULL CHECK(length(code) BETWEEN 1 AND 64 AND substr(code,1,1) GLOB '[A-Za-z0-9]' AND code NOT GLOB '*[^A-Za-z0-9_.:-]*'),
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120 AND trim(name)=name AND instr(name,char(0))=0 AND instr(name,char(1))=0 AND instr(name,char(2))=0 AND instr(name,char(3))=0 AND instr(name,char(4))=0 AND instr(name,char(5))=0 AND instr(name,char(6))=0 AND instr(name,char(7))=0 AND instr(name,char(8))=0 AND instr(name,char(9))=0 AND instr(name,char(10))=0 AND instr(name,char(11))=0 AND instr(name,char(12))=0 AND instr(name,char(13))=0 AND instr(name,char(14))=0 AND instr(name,char(15))=0 AND instr(name,char(16))=0 AND instr(name,char(17))=0 AND instr(name,char(18))=0 AND instr(name,char(19))=0 AND instr(name,char(20))=0 AND instr(name,char(21))=0 AND instr(name,char(22))=0 AND instr(name,char(23))=0 AND instr(name,char(24))=0 AND instr(name,char(25))=0 AND instr(name,char(26))=0 AND instr(name,char(27))=0 AND instr(name,char(28))=0 AND instr(name,char(29))=0 AND instr(name,char(30))=0 AND instr(name,char(31))=0 AND instr(name,char(127))=0),
  status TEXT NOT NULL CHECK(status IN ('ACTIVE','INACTIVE')),
  identity_version BIGINT NOT NULL CHECK(typeof(identity_version)='integer' AND identity_version>=1),
  initial_version BIGINT NOT NULL DEFAULT 1 CHECK(typeof(initial_version)='integer' AND initial_version=1),
  UNIQUE(org_id,sku_id,id), UNIQUE(org_id,sku_id,code),
  FOREIGN KEY(org_id,sku_id) REFERENCES sku(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY(org_id,sku_id,id,initial_version) REFERENCES sku_unit_version(org_id,sku_id,unit_id,version) ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE sku_unit_version (
  org_id TEXT NOT NULL, sku_id TEXT NOT NULL, unit_id TEXT NOT NULL,
  version BIGINT NOT NULL CHECK(typeof(version)='integer' AND version>=1),
  effective_from TEXT NOT NULL CHECK(length(effective_from)=10 AND effective_from>='0001-01-01' AND effective_from<='9999-12-31' AND COALESCE(strftime('%Y-%m-%d',effective_from,'+0 days')=effective_from,0)),
  numerator BIGINT NOT NULL CHECK(typeof(numerator)='integer' AND numerator>=1),
  denominator BIGINT NOT NULL CHECK(typeof(denominator)='integer' AND denominator>=1),
  PRIMARY KEY(org_id,sku_id,unit_id,version), UNIQUE(org_id,sku_id,unit_id,effective_from),
  FOREIGN KEY(org_id,sku_id,unit_id) REFERENCES sku_unit(org_id,sku_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE TABLE project_sku (
  org_id TEXT NOT NULL, project_id TEXT NOT NULL, sku_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('ACTIVE','INACTIVE')),
  valid_from TEXT NOT NULL CHECK(length(valid_from)=10 AND valid_from>='0001-01-01' AND valid_from<='9999-12-31' AND COALESCE(strftime('%Y-%m-%d',valid_from,'+0 days')=valid_from,0)),
  valid_until_exclusive TEXT CHECK(valid_until_exclusive IS NULL OR (length(valid_until_exclusive)=10 AND valid_until_exclusive>='0001-01-01' AND valid_until_exclusive<='9999-12-31' AND COALESCE(strftime('%Y-%m-%d',valid_until_exclusive,'+0 days')=valid_until_exclusive,0) AND valid_until_exclusive>valid_from)),
  version BIGINT NOT NULL CHECK(typeof(version)='integer' AND version>=1),
  PRIMARY KEY(org_id,project_id,sku_id),
  FOREIGN KEY(org_id,project_id) REFERENCES project_profile(org_id,project_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY(org_id,sku_id) REFERENCES sku(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX project_sku_sku_idx ON project_sku(org_id,sku_id);
CREATE INDEX project_sku_effective_idx ON project_sku(org_id,project_id,status,valid_from,valid_until_exclusive,sku_id);
CREATE INDEX sku_unit_version_effective_idx ON sku_unit_version(org_id,sku_id,unit_id,effective_from,version);
CREATE TABLE sku_master_audit_event (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
  org_id TEXT NOT NULL, actor_id TEXT NOT NULL,
  request_id TEXT NOT NULL UNIQUE CHECK(length(request_id)=36 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*'),
  operation TEXT NOT NULL CHECK(operation IN ('SKU_CREATE','SKU_PATCH','UNIT_CREATE','UNIT_PATCH','VERSION_APPEND','LINK_CREATE','LINK_PATCH')),
  project_id TEXT, sku_id TEXT NOT NULL, unit_id TEXT, unit_version BIGINT,
  project_kind TEXT CHECK(project_kind IN ('BUSINESS','COMMON_POOL')),
  before_version BIGINT NOT NULL CHECK(typeof(before_version)='integer' AND before_version>=0),
  after_version BIGINT NOT NULL CHECK(typeof(after_version)='integer' AND after_version>=1 AND after_version=before_version+1),
  before_status TEXT NOT NULL CHECK(before_status IN ('NONE','ACTIVE','INACTIVE')),
  after_status TEXT NOT NULL CHECK(after_status IN ('ACTIVE','INACTIVE')),
  changed_mask INTEGER NOT NULL CHECK(typeof(changed_mask)='integer' AND changed_mask BETWEEN 1 AND 511),
  occurred_ms BIGINT NOT NULL CHECK(typeof(occurred_ms)='integer' AND occurred_ms BETWEEN 0 AND 8640000000000000),
  CHECK((operation IN ('LINK_CREATE','LINK_PATCH') AND project_id IS NOT NULL AND project_kind IS NOT NULL AND unit_id IS NULL AND unit_version IS NULL)
    OR (operation='SKU_PATCH' AND project_id IS NULL AND project_kind IS NULL AND unit_id IS NULL AND unit_version IS NULL)
    OR (operation IN ('SKU_CREATE','UNIT_CREATE','UNIT_PATCH','VERSION_APPEND') AND project_id IS NULL AND project_kind IS NULL AND unit_id IS NOT NULL AND
      ((operation IN ('SKU_CREATE','UNIT_CREATE') AND unit_version IS NOT NULL AND unit_version=1)
       OR (operation='UNIT_PATCH' AND unit_version IS NULL) OR (operation='VERSION_APPEND' AND unit_version IS NOT NULL AND unit_version=after_version)))),
  CHECK((operation IN ('SKU_CREATE','UNIT_CREATE','LINK_CREATE') AND before_status='NONE' AND before_version=0)
    OR (operation IN ('SKU_PATCH','UNIT_PATCH','VERSION_APPEND','LINK_PATCH') AND before_status IN ('ACTIVE','INACTIVE') AND before_version>=1)),
  UNIQUE(org_id,actor_id,operation,id),
  FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY(org_id,sku_id) REFERENCES sku(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY(org_id,project_id) REFERENCES project_profile(org_id,project_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY(org_id,project_id,sku_id) REFERENCES project_sku(org_id,project_id,sku_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY(org_id,sku_id,unit_id) REFERENCES sku_unit(org_id,sku_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY(org_id,sku_id,unit_id,unit_version) REFERENCES sku_unit_version(org_id,sku_id,unit_id,version) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX sku_master_audit_company_time_idx ON sku_master_audit_event(org_id,occurred_ms,id);
CREATE TABLE sku_master_command (
  org_id TEXT NOT NULL, actor_id TEXT NOT NULL, operation TEXT NOT NULL,
  idem_key TEXT NOT NULL CHECK(length(idem_key) BETWEEN 1 AND 128 AND substr(idem_key,1,1) GLOB '[A-Za-z0-9]' AND idem_key NOT GLOB '*[^A-Za-z0-9_.:-]*'),
  request_hash TEXT NOT NULL CHECK(length(request_hash)=64 AND request_hash NOT GLOB '*[^0-9a-f]*'),
  audit_id TEXT NOT NULL UNIQUE,
  PRIMARY KEY(org_id,actor_id,operation,idem_key),
  FOREIGN KEY(org_id,actor_id,operation,audit_id) REFERENCES sku_master_audit_event(org_id,actor_id,operation,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
-- Append only the two approved actions and exactly their role mappings, then restore fixed catalog guards.
DROP TRIGGER guard_permission_insert;
DROP TRIGGER guard_role_permission_insert;
INSERT INTO permission(code) VALUES ('master.sku.read'), ('master.sku.maintain');
INSERT INTO role_permission(role_code,permission_code) VALUES ('OWNER','master.sku.read'), ('FINANCE','master.sku.read'), ('ADMIN','master.sku.read'), ('WAREHOUSE','master.sku.read'), ('PURCHASER','master.sku.read'), ('SALESPERSON','master.sku.read'), ('OWNER','master.sku.maintain');
CREATE TRIGGER guard_permission_insert BEFORE INSERT ON permission BEGIN SELECT RAISE(ABORT,'RBAC catalog is migration-owned'); END;
CREATE TRIGGER guard_role_permission_insert BEFORE INSERT ON role_permission BEGIN SELECT RAISE(ABORT,'RBAC catalog is migration-owned'); END;
UPDATE app_user SET auth_version=auth_version+1 WHERE EXISTS(SELECT 1 FROM user_role ur WHERE ur.org_id=app_user.org_id AND ur.user_id=app_user.id AND ur.role_code IN ('OWNER','FINANCE','ADMIN','WAREHOUSE','PURCHASER','SALESPERSON'));
CREATE TRIGGER guard_sku_insert BEFORE INSERT ON sku WHEN NEW.version<>1 OR EXISTS(SELECT 1 FROM sku s WHERE s.id=NEW.id OR (s.org_id=NEW.org_id AND s.code=NEW.code)) BEGIN SELECT RAISE(ABORT,'SKU initial version or identity conflict'); END;
CREATE TRIGGER guard_sku_update BEFORE UPDATE ON sku WHEN NEW.id IS NOT OLD.id OR NEW.org_id IS NOT OLD.org_id OR NEW.code IS NOT OLD.code OR NEW.base_unit_id IS NOT OLD.base_unit_id OR NEW.base_version IS NOT OLD.base_version OR NEW.version<>OLD.version+1 BEGIN SELECT RAISE(ABORT,'SKU immutable identity / CAS'); END;
CREATE TRIGGER guard_sku_delete BEFORE DELETE ON sku BEGIN SELECT RAISE(ABORT,'Disable SKU instead of deletion'); END;
CREATE TRIGGER guard_sku_unit_insert BEFORE INSERT ON sku_unit WHEN NEW.identity_version<>1 OR EXISTS(SELECT 1 FROM sku_unit u WHERE u.id=NEW.id OR (u.org_id=NEW.org_id AND u.sku_id=NEW.sku_id AND u.code=NEW.code)) OR (EXISTS(SELECT 1 FROM sku s WHERE s.org_id=NEW.org_id AND s.id=NEW.sku_id AND s.base_unit_id=NEW.id) AND NEW.status<>'ACTIVE') BEGIN SELECT RAISE(ABORT,'Unit initial version or identity conflict / base active'); END;
CREATE TRIGGER guard_sku_unit_update BEFORE UPDATE ON sku_unit WHEN NEW.id IS NOT OLD.id OR NEW.org_id IS NOT OLD.org_id OR NEW.sku_id IS NOT OLD.sku_id OR NEW.code IS NOT OLD.code OR NEW.name IS NOT OLD.name OR NEW.initial_version IS NOT OLD.initial_version OR NEW.identity_version<>OLD.identity_version+1 OR EXISTS(SELECT 1 FROM sku s WHERE s.org_id=NEW.org_id AND s.id=NEW.sku_id AND s.base_unit_id=NEW.id) BEGIN SELECT RAISE(ABORT,'Unit identity immutable / base immutable / CAS'); END;
CREATE TRIGGER guard_sku_unit_delete BEFORE DELETE ON sku_unit BEGIN SELECT RAISE(ABORT,'Disable alternative unit instead of delete'); END;
CREATE TRIGGER guard_sku_unit_version_insert BEFORE INSERT ON sku_unit_version WHEN NEW.version<>COALESCE((SELECT MAX(v.version) FROM sku_unit_version v WHERE v.org_id=NEW.org_id AND v.sku_id=NEW.sku_id AND v.unit_id=NEW.unit_id),0)+1 OR EXISTS(SELECT 1 FROM sku_unit_version v WHERE v.org_id=NEW.org_id AND v.sku_id=NEW.sku_id AND v.unit_id=NEW.unit_id AND v.effective_from>=NEW.effective_from) OR (EXISTS(SELECT 1 FROM sku s WHERE s.org_id=NEW.org_id AND s.id=NEW.sku_id AND s.base_unit_id=NEW.unit_id) AND (NEW.version<>1 OR NEW.numerator<>1 OR NEW.denominator<>1)) OR (NOT EXISTS(SELECT 1 FROM sku s WHERE s.org_id=NEW.org_id AND s.id=NEW.sku_id AND s.base_unit_id=NEW.unit_id) AND NOT EXISTS(SELECT 1 FROM sku s JOIN sku_unit_version v ON v.org_id=s.org_id AND v.sku_id=s.id AND v.unit_id=s.base_unit_id AND v.version=s.base_version WHERE s.org_id=NEW.org_id AND s.id=NEW.sku_id AND v.effective_from<=NEW.effective_from)) BEGIN SELECT RAISE(ABORT,'Invalid immutable unit version sequence or base'); END;
CREATE TRIGGER guard_sku_unit_version_ratio BEFORE INSERT ON sku_unit_version
WHEN (WITH RECURSIVE euclid(a,b) AS (SELECT NEW.numerator,NEW.denominator UNION ALL SELECT b,a%b FROM euclid WHERE b<>0) SELECT a FROM euclid WHERE b=0)<>1
BEGIN SELECT RAISE(ABORT,'Unit ratio must be reduced'); END;
CREATE TRIGGER guard_sku_unit_version_update BEFORE UPDATE ON sku_unit_version BEGIN SELECT RAISE(ABORT,'Conversion history immutable'); END;
CREATE TRIGGER guard_sku_unit_version_delete BEFORE DELETE ON sku_unit_version BEGIN SELECT RAISE(ABORT,'Conversion history immutable'); END;
CREATE TRIGGER guard_project_sku_insert BEFORE INSERT ON project_sku WHEN NEW.version<>1 OR EXISTS(SELECT 1 FROM project_sku s WHERE s.org_id=NEW.org_id AND s.project_id=NEW.project_id AND s.sku_id=NEW.sku_id) OR NOT EXISTS(SELECT 1 FROM project_profile p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.kind IN ('BUSINESS','COMMON_POOL') AND p.status='ACTIVE') OR NOT EXISTS(SELECT 1 FROM sku s WHERE s.org_id=NEW.org_id AND s.id=NEW.sku_id AND s.status='ACTIVE') BEGIN SELECT RAISE(ABORT,'Project SKU must be active and eligible'); END;
CREATE TRIGGER guard_project_sku_update BEFORE UPDATE ON project_sku WHEN NEW.org_id IS NOT OLD.org_id OR NEW.project_id IS NOT OLD.project_id OR NEW.sku_id IS NOT OLD.sku_id OR NEW.version<>OLD.version+1 OR (NEW.status='ACTIVE' AND (NOT EXISTS(SELECT 1 FROM project_profile p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.kind IN ('BUSINESS','COMMON_POOL') AND p.status='ACTIVE') OR NOT EXISTS(SELECT 1 FROM sku s WHERE s.org_id=NEW.org_id AND s.id=NEW.sku_id AND s.status='ACTIVE'))) BEGIN SELECT RAISE(ABORT,'Project SKU identity immutable / active parents / CAS'); END;
CREATE TRIGGER guard_project_sku_delete BEFORE DELETE ON project_sku BEGIN SELECT RAISE(ABORT,'Disable project SKU instead of delete'); END;
CREATE TRIGGER guard_sku_master_audit_event_replace BEFORE INSERT ON sku_master_audit_event WHEN EXISTS(SELECT 1 FROM sku_master_audit_event a WHERE a.id=NEW.id OR a.request_id=NEW.request_id) BEGIN SELECT RAISE(ABORT,'SKU history conflict'); END;
CREATE TRIGGER guard_sku_master_audit_event_update BEFORE UPDATE ON sku_master_audit_event BEGIN SELECT RAISE(ABORT,'SKU history immutable'); END;
CREATE TRIGGER guard_sku_master_audit_event_delete BEFORE DELETE ON sku_master_audit_event BEGIN SELECT RAISE(ABORT,'SKU history immutable'); END;
CREATE TRIGGER guard_sku_master_command_replace BEFORE INSERT ON sku_master_command WHEN EXISTS(SELECT 1 FROM sku_master_command a WHERE a.audit_id=NEW.audit_id OR (a.org_id=NEW.org_id AND a.actor_id=NEW.actor_id AND a.operation=NEW.operation AND a.idem_key=NEW.idem_key)) BEGIN SELECT RAISE(ABORT,'SKU history conflict'); END;
CREATE TRIGGER guard_sku_master_command_update BEFORE UPDATE ON sku_master_command BEGIN SELECT RAISE(ABORT,'SKU history immutable'); END;
CREATE TRIGGER guard_sku_master_command_delete BEFORE DELETE ON sku_master_command BEGIN SELECT RAISE(ABORT,'SKU history immutable'); END;
COMMIT;
