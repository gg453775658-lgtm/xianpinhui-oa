-- OA-012-core-C1: canonical supplier and actual manufacturer identities, explicit procurement channels. No quality decision or evidence records.
BEGIN;
CREATE TABLE supplier (
  id TEXT PRIMARY KEY NOT NULL CHECK(id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  org_id TEXT NOT NULL REFERENCES organization(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  code TEXT NOT NULL CHECK(code ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$'),
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120 AND btrim(name)=name AND name !~ '[[:cntrl:]]' AND strpos(name,chr(1))=0 AND strpos(name,chr(2))=0 AND strpos(name,chr(3))=0 AND strpos(name,chr(4))=0 AND strpos(name,chr(5))=0 AND strpos(name,chr(6))=0 AND strpos(name,chr(7))=0 AND strpos(name,chr(8))=0 AND strpos(name,chr(9))=0 AND strpos(name,chr(10))=0 AND strpos(name,chr(11))=0 AND strpos(name,chr(12))=0 AND strpos(name,chr(13))=0 AND strpos(name,chr(14))=0 AND strpos(name,chr(15))=0 AND strpos(name,chr(16))=0 AND strpos(name,chr(17))=0 AND strpos(name,chr(18))=0 AND strpos(name,chr(19))=0 AND strpos(name,chr(20))=0 AND strpos(name,chr(21))=0 AND strpos(name,chr(22))=0 AND strpos(name,chr(23))=0 AND strpos(name,chr(24))=0 AND strpos(name,chr(25))=0 AND strpos(name,chr(26))=0 AND strpos(name,chr(27))=0 AND strpos(name,chr(28))=0 AND strpos(name,chr(29))=0 AND strpos(name,chr(30))=0 AND strpos(name,chr(31))=0 AND strpos(name,chr(127))=0),
  status TEXT NOT NULL CHECK(status IN ('ACTIVE','INACTIVE')),
  version BIGINT NOT NULL CHECK(version>=1),
  UNIQUE(org_id,id), UNIQUE(org_id,code)
);
CREATE TABLE manufacturer (
  id TEXT PRIMARY KEY NOT NULL CHECK(id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  org_id TEXT NOT NULL REFERENCES organization(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  code TEXT NOT NULL CHECK(code ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$'),
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120 AND btrim(name)=name AND name !~ '[[:cntrl:]]' AND strpos(name,chr(1))=0 AND strpos(name,chr(2))=0 AND strpos(name,chr(3))=0 AND strpos(name,chr(4))=0 AND strpos(name,chr(5))=0 AND strpos(name,chr(6))=0 AND strpos(name,chr(7))=0 AND strpos(name,chr(8))=0 AND strpos(name,chr(9))=0 AND strpos(name,chr(10))=0 AND strpos(name,chr(11))=0 AND strpos(name,chr(12))=0 AND strpos(name,chr(13))=0 AND strpos(name,chr(14))=0 AND strpos(name,chr(15))=0 AND strpos(name,chr(16))=0 AND strpos(name,chr(17))=0 AND strpos(name,chr(18))=0 AND strpos(name,chr(19))=0 AND strpos(name,chr(20))=0 AND strpos(name,chr(21))=0 AND strpos(name,chr(22))=0 AND strpos(name,chr(23))=0 AND strpos(name,chr(24))=0 AND strpos(name,chr(25))=0 AND strpos(name,chr(26))=0 AND strpos(name,chr(27))=0 AND strpos(name,chr(28))=0 AND strpos(name,chr(29))=0 AND strpos(name,chr(30))=0 AND strpos(name,chr(31))=0 AND strpos(name,chr(127))=0),
  status TEXT NOT NULL CHECK(status IN ('ACTIVE','INACTIVE')),
  version BIGINT NOT NULL CHECK(version>=1),
  UNIQUE(org_id,id), UNIQUE(org_id,code)
);
CREATE TABLE project_supplier (
  org_id TEXT NOT NULL, project_id TEXT NOT NULL, supplier_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('ACTIVE','INACTIVE')),
  valid_from TEXT NOT NULL CHECK(valid_from ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND valid_from>='0001-01-01' AND valid_from<='9999-12-31' AND to_char(valid_from::date,'YYYY-MM-DD')=valid_from),
  valid_until_exclusive TEXT CHECK(valid_until_exclusive IS NULL OR (valid_until_exclusive ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND valid_until_exclusive>='0001-01-01' AND valid_until_exclusive<='9999-12-31' AND to_char(valid_until_exclusive::date,'YYYY-MM-DD')=valid_until_exclusive AND valid_until_exclusive>valid_from)),
  version BIGINT NOT NULL CHECK(version>=1),
  PRIMARY KEY(org_id,project_id,supplier_id),
  FOREIGN KEY(org_id,project_id) REFERENCES project_profile(org_id,project_id) ON DELETE RESTRICT ON UPDATE RESTRICT, FOREIGN KEY(org_id,supplier_id) REFERENCES supplier(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE TABLE supplier_manufacturer (
  org_id TEXT NOT NULL, supplier_id TEXT NOT NULL, manufacturer_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('ACTIVE','INACTIVE')),
  valid_from TEXT NOT NULL CHECK(valid_from ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND valid_from>='0001-01-01' AND valid_from<='9999-12-31' AND to_char(valid_from::date,'YYYY-MM-DD')=valid_from),
  valid_until_exclusive TEXT CHECK(valid_until_exclusive IS NULL OR (valid_until_exclusive ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND valid_until_exclusive>='0001-01-01' AND valid_until_exclusive<='9999-12-31' AND to_char(valid_until_exclusive::date,'YYYY-MM-DD')=valid_until_exclusive AND valid_until_exclusive>valid_from)),
  version BIGINT NOT NULL CHECK(version>=1),
  PRIMARY KEY(org_id,supplier_id,manufacturer_id),
  FOREIGN KEY(org_id,supplier_id) REFERENCES supplier(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT, FOREIGN KEY(org_id,manufacturer_id) REFERENCES manufacturer(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX project_supplier_supplier_idx ON project_supplier(org_id,supplier_id);
CREATE INDEX project_supplier_effective_idx ON project_supplier(org_id,project_id,status,valid_from,valid_until_exclusive,supplier_id);
CREATE INDEX supplier_manufacturer_manufacturer_idx ON supplier_manufacturer(org_id,manufacturer_id);
CREATE INDEX supplier_manufacturer_effective_idx ON supplier_manufacturer(org_id,supplier_id,status,valid_from,valid_until_exclusive,manufacturer_id);
CREATE TABLE party_master_audit_event (
  id TEXT PRIMARY KEY NOT NULL CHECK(id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  org_id TEXT NOT NULL, actor_id TEXT NOT NULL,
  request_id TEXT NOT NULL UNIQUE CHECK(request_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  operation TEXT NOT NULL CHECK(operation IN ('SUPPLIER_CREATE','SUPPLIER_PATCH','MANUFACTURER_CREATE','MANUFACTURER_PATCH','PROJECT_LINK_CREATE','PROJECT_LINK_PATCH','CHANNEL_LINK_CREATE','CHANNEL_LINK_PATCH')),
  project_id TEXT, supplier_id TEXT, manufacturer_id TEXT,
  project_kind TEXT CHECK(project_kind IN ('BUSINESS','COMMON_POOL')),
  before_version BIGINT NOT NULL CHECK(before_version>=0),
  after_version BIGINT NOT NULL CHECK(after_version>=1 AND after_version=before_version+1),
  before_status TEXT NOT NULL CHECK(before_status IN ('NONE','ACTIVE','INACTIVE')),
  after_status TEXT NOT NULL CHECK(after_status IN ('ACTIVE','INACTIVE')),
  changed_mask INTEGER NOT NULL CHECK(changed_mask BETWEEN 1 AND 63),
  occurred_ms BIGINT NOT NULL CHECK(occurred_ms BETWEEN 0 AND 8640000000000000),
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
  idem_key TEXT NOT NULL CHECK(idem_key ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$'),
  request_hash TEXT NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
  audit_id TEXT NOT NULL UNIQUE,
  PRIMARY KEY(org_id,actor_id,operation,idem_key),
  FOREIGN KEY(org_id,actor_id,operation,audit_id) REFERENCES party_master_audit_event(org_id,actor_id,operation,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
-- Only OWNER receives the new canonical maintenance action. Old supplier.read/supplier.maintain remain unchanged.
DROP TRIGGER guard_permission_catalog ON permission;
DROP TRIGGER guard_role_permission_catalog ON role_permission;
INSERT INTO permission(code) VALUES ('master.party.maintain');
INSERT INTO role_permission(role_code,permission_code) VALUES ('OWNER','master.party.maintain');
CREATE TRIGGER guard_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();
CREATE TRIGGER guard_role_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON role_permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();
UPDATE app_user SET auth_version=auth_version+1 WHERE EXISTS(SELECT 1 FROM user_role ur WHERE ur.org_id=app_user.org_id AND ur.user_id=app_user.id AND ur.role_code='OWNER');
CREATE FUNCTION guard_supplier_transition() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Disable party or relationship instead of deletion'; END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.version<>1 THEN RAISE EXCEPTION 'Invalid initial party version or parent scope'; END IF;
  ELSE
    IF NEW.id IS DISTINCT FROM OLD.id OR NEW.org_id IS DISTINCT FROM OLD.org_id OR NEW.code IS DISTINCT FROM OLD.code OR NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'Party immutable identity / CAS / active parent constraint'; END IF;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER guard_supplier_transition BEFORE INSERT OR UPDATE OR DELETE ON supplier FOR EACH ROW EXECUTE FUNCTION guard_supplier_transition();
CREATE FUNCTION guard_manufacturer_transition() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Disable party or relationship instead of deletion'; END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.version<>1 THEN RAISE EXCEPTION 'Invalid initial party version or parent scope'; END IF;
  ELSE
    IF NEW.id IS DISTINCT FROM OLD.id OR NEW.org_id IS DISTINCT FROM OLD.org_id OR NEW.code IS DISTINCT FROM OLD.code OR NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'Party immutable identity / CAS / active parent constraint'; END IF;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER guard_manufacturer_transition BEFORE INSERT OR UPDATE OR DELETE ON manufacturer FOR EACH ROW EXECUTE FUNCTION guard_manufacturer_transition();
CREATE FUNCTION guard_project_supplier_transition() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Disable party or relationship instead of deletion'; END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.version<>1 OR NOT EXISTS(SELECT 1 FROM project_profile p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.kind IN ('BUSINESS','COMMON_POOL') AND p.status='ACTIVE') OR NOT EXISTS(SELECT 1 FROM supplier s WHERE s.org_id=NEW.org_id AND s.id=NEW.supplier_id AND s.status='ACTIVE') THEN RAISE EXCEPTION 'Invalid initial party version or parent scope'; END IF;
  ELSE
    IF NEW.org_id IS DISTINCT FROM OLD.org_id OR NEW.project_id IS DISTINCT FROM OLD.project_id OR NEW.supplier_id IS DISTINCT FROM OLD.supplier_id OR NEW.version<>OLD.version+1 OR (NEW.status='ACTIVE' AND (NOT EXISTS(SELECT 1 FROM project_profile p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.kind IN ('BUSINESS','COMMON_POOL') AND p.status='ACTIVE') OR NOT EXISTS(SELECT 1 FROM supplier s WHERE s.org_id=NEW.org_id AND s.id=NEW.supplier_id AND s.status='ACTIVE'))) THEN RAISE EXCEPTION 'Party immutable identity / CAS / active parent constraint'; END IF;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER guard_project_supplier_transition BEFORE INSERT OR UPDATE OR DELETE ON project_supplier FOR EACH ROW EXECUTE FUNCTION guard_project_supplier_transition();
CREATE FUNCTION guard_supplier_manufacturer_transition() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Disable party or relationship instead of deletion'; END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.version<>1 OR NOT EXISTS(SELECT 1 FROM supplier s WHERE s.org_id=NEW.org_id AND s.id=NEW.supplier_id AND s.status='ACTIVE') OR NOT EXISTS(SELECT 1 FROM manufacturer m WHERE m.org_id=NEW.org_id AND m.id=NEW.manufacturer_id AND m.status='ACTIVE') THEN RAISE EXCEPTION 'Invalid initial party version or parent scope'; END IF;
  ELSE
    IF NEW.org_id IS DISTINCT FROM OLD.org_id OR NEW.supplier_id IS DISTINCT FROM OLD.supplier_id OR NEW.manufacturer_id IS DISTINCT FROM OLD.manufacturer_id OR NEW.version<>OLD.version+1 OR (NEW.status='ACTIVE' AND (NOT EXISTS(SELECT 1 FROM supplier s WHERE s.org_id=NEW.org_id AND s.id=NEW.supplier_id AND s.status='ACTIVE') OR NOT EXISTS(SELECT 1 FROM manufacturer m WHERE m.org_id=NEW.org_id AND m.id=NEW.manufacturer_id AND m.status='ACTIVE'))) THEN RAISE EXCEPTION 'Party immutable identity / CAS / active parent constraint'; END IF;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER guard_supplier_manufacturer_transition BEFORE INSERT OR UPDATE OR DELETE ON supplier_manufacturer FOR EACH ROW EXECUTE FUNCTION guard_supplier_manufacturer_transition();
CREATE TRIGGER guard_party_master_audit_event_mutation BEFORE UPDATE OR DELETE ON party_master_audit_event FOR EACH ROW EXECUTE FUNCTION reject_master_mutation();
CREATE TRIGGER guard_party_master_command_mutation BEFORE UPDATE OR DELETE ON party_master_command FOR EACH ROW EXECUTE FUNCTION reject_master_mutation();
COMMIT;
