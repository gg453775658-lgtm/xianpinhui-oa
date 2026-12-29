-- OA-011A core: fixed system metadata only, no employee or sample data.
PRAGMA recursive_triggers=ON;
BEGIN;
CREATE TABLE department (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
  org_id TEXT NOT NULL REFERENCES organization(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  code TEXT NOT NULL CHECK (length(code) BETWEEN 1 AND 64 AND substr(code,1,1) GLOB '[A-Za-z0-9]' AND code NOT GLOB '*[^A-Za-z0-9_.:-]*'),
  UNIQUE(org_id,id), UNIQUE(org_id,code)
);
CREATE TABLE warehouse (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
  org_id TEXT NOT NULL REFERENCES organization(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  code TEXT NOT NULL CHECK (length(code) BETWEEN 1 AND 64 AND substr(code,1,1) GLOB '[A-Za-z0-9]' AND code NOT GLOB '*[^A-Za-z0-9_.:-]*'),
  UNIQUE(org_id,id), UNIQUE(org_id,code)
);
CREATE TABLE app_user (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
  org_id TEXT NOT NULL REFERENCES organization(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  department_id TEXT,
  login TEXT NOT NULL CHECK (length(login) BETWEEN 1 AND 64 AND substr(login,1,1) GLOB '[a-z0-9]' AND login NOT GLOB '*[^a-z0-9_.-]*'),
  enabled INTEGER NOT NULL CHECK (typeof(enabled)='integer' AND enabled IN (0,1)),
  auth_version BIGINT NOT NULL DEFAULT 1 CHECK (typeof(auth_version)='integer' AND auth_version>=1),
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
CREATE TRIGGER guard_role_insert BEFORE INSERT ON role BEGIN SELECT RAISE(ABORT,'RBAC catalog is migration-owned'); END;
CREATE TRIGGER guard_role_update BEFORE UPDATE ON role BEGIN SELECT RAISE(ABORT,'RBAC catalog is migration-owned'); END;
CREATE TRIGGER guard_role_delete BEFORE DELETE ON role BEGIN SELECT RAISE(ABORT,'RBAC catalog is migration-owned'); END;
CREATE TRIGGER guard_permission_insert BEFORE INSERT ON permission BEGIN SELECT RAISE(ABORT,'RBAC catalog is migration-owned'); END;
CREATE TRIGGER guard_permission_update BEFORE UPDATE ON permission BEGIN SELECT RAISE(ABORT,'RBAC catalog is migration-owned'); END;
CREATE TRIGGER guard_permission_delete BEFORE DELETE ON permission BEGIN SELECT RAISE(ABORT,'RBAC catalog is migration-owned'); END;
CREATE TRIGGER guard_role_permission_insert BEFORE INSERT ON role_permission BEGIN SELECT RAISE(ABORT,'RBAC catalog is migration-owned'); END;
CREATE TRIGGER guard_role_permission_update BEFORE UPDATE ON role_permission BEGIN SELECT RAISE(ABORT,'RBAC catalog is migration-owned'); END;
CREATE TRIGGER guard_role_permission_delete BEFORE DELETE ON role_permission BEGIN SELECT RAISE(ABORT,'RBAC catalog is migration-owned'); END;
CREATE TRIGGER guard_app_user_replace BEFORE INSERT ON app_user WHEN EXISTS (SELECT 1 FROM app_user u WHERE u.id=NEW.id OR (u.org_id=NEW.org_id AND u.login=NEW.login))
BEGIN SELECT RAISE(ABORT,'Employee identity conflict'); END;
CREATE TRIGGER guard_app_user_delete BEFORE DELETE ON app_user
BEGIN SELECT RAISE(ABORT,'Disable an employee rather than deleting identity'); END;
CREATE TRIGGER guard_app_user_update BEFORE UPDATE ON app_user WHEN NEW.id<>OLD.id OR NEW.org_id<>OLD.org_id OR NEW.login<>OLD.login OR NEW.auth_version<OLD.auth_version
BEGIN SELECT RAISE(ABORT,'Employee identity/version is immutable or monotonic'); END;
CREATE TRIGGER bump_user_state AFTER UPDATE OF enabled,department_id ON app_user WHEN NEW.enabled<>OLD.enabled OR NEW.department_id IS NOT OLD.department_id
BEGIN UPDATE app_user SET auth_version=auth_version+1 WHERE org_id=NEW.org_id AND id=NEW.id; END;
CREATE TRIGGER guard_user_role_replace BEFORE INSERT ON user_role WHEN EXISTS (SELECT 1 FROM user_role m WHERE m.org_id=NEW.org_id AND m.user_id=NEW.user_id AND m.role_code=NEW.role_code)
BEGIN SELECT RAISE(ABORT,'Membership identity conflict'); END;
CREATE TRIGGER guard_user_role_update BEFORE UPDATE ON user_role
BEGIN SELECT RAISE(ABORT,'Revoke membership and grant again instead of updating keys'); END;
CREATE TRIGGER bump_user_role_insert AFTER INSERT ON user_role
BEGIN UPDATE app_user SET auth_version=auth_version+1 WHERE org_id=NEW.org_id AND id=NEW.user_id; END;
CREATE TRIGGER bump_user_role_delete AFTER DELETE ON user_role
BEGIN UPDATE app_user SET auth_version=auth_version+1 WHERE org_id=OLD.org_id AND id=OLD.user_id; END;
CREATE TRIGGER guard_project_member_replace BEFORE INSERT ON project_member WHEN EXISTS (SELECT 1 FROM project_member m WHERE m.org_id=NEW.org_id AND m.user_id=NEW.user_id AND m.role_code=NEW.role_code AND m.project_id=NEW.project_id)
BEGIN SELECT RAISE(ABORT,'Membership identity conflict'); END;
CREATE TRIGGER guard_project_member_update BEFORE UPDATE ON project_member
BEGIN SELECT RAISE(ABORT,'Revoke membership and grant again instead of updating keys'); END;
CREATE TRIGGER bump_project_member_insert AFTER INSERT ON project_member
BEGIN UPDATE app_user SET auth_version=auth_version+1 WHERE org_id=NEW.org_id AND id=NEW.user_id; END;
CREATE TRIGGER bump_project_member_delete AFTER DELETE ON project_member
BEGIN UPDATE app_user SET auth_version=auth_version+1 WHERE org_id=OLD.org_id AND id=OLD.user_id; END;
CREATE TRIGGER guard_warehouse_member_replace BEFORE INSERT ON warehouse_member WHEN EXISTS (SELECT 1 FROM warehouse_member m WHERE m.org_id=NEW.org_id AND m.user_id=NEW.user_id AND m.role_code=NEW.role_code AND m.warehouse_id=NEW.warehouse_id)
BEGIN SELECT RAISE(ABORT,'Membership identity conflict'); END;
CREATE TRIGGER guard_warehouse_member_update BEFORE UPDATE ON warehouse_member
BEGIN SELECT RAISE(ABORT,'Revoke membership and grant again instead of updating keys'); END;
CREATE TRIGGER bump_warehouse_member_insert AFTER INSERT ON warehouse_member
BEGIN UPDATE app_user SET auth_version=auth_version+1 WHERE org_id=NEW.org_id AND id=NEW.user_id; END;
CREATE TRIGGER bump_warehouse_member_delete AFTER DELETE ON warehouse_member
BEGIN UPDATE app_user SET auth_version=auth_version+1 WHERE org_id=OLD.org_id AND id=OLD.user_id; END;
COMMIT;
