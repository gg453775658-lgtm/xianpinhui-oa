-- OA-013-A: immutable raw evidence bytes, not qualification or food-safety approval.

BEGIN;
CREATE TABLE attachment (
 id TEXT PRIMARY KEY NOT NULL CHECK(id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 org_id TEXT NOT NULL, project_id TEXT NOT NULL, uploader_id TEXT NOT NULL,
 object_key TEXT NOT NULL UNIQUE CHECK(object_key ~ '^[0-9a-f]{64}$'),
 sha256 TEXT NOT NULL CHECK(sha256 ~ '^[0-9a-f]{64}$'),
 byte_length BIGINT NOT NULL CHECK(byte_length BETWEEN 1 AND 8388608),
 mime TEXT NOT NULL CHECK(mime IN ('application/pdf','image/jpeg','image/png')),
 created_ms BIGINT NOT NULL CHECK(created_ms BETWEEN 0 AND 8640000000000000),
 status TEXT NOT NULL CHECK(status='UNVERIFIED'),
 UNIQUE(org_id,project_id,id,mime,byte_length),
 FOREIGN KEY(org_id,project_id) REFERENCES project_profile(org_id,project_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(org_id,uploader_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX attachment_project_idx ON attachment(org_id,project_id,id);
CREATE TABLE attachment_audit_event (
 id TEXT PRIMARY KEY NOT NULL CHECK(id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 org_id TEXT NOT NULL, project_id TEXT NOT NULL, actor_id TEXT NOT NULL, attachment_id TEXT NOT NULL,
 operation TEXT NOT NULL CHECK(operation IN ('UPLOAD','DOWNLOAD')),
 result TEXT NOT NULL CHECK((operation='UPLOAD' AND result='STORED') OR (operation='DOWNLOAD' AND result='VERIFIED')),
 mime TEXT NOT NULL, byte_length BIGINT NOT NULL CHECK(byte_length BETWEEN 1 AND 8388608),
 request_id TEXT NOT NULL UNIQUE CHECK(request_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 occurred_ms BIGINT NOT NULL CHECK(occurred_ms BETWEEN 0 AND 8640000000000000),
 UNIQUE(org_id,project_id,actor_id,operation,id),
 FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(org_id,project_id,attachment_id,mime,byte_length) REFERENCES attachment(org_id,project_id,id,mime,byte_length) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX attachment_audit_company_time_idx ON attachment_audit_event(org_id,occurred_ms,id);
CREATE TABLE attachment_command (
 org_id TEXT NOT NULL, project_id TEXT NOT NULL, actor_id TEXT NOT NULL,
 operation TEXT NOT NULL CHECK(operation='UPLOAD'),
 idem_key TEXT NOT NULL CHECK(idem_key ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$'),
 request_hash TEXT NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 audit_id TEXT NOT NULL UNIQUE,
 PRIMARY KEY(org_id,actor_id,operation,idem_key),
 FOREIGN KEY(org_id,project_id,actor_id,operation,audit_id) REFERENCES attachment_audit_event(org_id,project_id,actor_id,operation,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

DROP TRIGGER guard_permission_catalog ON permission;
DROP TRIGGER guard_role_permission_catalog ON role_permission;
INSERT INTO permission(code) VALUES ('evidence.attachment.read');
INSERT INTO role_permission(role_code,permission_code) VALUES ('OWNER','evidence.attachment.read'),('PURCHASER','evidence.attachment.read');
CREATE TRIGGER guard_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();
CREATE TRIGGER guard_role_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON role_permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();
CREATE FUNCTION guard_attachment_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM project_profile p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.kind IN ('BUSINESS','COMMON_POOL') AND p.status='ACTIVE') THEN RAISE EXCEPTION 'Invalid attachment project'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER guard_attachment_insert BEFORE INSERT ON attachment FOR EACH ROW EXECUTE FUNCTION guard_attachment_insert();
CREATE FUNCTION guard_attachment_audit_upload() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW.operation='UPLOAD' AND (NOT EXISTS(SELECT 1 FROM attachment a WHERE a.org_id=NEW.org_id AND a.project_id=NEW.project_id AND a.id=NEW.attachment_id AND a.uploader_id=NEW.actor_id) OR EXISTS(SELECT 1 FROM attachment_audit_event a WHERE a.attachment_id=NEW.attachment_id AND a.operation='UPLOAD')) THEN RAISE EXCEPTION 'Invalid upload audit'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER guard_attachment_audit_upload BEFORE INSERT ON attachment_audit_event FOR EACH ROW EXECUTE FUNCTION guard_attachment_audit_upload();
CREATE TRIGGER guard_attachment_mutation BEFORE UPDATE OR DELETE ON attachment FOR EACH ROW EXECUTE FUNCTION reject_master_mutation();
CREATE TRIGGER guard_attachment_audit_event_mutation BEFORE UPDATE OR DELETE ON attachment_audit_event FOR EACH ROW EXECUTE FUNCTION reject_master_mutation();
CREATE TRIGGER guard_attachment_command_mutation BEFORE UPDATE OR DELETE ON attachment_command FOR EACH ROW EXECUTE FUNCTION reject_master_mutation();

CREATE UNIQUE INDEX attachment_audit_one_upload_idx ON attachment_audit_event(attachment_id) WHERE operation='UPLOAD';
UPDATE app_user SET auth_version=auth_version+1 WHERE EXISTS(SELECT 1 FROM user_role ur WHERE ur.org_id=app_user.org_id AND ur.user_id=app_user.id AND ur.role_code IN ('OWNER','PURCHASER'));
COMMIT;
