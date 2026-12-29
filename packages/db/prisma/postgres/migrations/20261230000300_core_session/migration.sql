-- OA-011B [core] session/credential/audit/rate state. No users, secrets or data seeded.
BEGIN;
CREATE TABLE employee_credential (
  org_id TEXT NOT NULL, user_id TEXT NOT NULL,
  algorithm TEXT NOT NULL CHECK(algorithm='scrypt-v1'),
  salt_hex TEXT NOT NULL CHECK(salt_hex ~ '^[0-9a-f]{32}$'),
  digest_hex TEXT NOT NULL CHECK(digest_hex ~ '^[0-9a-f]{64}$'),
  PRIMARY KEY(org_id,user_id),
  FOREIGN KEY(org_id,user_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE TABLE auth_session (
  id TEXT PRIMARY KEY NOT NULL CHECK(id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  org_id TEXT NOT NULL, user_id TEXT NOT NULL,
  channel TEXT NOT NULL CHECK(channel IN ('WEB','MINI')),
  auth_version BIGINT NOT NULL CHECK(auth_version>=1),
  token_hash TEXT NOT NULL UNIQUE CHECK(token_hash ~ '^[0-9a-f]{64}$'),
  csrf_hash TEXT CHECK(csrf_hash IS NULL OR (csrf_hash ~ '^[0-9a-f]{64}$')),
  created_ms BIGINT NOT NULL CHECK(created_ms>=0),
  expires_ms BIGINT NOT NULL CHECK(expires_ms>created_ms),
  absolute_expires_ms BIGINT NOT NULL CHECK(absolute_expires_ms>=expires_ms),
  revoked_ms BIGINT CHECK(revoked_ms IS NULL OR (revoked_ms>=created_ms)),
  CHECK((channel='WEB' AND csrf_hash IS NOT NULL AND expires_ms=absolute_expires_ms) OR (channel='MINI' AND csrf_hash IS NULL)),
  FOREIGN KEY(org_id,user_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX auth_session_employee_idx ON auth_session(org_id,user_id);
CREATE INDEX auth_session_expiry_idx ON auth_session(expires_ms);
CREATE TABLE login_rate_bucket (
  kind TEXT NOT NULL CHECK(kind IN ('GLOBAL','IP','ACCOUNT')),
  key_hash TEXT NOT NULL CHECK(key_hash ~ '^[0-9a-f]{64}$'),
  window_start BIGINT NOT NULL CHECK(window_start>=0),
  hits INTEGER NOT NULL CHECK(hits BETWEEN 1 AND 120),
  reported INTEGER NOT NULL CHECK(reported IN (0,1)),
  PRIMARY KEY(kind,key_hash)
);
CREATE INDEX login_rate_window_idx ON login_rate_bucket(window_start);
CREATE TABLE auth_audit_event (
  id TEXT PRIMARY KEY NOT NULL CHECK(id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  org_id TEXT REFERENCES organization(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  actor_id TEXT,
  project_id TEXT,
  request_id TEXT NOT NULL UNIQUE CHECK(request_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  channel TEXT NOT NULL CHECK(channel IN ('WEB','MINI')),
  event_code TEXT NOT NULL CHECK(event_code IN ('LOGIN_SUCCEEDED','LOGIN_REJECTED','LOGIN_LIMITED','SESSION_ROTATED','SESSION_LOGOUT','DOCUMENT_HEADERS_EXPORTED')),
  outcome TEXT NOT NULL CHECK(outcome IN ('SUCCESS','REJECTED','THROTTLED')),
  before_state TEXT NOT NULL CHECK(before_state IN ('NONE','ACTIVE')),
  after_state TEXT NOT NULL CHECK(after_state IN ('NONE','ACTIVE','REVOKED')),
  occurred_ms BIGINT NOT NULL CHECK(occurred_ms>=0),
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
CREATE FUNCTION guard_credential_identity() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF NEW.org_id<>OLD.org_id OR NEW.user_id<>OLD.user_id THEN RAISE EXCEPTION 'Credential identity immutable'; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER guard_credential_identity BEFORE UPDATE ON employee_credential FOR EACH ROW EXECUTE FUNCTION guard_credential_identity();
CREATE FUNCTION bump_credential_version() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF TG_OP='DELETE' THEN
    UPDATE app_user SET auth_version=auth_version+1 WHERE org_id=OLD.org_id AND id=OLD.user_id;
  ELSE
    UPDATE app_user SET auth_version=auth_version+1 WHERE org_id=NEW.org_id AND id=NEW.user_id;
  END IF;
  RETURN NULL;
END; $$;
CREATE TRIGGER bump_credential_version AFTER INSERT OR UPDATE OR DELETE ON employee_credential FOR EACH ROW EXECUTE FUNCTION bump_credential_version();
CREATE FUNCTION guard_session_transition() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Session retention is migration-owned'; END IF;
  IF OLD.revoked_ms IS NOT NULL OR (NEW.id IS DISTINCT FROM OLD.id OR NEW.org_id IS DISTINCT FROM OLD.org_id OR NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.channel IS DISTINCT FROM OLD.channel OR NEW.auth_version IS DISTINCT FROM OLD.auth_version OR NEW.created_ms IS DISTINCT FROM OLD.created_ms OR NEW.absolute_expires_ms IS DISTINCT FROM OLD.absolute_expires_ms OR NEW.csrf_hash IS DISTINCT FROM OLD.csrf_hash) OR NOT (
  (NEW.revoked_ms IS NOT NULL AND NEW.token_hash=OLD.token_hash AND NEW.expires_ms=OLD.expires_ms)
  OR (OLD.channel='MINI' AND NEW.revoked_ms IS NULL AND NEW.token_hash<>OLD.token_hash AND NEW.expires_ms>=OLD.expires_ms)
) THEN RAISE EXCEPTION 'Invalid session transition'; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER guard_session_transition BEFORE UPDATE OR DELETE ON auth_session FOR EACH ROW EXECUTE FUNCTION guard_session_transition();
CREATE FUNCTION reject_auth_audit_mutation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  RAISE EXCEPTION 'Security audit is append only';
END; $$;
CREATE TRIGGER reject_auth_audit_mutation BEFORE UPDATE OR DELETE ON auth_audit_event FOR EACH ROW EXECUTE FUNCTION reject_auth_audit_mutation();
COMMIT;
