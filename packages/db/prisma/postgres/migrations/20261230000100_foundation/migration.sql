-- OA-010B: independent PostgreSQL migration.
-- Handwritten CHECK constraints and sealing triggers are intentional.
BEGIN;
CREATE TABLE organization (
  id TEXT PRIMARY KEY NOT NULL CHECK (id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  code TEXT NOT NULL UNIQUE CHECK (code ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$')
);
CREATE TABLE project (
  id TEXT PRIMARY KEY NOT NULL CHECK (id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  org_id TEXT NOT NULL REFERENCES organization(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  code TEXT NOT NULL CHECK (code ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$'),
  UNIQUE(org_id,id), UNIQUE(org_id,code)
);
CREATE TABLE doc_header (
  id TEXT PRIMARY KEY NOT NULL CHECK (id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  org_id TEXT NOT NULL, project_id TEXT NOT NULL,
  doc_type TEXT NOT NULL CHECK (doc_type ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,31}$'),
  doc_no TEXT NOT NULL CHECK (doc_no ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$'),
  status TEXT NOT NULL CHECK (status IN ('DRAFT','SUBMITTED','APPROVED')),
  version INTEGER NOT NULL CHECK (version >= 1 AND version <= 2147483647),
  maker_id TEXT NOT NULL CHECK (maker_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  approver_id TEXT CHECK (approver_id IS NULL OR (approver_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
  CHECK ((status='APPROVED' AND approver_id IS NOT NULL AND maker_id<>approver_id) OR (status<>'APPROVED' AND approver_id IS NULL)),
  FOREIGN KEY(org_id,project_id) REFERENCES project(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  UNIQUE(org_id,project_id,id), UNIQUE(org_id,doc_type,doc_no)
);
CREATE TABLE doc_line (
  id TEXT PRIMARY KEY NOT NULL CHECK (id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  org_id TEXT NOT NULL, project_id TEXT NOT NULL, header_id TEXT NOT NULL,
  line_no INTEGER NOT NULL CHECK (line_no >= 1 AND line_no <= 2147483647),
  FOREIGN KEY(org_id,project_id,header_id) REFERENCES doc_header(org_id,project_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  UNIQUE(org_id,project_id,id), UNIQUE(header_id,line_no)
);
CREATE TABLE posting_event (
  id TEXT PRIMARY KEY NOT NULL CHECK (id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  org_id TEXT NOT NULL, project_id TEXT NOT NULL, source_line_id TEXT NOT NULL,
  event_kind TEXT NOT NULL CHECK (event_kind ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,31}$'),
  occurrence TEXT NOT NULL CHECK (occurrence ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  actor_id TEXT NOT NULL CHECK (actor_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  business_day TEXT NOT NULL CHECK (business_day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND to_char(business_day::date,'YYYY-MM-DD')=business_day),
  posted_at TEXT NOT NULL CHECK (posted_at ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$' AND (posted_at::timestamptz) IS NOT NULL),
  request_hash TEXT NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
  FOREIGN KEY(org_id,project_id,source_line_id) REFERENCES doc_line(org_id,project_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  UNIQUE(org_id,project_id,id), UNIQUE(org_id,source_line_id,event_kind,occurrence)
);
CREATE TABLE journal_event (
  posting_id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL, project_id TEXT NOT NULL,
  line_count INTEGER NOT NULL CHECK (line_count >= 2 AND line_count <= 1000),
  total_cents BIGINT NOT NULL CHECK (total_cents >= 1),
  UNIQUE(org_id,project_id,posting_id),
  FOREIGN KEY(org_id,project_id,posting_id) REFERENCES posting_event(org_id,project_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE journal_line (
  id TEXT PRIMARY KEY NOT NULL CHECK (id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  posting_id TEXT NOT NULL, org_id TEXT NOT NULL, project_id TEXT NOT NULL,
  line_no INTEGER NOT NULL CHECK (line_no >= 1 AND line_no <= 1000),
  account_code TEXT NOT NULL CHECK (account_code ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,31}$'),
  currency TEXT NOT NULL CHECK (currency='CNY'),
  debit_cents BIGINT NOT NULL CHECK (debit_cents >= 0),
  credit_cents BIGINT NOT NULL CHECK (credit_cents >= 0),
  CHECK ((debit_cents>0 AND credit_cents=0) OR (debit_cents=0 AND credit_cents>0)),
  FOREIGN KEY(org_id,project_id,posting_id) REFERENCES journal_event(org_id,project_id,posting_id) ON DELETE RESTRICT ON UPDATE RESTRICT DEFERRABLE INITIALLY DEFERRED,
  UNIQUE(posting_id,line_no)
);
CREATE TABLE idempotency (
  posting_id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL, project_id TEXT NOT NULL, actor_id TEXT NOT NULL CHECK (actor_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  operation TEXT NOT NULL CHECK (operation ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,31}$'),
  idem_key TEXT NOT NULL CHECK (idem_key ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$'),
  request_hash TEXT NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
  UNIQUE(org_id,project_id,posting_id),
  UNIQUE(org_id,project_id,actor_id,operation,idem_key),
  FOREIGN KEY(org_id,project_id,posting_id) REFERENCES posting_event(org_id,project_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE outbox (
  posting_id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL, project_id TEXT NOT NULL,
  topic TEXT NOT NULL CHECK(topic='POSTING_RECORDED'),
  UNIQUE(org_id,project_id,posting_id),
  FOREIGN KEY(org_id,project_id,posting_id) REFERENCES posting_event(org_id,project_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT DEFERRABLE INITIALLY DEFERRED
);
CREATE FUNCTION seal_journal_event() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.posting_id,0));
  IF (SELECT COUNT(*) FROM journal_line WHERE posting_id=NEW.posting_id AND org_id=NEW.org_id AND project_id=NEW.project_id)<>NEW.line_count OR COALESCE((SELECT SUM(debit_cents) FROM journal_line WHERE posting_id=NEW.posting_id AND org_id=NEW.org_id AND project_id=NEW.project_id),0)<>NEW.total_cents OR COALESCE((SELECT SUM(credit_cents) FROM journal_line WHERE posting_id=NEW.posting_id AND org_id=NEW.org_id AND project_id=NEW.project_id),0)<>NEW.total_cents THEN RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='journal imbalance or count mismatch'; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER seal_journal_event BEFORE INSERT ON journal_event FOR EACH ROW EXECUTE FUNCTION seal_journal_event();
CREATE FUNCTION freeze_journal_line_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.posting_id,0));
  IF EXISTS (SELECT 1 FROM journal_event WHERE posting_id=NEW.posting_id) THEN RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='journal already sealed'; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER freeze_journal_line_insert BEFORE INSERT ON journal_line FOR EACH ROW EXECUTE FUNCTION freeze_journal_line_insert();
CREATE FUNCTION seal_posting_event() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  PERFORM h.id FROM doc_header h JOIN doc_line l ON l.header_id=h.id WHERE l.id=NEW.source_line_id FOR UPDATE OF h,l;
  IF NOT EXISTS (SELECT 1 FROM doc_line l JOIN doc_header h ON h.id=l.header_id AND h.org_id=l.org_id AND h.project_id=l.project_id WHERE l.id=NEW.source_line_id AND l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND h.status='APPROVED' AND h.maker_id<>NEW.actor_id AND h.approver_id<>NEW.actor_id) OR NOT EXISTS (SELECT 1 FROM journal_event j WHERE j.posting_id=NEW.id AND j.org_id=NEW.org_id AND j.project_id=NEW.project_id) OR NOT EXISTS (SELECT 1 FROM idempotency i WHERE i.posting_id=NEW.id AND i.org_id=NEW.org_id AND i.project_id=NEW.project_id AND i.actor_id=NEW.actor_id AND i.operation=NEW.event_kind AND i.request_hash=NEW.request_hash) OR NOT EXISTS (SELECT 1 FROM outbox o WHERE o.posting_id=NEW.id AND o.org_id=NEW.org_id AND o.project_id=NEW.project_id) THEN RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='posting requires approval, separate actor and complete children'; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER seal_posting_event BEFORE INSERT ON posting_event FOR EACH ROW EXECUTE FUNCTION seal_posting_event();
CREATE FUNCTION immutable_posting_event_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF TRUE THEN RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='posted record is immutable'; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER immutable_posting_event_update BEFORE UPDATE ON posting_event FOR EACH ROW EXECUTE FUNCTION immutable_posting_event_update();
CREATE FUNCTION immutable_posting_event_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF TRUE THEN RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='posted record is immutable'; END IF;
  RETURN OLD;
END; $$;
CREATE TRIGGER immutable_posting_event_delete BEFORE DELETE ON posting_event FOR EACH ROW EXECUTE FUNCTION immutable_posting_event_delete();
CREATE FUNCTION immutable_journal_event_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF TRUE THEN RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='posted record is immutable'; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER immutable_journal_event_update BEFORE UPDATE ON journal_event FOR EACH ROW EXECUTE FUNCTION immutable_journal_event_update();
CREATE FUNCTION immutable_journal_event_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF TRUE THEN RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='posted record is immutable'; END IF;
  RETURN OLD;
END; $$;
CREATE TRIGGER immutable_journal_event_delete BEFORE DELETE ON journal_event FOR EACH ROW EXECUTE FUNCTION immutable_journal_event_delete();
CREATE FUNCTION immutable_journal_line_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF TRUE THEN RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='posted record is immutable'; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER immutable_journal_line_update BEFORE UPDATE ON journal_line FOR EACH ROW EXECUTE FUNCTION immutable_journal_line_update();
CREATE FUNCTION immutable_journal_line_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF TRUE THEN RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='posted record is immutable'; END IF;
  RETURN OLD;
END; $$;
CREATE TRIGGER immutable_journal_line_delete BEFORE DELETE ON journal_line FOR EACH ROW EXECUTE FUNCTION immutable_journal_line_delete();
CREATE FUNCTION immutable_idempotency_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF TRUE THEN RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='posted record is immutable'; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER immutable_idempotency_update BEFORE UPDATE ON idempotency FOR EACH ROW EXECUTE FUNCTION immutable_idempotency_update();
CREATE FUNCTION immutable_idempotency_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF TRUE THEN RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='posted record is immutable'; END IF;
  RETURN OLD;
END; $$;
CREATE TRIGGER immutable_idempotency_delete BEFORE DELETE ON idempotency FOR EACH ROW EXECUTE FUNCTION immutable_idempotency_delete();
CREATE FUNCTION immutable_outbox_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF TRUE THEN RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='posted record is immutable'; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER immutable_outbox_update BEFORE UPDATE ON outbox FOR EACH ROW EXECUTE FUNCTION immutable_outbox_update();
CREATE FUNCTION immutable_outbox_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF TRUE THEN RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='posted record is immutable'; END IF;
  RETURN OLD;
END; $$;
CREATE TRIGGER immutable_outbox_delete BEFORE DELETE ON outbox FOR EACH ROW EXECUTE FUNCTION immutable_outbox_delete();
CREATE FUNCTION frozen_doc_header_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF EXISTS (SELECT 1 FROM posting_event e JOIN doc_line l ON l.id=e.source_line_id WHERE l.header_id=OLD.id) THEN RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='posted document is immutable'; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER frozen_doc_header_update BEFORE UPDATE ON doc_header FOR EACH ROW EXECUTE FUNCTION frozen_doc_header_update();
CREATE FUNCTION frozen_doc_header_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF EXISTS (SELECT 1 FROM posting_event e JOIN doc_line l ON l.id=e.source_line_id WHERE l.header_id=OLD.id) THEN RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='posted document is immutable'; END IF;
  RETURN OLD;
END; $$;
CREATE TRIGGER frozen_doc_header_delete BEFORE DELETE ON doc_header FOR EACH ROW EXECUTE FUNCTION frozen_doc_header_delete();
CREATE FUNCTION frozen_doc_line_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  PERFORM id FROM doc_header WHERE id=NEW.header_id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM posting_event e JOIN doc_line l ON l.id=e.source_line_id WHERE l.header_id=NEW.header_id) THEN RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='posted document line is immutable'; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER frozen_doc_line_insert BEFORE INSERT ON doc_line FOR EACH ROW EXECUTE FUNCTION frozen_doc_line_insert();
CREATE FUNCTION frozen_doc_line_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  PERFORM id FROM doc_header WHERE id IN (OLD.header_id,NEW.header_id) ORDER BY id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM posting_event e JOIN doc_line l ON l.id=e.source_line_id WHERE l.header_id=OLD.header_id) OR EXISTS (SELECT 1 FROM posting_event e JOIN doc_line l ON l.id=e.source_line_id WHERE l.header_id=NEW.header_id) THEN RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='posted document line is immutable'; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER frozen_doc_line_update BEFORE UPDATE ON doc_line FOR EACH ROW EXECUTE FUNCTION frozen_doc_line_update();
CREATE FUNCTION frozen_doc_line_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  PERFORM id FROM doc_header WHERE id=OLD.header_id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM posting_event e JOIN doc_line l ON l.id=e.source_line_id WHERE l.header_id=OLD.header_id) THEN RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='posted document line is immutable'; END IF;
  RETURN OLD;
END; $$;
CREATE TRIGGER frozen_doc_line_delete BEFORE DELETE ON doc_line FOR EACH ROW EXECUTE FUNCTION frozen_doc_line_delete();
COMMIT;
