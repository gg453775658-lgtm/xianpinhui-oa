-- OA-011B [core] session/credential/audit/rate state. No users, secrets or data seeded.
PRAGMA recursive_triggers=ON;
BEGIN;
CREATE TABLE employee_credential (
  org_id TEXT NOT NULL, user_id TEXT NOT NULL,
  algorithm TEXT NOT NULL CHECK(algorithm='scrypt-v1'),
  salt_hex TEXT NOT NULL CHECK(length(salt_hex)=32 AND salt_hex NOT GLOB '*[^0-9a-f]*'),
  digest_hex TEXT NOT NULL CHECK(length(digest_hex)=64 AND digest_hex NOT GLOB '*[^0-9a-f]*'),
  PRIMARY KEY(org_id,user_id),
  FOREIGN KEY(org_id,user_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE TABLE auth_session (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
  org_id TEXT NOT NULL, user_id TEXT NOT NULL,
  channel TEXT NOT NULL CHECK(channel IN ('WEB','MINI')),
  auth_version BIGINT NOT NULL CHECK(typeof(auth_version)='integer' AND auth_version>=1),
  token_hash TEXT NOT NULL UNIQUE CHECK(length(token_hash)=64 AND token_hash NOT GLOB '*[^0-9a-f]*'),
  csrf_hash TEXT CHECK(csrf_hash IS NULL OR (length(csrf_hash)=64 AND csrf_hash NOT GLOB '*[^0-9a-f]*')),
  created_ms BIGINT NOT NULL CHECK(typeof(created_ms)='integer' AND created_ms>=0),
  expires_ms BIGINT NOT NULL CHECK(typeof(expires_ms)='integer' AND expires_ms>created_ms),
  absolute_expires_ms BIGINT NOT NULL CHECK(typeof(absolute_expires_ms)='integer' AND absolute_expires_ms>=expires_ms),
  revoked_ms BIGINT CHECK(revoked_ms IS NULL OR (typeof(revoked_ms)='integer' AND revoked_ms>=created_ms)),
  CHECK((channel='WEB' AND csrf_hash IS NOT NULL AND expires_ms=absolute_expires_ms) OR (channel='MINI' AND csrf_hash IS NULL)),
  FOREIGN KEY(org_id,user_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX auth_session_employee_idx ON auth_session(org_id,user_id);
CREATE INDEX auth_session_expiry_idx ON auth_session(expires_ms);
CREATE TABLE login_rate_bucket (
  kind TEXT NOT NULL CHECK(kind IN ('GLOBAL','IP','ACCOUNT')),
  key_hash TEXT NOT NULL CHECK(length(key_hash)=64 AND key_hash NOT GLOB '*[^0-9a-f]*'),
  window_start BIGINT NOT NULL CHECK(typeof(window_start)='integer' AND window_start>=0),
  hits INTEGER NOT NULL CHECK(typeof(hits)='integer' AND hits BETWEEN 1 AND 120),
  reported INTEGER NOT NULL CHECK(typeof(reported)='integer' AND reported IN (0,1)),
  PRIMARY KEY(kind,key_hash)
);
CREATE INDEX login_rate_window_idx ON login_rate_bucket(window_start);
CREATE TABLE auth_audit_event (
  id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
  org_id TEXT REFERENCES organization(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  actor_id TEXT,
  project_id TEXT,
  request_id TEXT NOT NULL UNIQUE CHECK(length(request_id)=36 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*'),
  channel TEXT NOT NULL CHECK(channel IN ('WEB','MINI')),
  event_code TEXT NOT NULL CHECK(event_code IN ('LOGIN_SUCCEEDED','LOGIN_REJECTED','LOGIN_LIMITED','SESSION_ROTATED','SESSION_LOGOUT','DOCUMENT_HEADERS_EXPORTED')),
  outcome TEXT NOT NULL CHECK(outcome IN ('SUCCESS','REJECTED','THROTTLED')),
  before_state TEXT NOT NULL CHECK(before_state IN ('NONE','ACTIVE')),
  after_state TEXT NOT NULL CHECK(after_state IN ('NONE','ACTIVE','REVOKED')),
  occurred_ms BIGINT NOT NULL CHECK(typeof(occurred_ms)='integer' AND occurred_ms>=0),
  CHECK(actor_id IS NULL OR org_id IS NOT NULL),
  CHECK((event_code='DOCUMENT_HEADERS_EXPORTED' AND project_id IS NOT NULL AND org_id IS NOT NULL) OR (event_code<>'DOCUMENT_HEADERS_EXPORTED' AND project_id IS NULL)),
  CHECK((event_code='LOGIN_SUCCEEDED' AND actor_id IS NOT NULL AND outcome='SUCCESS' AND before_state='NONE' AND after_state='ACTIVE')
    OR (event_code='LOGIN_REJECTED' AND actor_id IS NULL AND outcome='REJECTED' AND before_state='NONE' AND after_state='NONE')
    OR (event_code='LOGIN_LIMITED' AND actor_id IS NULL AND outcome='THROTTLED' AND before_state='NONE' AND after_state='NONE')
    OR (event_code='SESSION_ROTATED' AND actor_id IS NOT NULL AND channel='MINI' AND outcome='SUCCESS' AND before_state='ACTIVE' AND after_state='ACTIVE')
    OR (event_code='SESSION_LOGOUT' AND actor_id IS NOT NULL AND outcome='SUCCESS' AND before_state='ACTIVE' AND after_state='REVOKED')
    OR (event_code='DOCUMENT_HEADERS_EXPORTED' AND actor_id IS NOT NULL AND outcome='SUCCESS' AND before_state='ACTIVE' AND after_state='ACTIVE')),
  FOREIGN KEY(org_id,project_id) REFERENCES project(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX auth_audit_company_time_idx ON auth_audit_event(org_id,occurred_ms,id);

-- Password creation, reset, or removal invalidates existing sessions.
CREATE TRIGGER guard_credential_replace BEFORE INSERT ON employee_credential WHEN EXISTS(SELECT 1 FROM employee_credential c WHERE c.org_id=NEW.org_id AND c.user_id=NEW.user_id)
BEGIN SELECT RAISE(ABORT,'Credential identity conflict'); END;
CREATE TRIGGER guard_credential_identity BEFORE UPDATE ON employee_credential WHEN NEW.org_id<>OLD.org_id OR NEW.user_id<>OLD.user_id
BEGIN SELECT RAISE(ABORT,'Credential identity immutable'); END;
CREATE TRIGGER bump_credential_insert AFTER INSERT ON employee_credential
BEGIN UPDATE app_user SET auth_version=auth_version+1 WHERE org_id=NEW.org_id AND id=NEW.user_id; END;
CREATE TRIGGER bump_credential_update AFTER UPDATE ON employee_credential
BEGIN UPDATE app_user SET auth_version=auth_version+1 WHERE org_id=NEW.org_id AND id=NEW.user_id; END;
CREATE TRIGGER bump_credential_delete AFTER DELETE ON employee_credential
BEGIN UPDATE app_user SET auth_version=auth_version+1 WHERE org_id=OLD.org_id AND id=OLD.user_id; END;
CREATE TRIGGER guard_session_replace BEFORE INSERT ON auth_session WHEN EXISTS(SELECT 1 FROM auth_session s WHERE s.id=NEW.id OR s.token_hash=NEW.token_hash)
BEGIN SELECT RAISE(ABORT,'Session identity conflict'); END;
CREATE TRIGGER guard_session_transition BEFORE UPDATE ON auth_session WHEN OLD.revoked_ms IS NOT NULL OR (NEW.id IS NOT OLD.id OR NEW.org_id IS NOT OLD.org_id OR NEW.user_id IS NOT OLD.user_id OR NEW.channel IS NOT OLD.channel OR NEW.auth_version IS NOT OLD.auth_version OR NEW.created_ms IS NOT OLD.created_ms OR NEW.absolute_expires_ms IS NOT OLD.absolute_expires_ms OR NEW.csrf_hash IS NOT OLD.csrf_hash) OR NOT (
  (NEW.revoked_ms IS NOT NULL AND NEW.token_hash=OLD.token_hash AND NEW.expires_ms=OLD.expires_ms)
  OR (OLD.channel='MINI' AND NEW.revoked_ms IS NULL AND NEW.token_hash<>OLD.token_hash AND NEW.expires_ms>=OLD.expires_ms)
) OR EXISTS(SELECT 1 FROM auth_session s WHERE s.id<>OLD.id AND s.token_hash=NEW.token_hash)
BEGIN SELECT RAISE(ABORT,'Invalid session transition'); END;
CREATE TRIGGER guard_session_delete BEFORE DELETE ON auth_session
BEGIN SELECT RAISE(ABORT,'Session retention is migration-owned'); END;
CREATE TRIGGER guard_auth_audit_replace BEFORE INSERT ON auth_audit_event WHEN EXISTS(SELECT 1 FROM auth_audit_event a WHERE a.id=NEW.id OR a.request_id=NEW.request_id)
BEGIN SELECT RAISE(ABORT,'Audit identity conflict'); END;
CREATE TRIGGER guard_auth_audit_update BEFORE UPDATE ON auth_audit_event
BEGIN SELECT RAISE(ABORT,'Security audit is append only'); END;
CREATE TRIGGER guard_auth_audit_delete BEFORE DELETE ON auth_audit_event
BEGIN SELECT RAISE(ABORT,'Security audit is append only'); END;
COMMIT;
