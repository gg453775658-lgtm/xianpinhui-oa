-- OA-013-A: immutable raw evidence bytes, not qualification or food-safety approval.
PRAGMA recursive_triggers=ON;
BEGIN;
CREATE TABLE attachment (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(id,char(0))=0),
 org_id TEXT NOT NULL, project_id TEXT NOT NULL, uploader_id TEXT NOT NULL,
 object_key TEXT NOT NULL UNIQUE CHECK(length(object_key)=64 AND object_key NOT GLOB '*[^0-9a-f]*' AND instr(object_key,char(0))=0),
 sha256 TEXT NOT NULL CHECK(length(sha256)=64 AND sha256 NOT GLOB '*[^0-9a-f]*' AND instr(sha256,char(0))=0),
 byte_length BIGINT NOT NULL CHECK(typeof(byte_length)='integer' AND byte_length BETWEEN 1 AND 8388608),
 mime TEXT NOT NULL CHECK(mime IN ('application/pdf','image/jpeg','image/png')),
 created_ms BIGINT NOT NULL CHECK(typeof(created_ms)='integer' AND created_ms BETWEEN 0 AND 8640000000000000),
 status TEXT NOT NULL CHECK(status='UNVERIFIED'),
 UNIQUE(org_id,project_id,id,mime,byte_length),
 FOREIGN KEY(org_id,project_id) REFERENCES project_profile(org_id,project_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(org_id,uploader_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX attachment_project_idx ON attachment(org_id,project_id,id);
CREATE TABLE attachment_audit_event (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(id,char(0))=0),
 org_id TEXT NOT NULL, project_id TEXT NOT NULL, actor_id TEXT NOT NULL, attachment_id TEXT NOT NULL,
 operation TEXT NOT NULL CHECK(operation IN ('UPLOAD','DOWNLOAD')),
 result TEXT NOT NULL CHECK((operation='UPLOAD' AND result='STORED') OR (operation='DOWNLOAD' AND result='VERIFIED')),
 mime TEXT NOT NULL, byte_length BIGINT NOT NULL CHECK(typeof(byte_length)='integer' AND byte_length BETWEEN 1 AND 8388608),
 request_id TEXT NOT NULL UNIQUE CHECK(length(request_id)=36 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(request_id,char(0))=0),
 occurred_ms BIGINT NOT NULL CHECK(typeof(occurred_ms)='integer' AND occurred_ms BETWEEN 0 AND 8640000000000000),
 UNIQUE(org_id,project_id,actor_id,operation,id),
 FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(org_id,project_id,attachment_id,mime,byte_length) REFERENCES attachment(org_id,project_id,id,mime,byte_length) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX attachment_audit_company_time_idx ON attachment_audit_event(org_id,occurred_ms,id);
CREATE TABLE attachment_command (
 org_id TEXT NOT NULL, project_id TEXT NOT NULL, actor_id TEXT NOT NULL,
 operation TEXT NOT NULL CHECK(operation='UPLOAD'),
 idem_key TEXT NOT NULL CHECK(length(idem_key) BETWEEN 1 AND 128 AND substr(idem_key,1,1) GLOB '[A-Za-z0-9]' AND idem_key NOT GLOB '*[^A-Za-z0-9_.:-]*' AND instr(idem_key,char(0))=0),
 request_hash TEXT NOT NULL CHECK(length(request_hash)=64 AND request_hash NOT GLOB '*[^0-9a-f]*' AND instr(request_hash,char(0))=0),
 audit_id TEXT NOT NULL UNIQUE,
 PRIMARY KEY(org_id,actor_id,operation,idem_key),
 FOREIGN KEY(org_id,project_id,actor_id,operation,audit_id) REFERENCES attachment_audit_event(org_id,project_id,actor_id,operation,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

DROP TRIGGER guard_permission_insert;
DROP TRIGGER guard_role_permission_insert;
INSERT INTO permission(code) VALUES ('evidence.attachment.read');
INSERT INTO role_permission(role_code,permission_code) VALUES ('OWNER','evidence.attachment.read'),('PURCHASER','evidence.attachment.read');
CREATE TRIGGER guard_permission_insert BEFORE INSERT ON permission BEGIN SELECT RAISE(ABORT,'RBAC catalog is migration-owned'); END;
CREATE TRIGGER guard_role_permission_insert BEFORE INSERT ON role_permission BEGIN SELECT RAISE(ABORT,'RBAC catalog is migration-owned'); END;
CREATE TRIGGER guard_attachment_insert BEFORE INSERT ON attachment WHEN NOT EXISTS(SELECT 1 FROM project_profile p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.kind IN ('BUSINESS','COMMON_POOL') AND p.status='ACTIVE') OR EXISTS(SELECT 1 FROM attachment a WHERE a.id=NEW.id OR a.object_key=NEW.object_key) BEGIN SELECT RAISE(ABORT,'Invalid attachment scope or identity conflict'); END;
CREATE TRIGGER guard_attachment_audit_event_insert BEFORE INSERT ON attachment_audit_event WHEN EXISTS(SELECT 1 FROM attachment_audit_event a WHERE a.id=NEW.id OR a.request_id=NEW.request_id) OR (NEW.operation='UPLOAD' AND (NOT EXISTS(SELECT 1 FROM attachment a WHERE a.org_id=NEW.org_id AND a.project_id=NEW.project_id AND a.id=NEW.attachment_id AND a.uploader_id=NEW.actor_id) OR EXISTS(SELECT 1 FROM attachment_audit_event a WHERE a.attachment_id=NEW.attachment_id AND a.operation='UPLOAD'))) BEGIN SELECT RAISE(ABORT,'Invalid or duplicate attachment audit'); END;
CREATE TRIGGER guard_attachment_command_insert BEFORE INSERT ON attachment_command WHEN EXISTS(SELECT 1 FROM attachment_command c WHERE c.audit_id=NEW.audit_id OR (c.org_id=NEW.org_id AND c.actor_id=NEW.actor_id AND c.operation=NEW.operation AND c.idem_key=NEW.idem_key)) BEGIN SELECT RAISE(ABORT,'Attachment command conflict'); END;
CREATE TRIGGER guard_attachment_update BEFORE UPDATE ON attachment BEGIN SELECT RAISE(ABORT,'Attachment history immutable'); END;
CREATE TRIGGER guard_attachment_delete BEFORE DELETE ON attachment BEGIN SELECT RAISE(ABORT,'Attachment history immutable'); END;
CREATE TRIGGER guard_attachment_audit_event_update BEFORE UPDATE ON attachment_audit_event BEGIN SELECT RAISE(ABORT,'Attachment history immutable'); END;
CREATE TRIGGER guard_attachment_audit_event_delete BEFORE DELETE ON attachment_audit_event BEGIN SELECT RAISE(ABORT,'Attachment history immutable'); END;
CREATE TRIGGER guard_attachment_command_update BEFORE UPDATE ON attachment_command BEGIN SELECT RAISE(ABORT,'Attachment history immutable'); END;
CREATE TRIGGER guard_attachment_command_delete BEFORE DELETE ON attachment_command BEGIN SELECT RAISE(ABORT,'Attachment history immutable'); END;

CREATE UNIQUE INDEX attachment_audit_one_upload_idx ON attachment_audit_event(attachment_id) WHERE operation='UPLOAD';
UPDATE app_user SET auth_version=auth_version+1 WHERE EXISTS(SELECT 1 FROM user_role ur WHERE ur.org_id=app_user.org_id AND ur.user_id=app_user.id AND ur.role_code IN ('OWNER','PURCHASER'));
COMMIT;
