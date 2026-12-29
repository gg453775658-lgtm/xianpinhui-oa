-- OA-012-core-B: SKU/immutable unit conversion versions and explicit project relations only.

BEGIN;
CREATE TABLE sku (
  id TEXT PRIMARY KEY NOT NULL CHECK(id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  org_id TEXT NOT NULL REFERENCES organization(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  code TEXT NOT NULL CHECK(code ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$'),
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120 AND btrim(name)=name AND name !~ '[[:cntrl:]]' AND strpos(name,chr(1))=0 AND strpos(name,chr(2))=0 AND strpos(name,chr(3))=0 AND strpos(name,chr(4))=0 AND strpos(name,chr(5))=0 AND strpos(name,chr(6))=0 AND strpos(name,chr(7))=0 AND strpos(name,chr(8))=0 AND strpos(name,chr(9))=0 AND strpos(name,chr(10))=0 AND strpos(name,chr(11))=0 AND strpos(name,chr(12))=0 AND strpos(name,chr(13))=0 AND strpos(name,chr(14))=0 AND strpos(name,chr(15))=0 AND strpos(name,chr(16))=0 AND strpos(name,chr(17))=0 AND strpos(name,chr(18))=0 AND strpos(name,chr(19))=0 AND strpos(name,chr(20))=0 AND strpos(name,chr(21))=0 AND strpos(name,chr(22))=0 AND strpos(name,chr(23))=0 AND strpos(name,chr(24))=0 AND strpos(name,chr(25))=0 AND strpos(name,chr(26))=0 AND strpos(name,chr(27))=0 AND strpos(name,chr(28))=0 AND strpos(name,chr(29))=0 AND strpos(name,chr(30))=0 AND strpos(name,chr(31))=0 AND strpos(name,chr(127))=0),
  spec TEXT NOT NULL CHECK(length(spec) BETWEEN 0 AND 200 AND btrim(spec)=spec AND spec !~ '[[:cntrl:]]' AND strpos(spec,chr(1))=0 AND strpos(spec,chr(2))=0 AND strpos(spec,chr(3))=0 AND strpos(spec,chr(4))=0 AND strpos(spec,chr(5))=0 AND strpos(spec,chr(6))=0 AND strpos(spec,chr(7))=0 AND strpos(spec,chr(8))=0 AND strpos(spec,chr(9))=0 AND strpos(spec,chr(10))=0 AND strpos(spec,chr(11))=0 AND strpos(spec,chr(12))=0 AND strpos(spec,chr(13))=0 AND strpos(spec,chr(14))=0 AND strpos(spec,chr(15))=0 AND strpos(spec,chr(16))=0 AND strpos(spec,chr(17))=0 AND strpos(spec,chr(18))=0 AND strpos(spec,chr(19))=0 AND strpos(spec,chr(20))=0 AND strpos(spec,chr(21))=0 AND strpos(spec,chr(22))=0 AND strpos(spec,chr(23))=0 AND strpos(spec,chr(24))=0 AND strpos(spec,chr(25))=0 AND strpos(spec,chr(26))=0 AND strpos(spec,chr(27))=0 AND strpos(spec,chr(28))=0 AND strpos(spec,chr(29))=0 AND strpos(spec,chr(30))=0 AND strpos(spec,chr(31))=0 AND strpos(spec,chr(127))=0),
  status TEXT NOT NULL CHECK(status IN ('ACTIVE','INACTIVE')),
  version BIGINT NOT NULL CHECK(version>=1),
  base_unit_id TEXT NOT NULL CHECK(base_unit_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  base_version BIGINT NOT NULL DEFAULT 1 CHECK(base_version=1),
  UNIQUE(org_id,id), UNIQUE(org_id,code)
);
CREATE TABLE sku_unit (
  id TEXT PRIMARY KEY NOT NULL CHECK(id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  org_id TEXT NOT NULL, sku_id TEXT NOT NULL,
  code TEXT NOT NULL CHECK(code ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$'),
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120 AND btrim(name)=name AND name !~ '[[:cntrl:]]' AND strpos(name,chr(1))=0 AND strpos(name,chr(2))=0 AND strpos(name,chr(3))=0 AND strpos(name,chr(4))=0 AND strpos(name,chr(5))=0 AND strpos(name,chr(6))=0 AND strpos(name,chr(7))=0 AND strpos(name,chr(8))=0 AND strpos(name,chr(9))=0 AND strpos(name,chr(10))=0 AND strpos(name,chr(11))=0 AND strpos(name,chr(12))=0 AND strpos(name,chr(13))=0 AND strpos(name,chr(14))=0 AND strpos(name,chr(15))=0 AND strpos(name,chr(16))=0 AND strpos(name,chr(17))=0 AND strpos(name,chr(18))=0 AND strpos(name,chr(19))=0 AND strpos(name,chr(20))=0 AND strpos(name,chr(21))=0 AND strpos(name,chr(22))=0 AND strpos(name,chr(23))=0 AND strpos(name,chr(24))=0 AND strpos(name,chr(25))=0 AND strpos(name,chr(26))=0 AND strpos(name,chr(27))=0 AND strpos(name,chr(28))=0 AND strpos(name,chr(29))=0 AND strpos(name,chr(30))=0 AND strpos(name,chr(31))=0 AND strpos(name,chr(127))=0),
  status TEXT NOT NULL CHECK(status IN ('ACTIVE','INACTIVE')),
  identity_version BIGINT NOT NULL CHECK(identity_version>=1),
  initial_version BIGINT NOT NULL DEFAULT 1 CHECK(initial_version=1),
  UNIQUE(org_id,sku_id,id), UNIQUE(org_id,sku_id,code),
  FOREIGN KEY(org_id,sku_id) REFERENCES sku(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE TABLE sku_unit_version (
  org_id TEXT NOT NULL, sku_id TEXT NOT NULL, unit_id TEXT NOT NULL,
  version BIGINT NOT NULL CHECK(version>=1),
  effective_from TEXT NOT NULL CHECK(effective_from ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND effective_from>='0001-01-01' AND effective_from<='9999-12-31' AND to_char(effective_from::date,'YYYY-MM-DD')=effective_from),
  numerator BIGINT NOT NULL CHECK(numerator>=1),
  denominator BIGINT NOT NULL CHECK(denominator>=1),
  PRIMARY KEY(org_id,sku_id,unit_id,version), UNIQUE(org_id,sku_id,unit_id,effective_from),
  FOREIGN KEY(org_id,sku_id,unit_id) REFERENCES sku_unit(org_id,sku_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
ALTER TABLE sku ADD CONSTRAINT sku_base_version_fk FOREIGN KEY(org_id,id,base_unit_id,base_version) REFERENCES sku_unit_version(org_id,sku_id,unit_id,version) ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE sku_unit ADD CONSTRAINT sku_unit_initial_version_fk FOREIGN KEY(org_id,sku_id,id,initial_version) REFERENCES sku_unit_version(org_id,sku_id,unit_id,version) ON DELETE NO ACTION ON UPDATE NO ACTION DEFERRABLE INITIALLY DEFERRED;
CREATE TABLE project_sku (
  org_id TEXT NOT NULL, project_id TEXT NOT NULL, sku_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('ACTIVE','INACTIVE')),
  valid_from TEXT NOT NULL CHECK(valid_from ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND valid_from>='0001-01-01' AND valid_from<='9999-12-31' AND to_char(valid_from::date,'YYYY-MM-DD')=valid_from),
  valid_until_exclusive TEXT CHECK(valid_until_exclusive IS NULL OR (valid_until_exclusive ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND valid_until_exclusive>='0001-01-01' AND valid_until_exclusive<='9999-12-31' AND to_char(valid_until_exclusive::date,'YYYY-MM-DD')=valid_until_exclusive AND valid_until_exclusive>valid_from)),
  version BIGINT NOT NULL CHECK(version>=1),
  PRIMARY KEY(org_id,project_id,sku_id),
  FOREIGN KEY(org_id,project_id) REFERENCES project_profile(org_id,project_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY(org_id,sku_id) REFERENCES sku(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX project_sku_sku_idx ON project_sku(org_id,sku_id);
CREATE INDEX project_sku_effective_idx ON project_sku(org_id,project_id,status,valid_from,valid_until_exclusive,sku_id);
CREATE INDEX sku_unit_version_effective_idx ON sku_unit_version(org_id,sku_id,unit_id,effective_from,version);
CREATE TABLE sku_master_audit_event (
  id TEXT PRIMARY KEY NOT NULL CHECK(id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  org_id TEXT NOT NULL, actor_id TEXT NOT NULL,
  request_id TEXT NOT NULL UNIQUE CHECK(request_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  operation TEXT NOT NULL CHECK(operation IN ('SKU_CREATE','SKU_PATCH','UNIT_CREATE','UNIT_PATCH','VERSION_APPEND','LINK_CREATE','LINK_PATCH')),
  project_id TEXT, sku_id TEXT NOT NULL, unit_id TEXT, unit_version BIGINT,
  project_kind TEXT CHECK(project_kind IN ('BUSINESS','COMMON_POOL')),
  before_version BIGINT NOT NULL CHECK(before_version>=0),
  after_version BIGINT NOT NULL CHECK(after_version>=1 AND after_version=before_version+1),
  before_status TEXT NOT NULL CHECK(before_status IN ('NONE','ACTIVE','INACTIVE')),
  after_status TEXT NOT NULL CHECK(after_status IN ('ACTIVE','INACTIVE')),
  changed_mask INTEGER NOT NULL CHECK(changed_mask BETWEEN 1 AND 511),
  occurred_ms BIGINT NOT NULL CHECK(occurred_ms BETWEEN 0 AND 8640000000000000),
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
  idem_key TEXT NOT NULL CHECK(idem_key ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$'),
  request_hash TEXT NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
  audit_id TEXT NOT NULL UNIQUE,
  PRIMARY KEY(org_id,actor_id,operation,idem_key),
  FOREIGN KEY(org_id,actor_id,operation,audit_id) REFERENCES sku_master_audit_event(org_id,actor_id,operation,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
-- Append only the two approved actions and exactly their role mappings, then restore fixed catalog guards.
DROP TRIGGER guard_permission_catalog ON permission;
DROP TRIGGER guard_role_permission_catalog ON role_permission;
INSERT INTO permission(code) VALUES ('master.sku.read'), ('master.sku.maintain');
INSERT INTO role_permission(role_code,permission_code) VALUES ('OWNER','master.sku.read'), ('FINANCE','master.sku.read'), ('ADMIN','master.sku.read'), ('WAREHOUSE','master.sku.read'), ('PURCHASER','master.sku.read'), ('SALESPERSON','master.sku.read'), ('OWNER','master.sku.maintain');
CREATE TRIGGER guard_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();
CREATE TRIGGER guard_role_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON role_permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();
UPDATE app_user SET auth_version=auth_version+1 WHERE EXISTS(SELECT 1 FROM user_role ur WHERE ur.org_id=app_user.org_id AND ur.user_id=app_user.id AND ur.role_code IN ('OWNER','FINANCE','ADMIN','WAREHOUSE','PURCHASER','SALESPERSON'));
CREATE FUNCTION guard_sku_transition() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'SKU master identity or history cannot be deleted'; END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.version<>1 THEN RAISE EXCEPTION 'Invalid initial SKU master identity or scope'; END IF;
  ELSE
    IF NEW.id IS DISTINCT FROM OLD.id OR NEW.org_id IS DISTINCT FROM OLD.org_id OR NEW.code IS DISTINCT FROM OLD.code OR NEW.base_unit_id IS DISTINCT FROM OLD.base_unit_id OR NEW.base_version IS DISTINCT FROM OLD.base_version OR NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'SKU identity immutable / CAS / active parent constraint'; END IF;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER guard_sku_transition BEFORE INSERT OR UPDATE OR DELETE ON sku FOR EACH ROW EXECUTE FUNCTION guard_sku_transition();
CREATE FUNCTION guard_sku_unit_transition() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'SKU master identity or history cannot be deleted'; END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.identity_version<>1 OR (EXISTS(SELECT 1 FROM sku s WHERE s.org_id=NEW.org_id AND s.id=NEW.sku_id AND s.base_unit_id=NEW.id) AND NEW.status<>'ACTIVE') THEN RAISE EXCEPTION 'Invalid initial SKU master identity or scope'; END IF;
  ELSE
    IF NEW.id IS DISTINCT FROM OLD.id OR NEW.org_id IS DISTINCT FROM OLD.org_id OR NEW.sku_id IS DISTINCT FROM OLD.sku_id OR NEW.code IS DISTINCT FROM OLD.code OR NEW.name IS DISTINCT FROM OLD.name OR NEW.initial_version IS DISTINCT FROM OLD.initial_version OR NEW.identity_version<>OLD.identity_version+1 OR EXISTS(SELECT 1 FROM sku s WHERE s.org_id=NEW.org_id AND s.id=NEW.sku_id AND s.base_unit_id=NEW.id) THEN RAISE EXCEPTION 'SKU identity immutable / CAS / active parent constraint'; END IF;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER guard_sku_unit_transition BEFORE INSERT OR UPDATE OR DELETE ON sku_unit FOR EACH ROW EXECUTE FUNCTION guard_sku_unit_transition();
CREATE FUNCTION guard_sku_unit_version_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF NEW.version<>COALESCE((SELECT MAX(v.version) FROM sku_unit_version v WHERE v.org_id=NEW.org_id AND v.sku_id=NEW.sku_id AND v.unit_id=NEW.unit_id),0)+1 OR EXISTS(SELECT 1 FROM sku_unit_version v WHERE v.org_id=NEW.org_id AND v.sku_id=NEW.sku_id AND v.unit_id=NEW.unit_id AND v.effective_from>=NEW.effective_from) OR (EXISTS(SELECT 1 FROM sku s WHERE s.org_id=NEW.org_id AND s.id=NEW.sku_id AND s.base_unit_id=NEW.unit_id) AND (NEW.version<>1 OR NEW.numerator<>1 OR NEW.denominator<>1)) OR (NOT EXISTS(SELECT 1 FROM sku s WHERE s.org_id=NEW.org_id AND s.id=NEW.sku_id AND s.base_unit_id=NEW.unit_id) AND NOT EXISTS(SELECT 1 FROM sku s JOIN sku_unit_version v ON v.org_id=s.org_id AND v.sku_id=s.id AND v.unit_id=s.base_unit_id AND v.version=s.base_version WHERE s.org_id=NEW.org_id AND s.id=NEW.sku_id AND v.effective_from<=NEW.effective_from)) OR gcd(NEW.numerator,NEW.denominator)<>1 THEN RAISE EXCEPTION 'Invalid immutable unit version sequence, base or reduced ratio'; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER guard_sku_unit_version_insert BEFORE INSERT ON sku_unit_version FOR EACH ROW EXECUTE FUNCTION guard_sku_unit_version_insert();
CREATE TRIGGER guard_sku_unit_version_mutation BEFORE UPDATE OR DELETE ON sku_unit_version FOR EACH ROW EXECUTE FUNCTION reject_master_mutation();
CREATE FUNCTION guard_project_sku_transition() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'SKU master identity or history cannot be deleted'; END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.version<>1 OR NOT EXISTS(SELECT 1 FROM project_profile p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.kind IN ('BUSINESS','COMMON_POOL') AND p.status='ACTIVE') OR NOT EXISTS(SELECT 1 FROM sku s WHERE s.org_id=NEW.org_id AND s.id=NEW.sku_id AND s.status='ACTIVE') THEN RAISE EXCEPTION 'Invalid initial SKU master identity or scope'; END IF;
  ELSE
    IF NEW.org_id IS DISTINCT FROM OLD.org_id OR NEW.project_id IS DISTINCT FROM OLD.project_id OR NEW.sku_id IS DISTINCT FROM OLD.sku_id OR NEW.version<>OLD.version+1 OR (NEW.status='ACTIVE' AND (NOT EXISTS(SELECT 1 FROM project_profile p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.kind IN ('BUSINESS','COMMON_POOL') AND p.status='ACTIVE') OR NOT EXISTS(SELECT 1 FROM sku s WHERE s.org_id=NEW.org_id AND s.id=NEW.sku_id AND s.status='ACTIVE'))) THEN RAISE EXCEPTION 'SKU identity immutable / CAS / active parent constraint'; END IF;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER guard_project_sku_transition BEFORE INSERT OR UPDATE OR DELETE ON project_sku FOR EACH ROW EXECUTE FUNCTION guard_project_sku_transition();
CREATE TRIGGER guard_sku_master_audit_event_mutation BEFORE UPDATE OR DELETE ON sku_master_audit_event FOR EACH ROW EXECUTE FUNCTION reject_master_mutation();
CREATE TRIGGER guard_sku_master_command_mutation BEFORE UPDATE OR DELETE ON sku_master_command FOR EACH ROW EXECUTE FUNCTION reject_master_mutation();
COMMIT;
