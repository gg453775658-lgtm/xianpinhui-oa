-- OA-011A core: fixed system metadata only, no employee or sample data.
BEGIN;
CREATE TABLE department (
  id TEXT PRIMARY KEY NOT NULL CHECK (id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  org_id TEXT NOT NULL REFERENCES organization(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  code TEXT NOT NULL CHECK (code ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$'),
  UNIQUE(org_id,id), UNIQUE(org_id,code)
);
CREATE TABLE warehouse (
  id TEXT PRIMARY KEY NOT NULL CHECK (id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  org_id TEXT NOT NULL REFERENCES organization(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  code TEXT NOT NULL CHECK (code ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$'),
  UNIQUE(org_id,id), UNIQUE(org_id,code)
);
CREATE TABLE app_user (
  id TEXT PRIMARY KEY NOT NULL CHECK (id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  org_id TEXT NOT NULL REFERENCES organization(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  department_id TEXT,
  login TEXT NOT NULL CHECK (login ~ '^[a-z0-9][a-z0-9_.-]{0,63}$'),
  enabled INTEGER NOT NULL CHECK (enabled IN (0,1)),
  auth_version BIGINT NOT NULL DEFAULT 1 CHECK (auth_version>=1),
  FOREIGN KEY(org_id,department_id) REFERENCES department(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  UNIQUE(org_id,id), UNIQUE(org_id,login)
);
CREATE TABLE role (
  code TEXT PRIMARY KEY NOT NULL
);
CREATE TABLE permission (
  code TEXT PRIMARY KEY NOT NULL
);
CREATE TABLE role_permission (
  role_code TEXT NOT NULL REFERENCES role(code) ON DELETE RESTRICT ON UPDATE RESTRICT,
  permission_code TEXT NOT NULL REFERENCES permission(code) ON DELETE RESTRICT ON UPDATE RESTRICT,
  PRIMARY KEY(role_code,permission_code)
);
CREATE TABLE user_role (
  org_id TEXT NOT NULL, user_id TEXT NOT NULL,
  role_code TEXT NOT NULL REFERENCES role(code) ON DELETE RESTRICT ON UPDATE RESTRICT,
  PRIMARY KEY(org_id,user_id,role_code),
  FOREIGN KEY(org_id,user_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE TABLE project_member (
  org_id TEXT NOT NULL, user_id TEXT NOT NULL, role_code TEXT NOT NULL, project_id TEXT NOT NULL,
  PRIMARY KEY(org_id,user_id,role_code,project_id),
  FOREIGN KEY(org_id,user_id,role_code) REFERENCES user_role(org_id,user_id,role_code) ON DELETE CASCADE ON UPDATE RESTRICT,
  FOREIGN KEY(org_id,project_id) REFERENCES project(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE TABLE warehouse_member (
  org_id TEXT NOT NULL, user_id TEXT NOT NULL, role_code TEXT NOT NULL, warehouse_id TEXT NOT NULL,
  PRIMARY KEY(org_id,user_id,role_code,warehouse_id),
  FOREIGN KEY(org_id,user_id,role_code) REFERENCES user_role(org_id,user_id,role_code) ON DELETE CASCADE ON UPDATE RESTRICT,
  FOREIGN KEY(org_id,warehouse_id) REFERENCES warehouse(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX app_user_department_idx ON app_user(org_id,department_id);
CREATE INDEX project_member_target_idx ON project_member(org_id,project_id);
CREATE INDEX warehouse_member_target_idx ON warehouse_member(org_id,warehouse_id);
INSERT INTO role(code) VALUES ('OWNER'),('FINANCE'),('ADMIN'),('WAREHOUSE'),('PURCHASER'),('SALESPERSON');
INSERT INTO permission(code) VALUES
('staff.read'),
('staff.maintain'),
('credential.archive'),
('credential.review'),
('role.grant.request'),
('role.grant.approve'),
('backup.request'),
('backup.approve'),
('audit.company.read'),
('supplier.read'),
('supplier.maintain'),
('evidence.write'),
('evidence.review'),
('purchase.read'),
('purchase.create'),
('purchase.approve'),
('purchase.payableProgress'),
('receipt.read'),
('receipt.record'),
('receipt.approve'),
('inventory.read'),
('stock.receive'),
('stock.release'),
('stock.dispatch'),
('stock.transfer'),
('sales.read'),
('sales.create'),
('sales.approve'),
('delivery.read'),
('delivery.draft'),
('delivery.print'),
('delivery.sign'),
('receivable.read'),
('payable.read'),
('cash.record'),
('cash.allocate'),
('cash.allocation.reverse'),
('invoice.read'),
('invoice.match'),
('project.ledger.read'),
('audit.finance.read');
INSERT INTO role_permission(role_code,permission_code) VALUES
('OWNER','staff.read'),
('ADMIN','staff.read'),
('ADMIN','staff.maintain'),
('ADMIN','credential.archive'),
('ADMIN','credential.review'),
('OWNER','role.grant.request'),
('OWNER','role.grant.approve'),
('OWNER','backup.request'),
('OWNER','backup.approve'),
('OWNER','audit.company.read'),
('OWNER','supplier.read'),
('PURCHASER','supplier.read'),
('PURCHASER','supplier.maintain'),
('PURCHASER','evidence.write'),
('ADMIN','evidence.review'),
('OWNER','purchase.read'),
('FINANCE','purchase.read'),
('PURCHASER','purchase.read'),
('PURCHASER','purchase.create'),
('OWNER','purchase.approve'),
('PURCHASER','purchase.payableProgress'),
('OWNER','receipt.read'),
('FINANCE','receipt.read'),
('WAREHOUSE','receipt.read'),
('PURCHASER','receipt.read'),
('WAREHOUSE','receipt.record'),
('OWNER','receipt.approve'),
('OWNER','inventory.read'),
('FINANCE','inventory.read'),
('WAREHOUSE','inventory.read'),
('WAREHOUSE','stock.receive'),
('WAREHOUSE','stock.release'),
('WAREHOUSE','stock.dispatch'),
('WAREHOUSE','stock.transfer'),
('OWNER','sales.read'),
('FINANCE','sales.read'),
('SALESPERSON','sales.read'),
('SALESPERSON','sales.create'),
('OWNER','sales.approve'),
('OWNER','delivery.read'),
('FINANCE','delivery.read'),
('WAREHOUSE','delivery.read'),
('SALESPERSON','delivery.read'),
('SALESPERSON','delivery.draft'),
('OWNER','delivery.print'),
('WAREHOUSE','delivery.print'),
('SALESPERSON','delivery.print'),
('WAREHOUSE','delivery.sign'),
('SALESPERSON','delivery.sign'),
('OWNER','receivable.read'),
('FINANCE','receivable.read'),
('SALESPERSON','receivable.read'),
('OWNER','payable.read'),
('FINANCE','payable.read'),
('FINANCE','cash.record'),
('FINANCE','cash.allocate'),
('FINANCE','cash.allocation.reverse'),
('OWNER','invoice.read'),
('FINANCE','invoice.read'),
('FINANCE','invoice.match'),
('OWNER','project.ledger.read'),
('FINANCE','project.ledger.read'),
('OWNER','audit.finance.read'),
('FINANCE','audit.finance.read');

-- The catalog is versioned system configuration; no ad-hoc runtime privilege editing.
CREATE FUNCTION guard_rbac_catalog() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  RAISE EXCEPTION 'RBAC catalog is migration-owned';
END; $$;
CREATE TRIGGER guard_role_catalog BEFORE INSERT OR UPDATE OR DELETE ON role FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();
CREATE TRIGGER guard_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();
CREATE TRIGGER guard_role_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON role_permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();
CREATE FUNCTION guard_employee_identity() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Disable an employee rather than deleting identity'; END IF;
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.org_id IS DISTINCT FROM OLD.org_id OR NEW.login IS DISTINCT FROM OLD.login OR NEW.auth_version<OLD.auth_version THEN
    RAISE EXCEPTION 'Employee identity/version is immutable or monotonic';
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER guard_app_user BEFORE UPDATE OR DELETE ON app_user FOR EACH ROW EXECUTE FUNCTION guard_employee_identity();
CREATE FUNCTION bump_employee_state() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF NEW.enabled IS DISTINCT FROM OLD.enabled OR NEW.department_id IS DISTINCT FROM OLD.department_id THEN
    UPDATE app_user SET auth_version=auth_version+1 WHERE org_id=NEW.org_id AND id=NEW.id;
  END IF;
  RETURN NULL;
END; $$;
CREATE TRIGGER bump_user_state AFTER UPDATE OF enabled,department_id ON app_user FOR EACH ROW EXECUTE FUNCTION bump_employee_state();
CREATE FUNCTION guard_membership_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  RAISE EXCEPTION 'Revoke membership and grant again instead of updating keys';
END; $$;
CREATE FUNCTION bump_membership_version() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF TG_OP='DELETE' THEN
    UPDATE app_user SET auth_version=auth_version+1 WHERE org_id=OLD.org_id AND id=OLD.user_id;
  ELSE
    UPDATE app_user SET auth_version=auth_version+1 WHERE org_id=NEW.org_id AND id=NEW.user_id;
  END IF;
  RETURN NULL;
END; $$;
CREATE TRIGGER guard_user_role_update BEFORE UPDATE ON user_role FOR EACH ROW EXECUTE FUNCTION guard_membership_update();
CREATE TRIGGER bump_user_role_version AFTER INSERT OR DELETE ON user_role FOR EACH ROW EXECUTE FUNCTION bump_membership_version();
CREATE TRIGGER guard_project_member_update BEFORE UPDATE ON project_member FOR EACH ROW EXECUTE FUNCTION guard_membership_update();
CREATE TRIGGER bump_project_member_version AFTER INSERT OR DELETE ON project_member FOR EACH ROW EXECUTE FUNCTION bump_membership_version();
CREATE TRIGGER guard_warehouse_member_update BEFORE UPDATE ON warehouse_member FOR EACH ROW EXECUTE FUNCTION guard_membership_update();
CREATE TRIGGER bump_warehouse_member_version AFTER INSERT OR DELETE ON warehouse_member FOR EACH ROW EXECUTE FUNCTION bump_membership_version();
COMMIT;
