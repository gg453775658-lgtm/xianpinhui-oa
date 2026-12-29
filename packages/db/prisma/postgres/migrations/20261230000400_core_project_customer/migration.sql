-- OA-012-core-A: append project/customer master data, no existing anchors inferred or seeded.
BEGIN;
CREATE TABLE project_profile (
  org_id TEXT NOT NULL, project_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120 AND btrim(name)=name AND name !~ '[[:cntrl:]]' AND strpos(name,chr(1))=0 AND strpos(name,chr(2))=0 AND strpos(name,chr(3))=0 AND strpos(name,chr(4))=0 AND strpos(name,chr(5))=0 AND strpos(name,chr(6))=0 AND strpos(name,chr(7))=0 AND strpos(name,chr(8))=0 AND strpos(name,chr(9))=0 AND strpos(name,chr(10))=0 AND strpos(name,chr(11))=0 AND strpos(name,chr(12))=0 AND strpos(name,chr(13))=0 AND strpos(name,chr(14))=0 AND strpos(name,chr(15))=0 AND strpos(name,chr(16))=0 AND strpos(name,chr(17))=0 AND strpos(name,chr(18))=0 AND strpos(name,chr(19))=0 AND strpos(name,chr(20))=0 AND strpos(name,chr(21))=0 AND strpos(name,chr(22))=0 AND strpos(name,chr(23))=0 AND strpos(name,chr(24))=0 AND strpos(name,chr(25))=0 AND strpos(name,chr(26))=0 AND strpos(name,chr(27))=0 AND strpos(name,chr(28))=0 AND strpos(name,chr(29))=0 AND strpos(name,chr(30))=0 AND strpos(name,chr(31))=0 AND strpos(name,chr(127))=0),
  kind TEXT NOT NULL CHECK(kind IN ('BUSINESS','COMMON_POOL','OVERHEAD')),
  status TEXT NOT NULL CHECK(status IN ('ACTIVE','INACTIVE')),
  valid_from TEXT NOT NULL CHECK(valid_from ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND valid_from>='0001-01-01' AND valid_from<='9999-12-31' AND to_char(valid_from::date,'YYYY-MM-DD')=valid_from),
  valid_until_exclusive TEXT CHECK(valid_until_exclusive IS NULL OR (valid_until_exclusive ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND valid_until_exclusive>='0001-01-01' AND valid_until_exclusive<='9999-12-31' AND to_char(valid_until_exclusive::date,'YYYY-MM-DD')=valid_until_exclusive AND valid_until_exclusive>valid_from)),
  version BIGINT NOT NULL CHECK(version>=1),
  PRIMARY KEY(org_id,project_id),
  FOREIGN KEY(org_id,project_id) REFERENCES project(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX project_profile_system_kind_uq ON project_profile(org_id,kind) WHERE kind IN ('COMMON_POOL','OVERHEAD');
CREATE INDEX project_profile_active_idx ON project_profile(org_id,status,valid_from,valid_until_exclusive,project_id);
CREATE TABLE customer (
  id TEXT PRIMARY KEY NOT NULL CHECK(id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  org_id TEXT NOT NULL REFERENCES organization(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  code TEXT NOT NULL CHECK(code ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$'),
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120 AND btrim(name)=name AND name !~ '[[:cntrl:]]' AND strpos(name,chr(1))=0 AND strpos(name,chr(2))=0 AND strpos(name,chr(3))=0 AND strpos(name,chr(4))=0 AND strpos(name,chr(5))=0 AND strpos(name,chr(6))=0 AND strpos(name,chr(7))=0 AND strpos(name,chr(8))=0 AND strpos(name,chr(9))=0 AND strpos(name,chr(10))=0 AND strpos(name,chr(11))=0 AND strpos(name,chr(12))=0 AND strpos(name,chr(13))=0 AND strpos(name,chr(14))=0 AND strpos(name,chr(15))=0 AND strpos(name,chr(16))=0 AND strpos(name,chr(17))=0 AND strpos(name,chr(18))=0 AND strpos(name,chr(19))=0 AND strpos(name,chr(20))=0 AND strpos(name,chr(21))=0 AND strpos(name,chr(22))=0 AND strpos(name,chr(23))=0 AND strpos(name,chr(24))=0 AND strpos(name,chr(25))=0 AND strpos(name,chr(26))=0 AND strpos(name,chr(27))=0 AND strpos(name,chr(28))=0 AND strpos(name,chr(29))=0 AND strpos(name,chr(30))=0 AND strpos(name,chr(31))=0 AND strpos(name,chr(127))=0),
  status TEXT NOT NULL CHECK(status IN ('ACTIVE','INACTIVE')),
  version BIGINT NOT NULL CHECK(version>=1),
  UNIQUE(org_id,id), UNIQUE(org_id,code)
);
CREATE TABLE project_customer (
  org_id TEXT NOT NULL, project_id TEXT NOT NULL, customer_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('ACTIVE','INACTIVE')),
  valid_from TEXT NOT NULL CHECK(valid_from ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND valid_from>='0001-01-01' AND valid_from<='9999-12-31' AND to_char(valid_from::date,'YYYY-MM-DD')=valid_from),
  valid_until_exclusive TEXT CHECK(valid_until_exclusive IS NULL OR (valid_until_exclusive ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND valid_until_exclusive>='0001-01-01' AND valid_until_exclusive<='9999-12-31' AND to_char(valid_until_exclusive::date,'YYYY-MM-DD')=valid_until_exclusive AND valid_until_exclusive>valid_from)),
  version BIGINT NOT NULL CHECK(version>=1),
  PRIMARY KEY(org_id,project_id,customer_id),
  FOREIGN KEY(org_id,project_id) REFERENCES project_profile(org_id,project_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY(org_id,customer_id) REFERENCES customer(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX project_customer_customer_idx ON project_customer(org_id,customer_id);
CREATE INDEX project_customer_effective_idx ON project_customer(org_id,project_id,status,valid_from,valid_until_exclusive,customer_id);
CREATE TABLE master_audit_event (
  id TEXT PRIMARY KEY NOT NULL CHECK(id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  org_id TEXT NOT NULL, actor_id TEXT NOT NULL,
  request_id TEXT NOT NULL UNIQUE CHECK(request_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  operation TEXT NOT NULL CHECK(operation IN ('PROJECT_CREATE','PROJECT_PATCH','CUSTOMER_CREATE','CUSTOMER_PATCH','LINK_CREATE','LINK_PATCH')),
  project_id TEXT, customer_id TEXT,
  project_kind TEXT CHECK(project_kind IN ('BUSINESS','COMMON_POOL','OVERHEAD')),
  before_version BIGINT NOT NULL CHECK(before_version>=0),
  after_version BIGINT NOT NULL CHECK(after_version>=1 AND after_version=before_version+1),
  before_status TEXT NOT NULL CHECK(before_status IN ('NONE','UNCONFIGURED','ACTIVE','INACTIVE')),
  after_status TEXT NOT NULL CHECK(after_status IN ('ACTIVE','INACTIVE')),
  changed_mask INTEGER NOT NULL CHECK(changed_mask BETWEEN 1 AND 127),
  occurred_ms BIGINT NOT NULL CHECK(occurred_ms BETWEEN 0 AND 8640000000000000),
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
  idem_key TEXT NOT NULL CHECK(idem_key ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$'),
  request_hash TEXT NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
  audit_id TEXT NOT NULL UNIQUE,
  PRIMARY KEY(org_id,actor_id,operation,idem_key),
  FOREIGN KEY(org_id,actor_id,operation,audit_id) REFERENCES master_audit_event(org_id,actor_id,operation,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- Migration-owned permission catalogue: append these four actions only, then restore protection.
DROP TRIGGER guard_permission_catalog ON permission;
DROP TRIGGER guard_role_permission_catalog ON role_permission;
INSERT INTO permission(code) VALUES ('master.project.read'), ('master.customer.read'), ('master.project.maintain'), ('master.customer.maintain');
INSERT INTO role_permission(role_code,permission_code) VALUES ('OWNER','master.project.read'), ('FINANCE','master.project.read'), ('ADMIN','master.project.read'), ('WAREHOUSE','master.project.read'), ('PURCHASER','master.project.read'), ('SALESPERSON','master.project.read'), ('OWNER','master.customer.read'), ('FINANCE','master.customer.read'), ('SALESPERSON','master.customer.read'), ('OWNER','master.project.maintain'), ('OWNER','master.customer.maintain');
CREATE TRIGGER guard_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();
CREATE TRIGGER guard_role_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON role_permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();
UPDATE app_user SET auth_version=auth_version+1
WHERE EXISTS(SELECT 1 FROM user_role ur WHERE ur.org_id=app_user.org_id AND ur.user_id=app_user.id AND ur.role_code IN ('OWNER','FINANCE','ADMIN','WAREHOUSE','PURCHASER','SALESPERSON'));
CREATE FUNCTION reject_master_mutation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  RAISE EXCEPTION 'Historical master identity or audit cannot be removed or rewritten';
END; $$;
CREATE TRIGGER guard_project_identity BEFORE UPDATE OR DELETE ON project FOR EACH ROW EXECUTE FUNCTION reject_master_mutation();
CREATE TRIGGER guard_master_audit_mutation BEFORE UPDATE OR DELETE ON master_audit_event FOR EACH ROW EXECUTE FUNCTION reject_master_mutation();
CREATE TRIGGER guard_master_command_mutation BEFORE UPDATE OR DELETE ON master_command FOR EACH ROW EXECUTE FUNCTION reject_master_mutation();
CREATE FUNCTION guard_project_profile_transition() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Disable master data instead of deleting'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.version<>1 THEN RAISE EXCEPTION 'Master initial version must be one'; END IF;
 
 ELSE
  IF NEW.org_id IS DISTINCT FROM OLD.org_id OR NEW.project_id IS DISTINCT FROM OLD.project_id OR NEW.kind IS DISTINCT FROM OLD.kind OR NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'Master identity immutable / CAS version'; END IF;
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER guard_project_profile_transition BEFORE INSERT OR UPDATE OR DELETE ON project_profile FOR EACH ROW EXECUTE FUNCTION guard_project_profile_transition();
CREATE FUNCTION guard_customer_transition() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Disable master data instead of deleting'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.version<>1 THEN RAISE EXCEPTION 'Master initial version must be one'; END IF;
 
 ELSE
  IF NEW.org_id IS DISTINCT FROM OLD.org_id OR NEW.id IS DISTINCT FROM OLD.id OR NEW.code IS DISTINCT FROM OLD.code OR NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'Master identity immutable / CAS version'; END IF;
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER guard_customer_transition BEFORE INSERT OR UPDATE OR DELETE ON customer FOR EACH ROW EXECUTE FUNCTION guard_customer_transition();
CREATE FUNCTION guard_project_customer_transition() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Disable master data instead of deleting'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.version<>1 THEN RAISE EXCEPTION 'Master initial version must be one'; END IF;
  IF NOT EXISTS(SELECT 1 FROM project_profile p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.kind='BUSINESS' AND p.status='ACTIVE') OR NOT EXISTS(SELECT 1 FROM customer c WHERE c.org_id=NEW.org_id AND c.id=NEW.customer_id AND c.status='ACTIVE') THEN RAISE EXCEPTION 'New link requires active business project and customer'; END IF;
 ELSE
  IF NEW.org_id IS DISTINCT FROM OLD.org_id OR NEW.project_id IS DISTINCT FROM OLD.project_id OR NEW.customer_id IS DISTINCT FROM OLD.customer_id OR NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'Master identity immutable / CAS version'; END IF;
  IF NEW.status='ACTIVE' AND (NOT EXISTS(SELECT 1 FROM project_profile p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.kind='BUSINESS' AND p.status='ACTIVE') OR NOT EXISTS(SELECT 1 FROM customer c WHERE c.org_id=NEW.org_id AND c.id=NEW.customer_id AND c.status='ACTIVE')) THEN RAISE EXCEPTION 'Active link requires active business project and customer'; END IF;
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER guard_project_customer_transition BEFORE INSERT OR UPDATE OR DELETE ON project_customer FOR EACH ROW EXECUTE FUNCTION guard_project_customer_transition();
COMMIT;
