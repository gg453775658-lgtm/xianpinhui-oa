-- OA-010B: independent SQLite migration.
-- Handwritten CHECK constraints and sealing triggers are intentional.
PRAGMA recursive_triggers=ON;
BEGIN;
CREATE TABLE organization (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
  code TEXT NOT NULL UNIQUE CHECK (length(code) BETWEEN 1 AND 64 AND substr(code,1,1) GLOB '[A-Za-z0-9]' AND code NOT GLOB '*[^A-Za-z0-9_.:-]*')
);
CREATE TABLE project (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
  org_id TEXT NOT NULL REFERENCES organization(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  code TEXT NOT NULL CHECK (length(code) BETWEEN 1 AND 64 AND substr(code,1,1) GLOB '[A-Za-z0-9]' AND code NOT GLOB '*[^A-Za-z0-9_.:-]*'),
  UNIQUE(org_id,id), UNIQUE(org_id,code)
);
CREATE TABLE doc_header (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
  org_id TEXT NOT NULL, project_id TEXT NOT NULL,
  doc_type TEXT NOT NULL CHECK (length(doc_type) BETWEEN 1 AND 32 AND substr(doc_type,1,1) GLOB '[A-Za-z0-9]' AND doc_type NOT GLOB '*[^A-Za-z0-9_.:-]*'),
  doc_no TEXT NOT NULL CHECK (length(doc_no) BETWEEN 1 AND 64 AND substr(doc_no,1,1) GLOB '[A-Za-z0-9]' AND doc_no NOT GLOB '*[^A-Za-z0-9_.:-]*'),
  status TEXT NOT NULL CHECK (status IN ('DRAFT','SUBMITTED','APPROVED')),
  version INTEGER NOT NULL CHECK (typeof(version)='integer' AND version >= 1 AND version <= 2147483647),
  maker_id TEXT NOT NULL CHECK (length(maker_id)=36 AND substr(maker_id,9,1)='-' AND substr(maker_id,14,1)='-' AND substr(maker_id,19,1)='-' AND substr(maker_id,24,1)='-' AND length(replace(maker_id,'-',''))=32 AND replace(maker_id,'-','') NOT GLOB '*[^0-9a-f]*'),
  approver_id TEXT CHECK (approver_id IS NULL OR (length(approver_id)=36 AND substr(approver_id,9,1)='-' AND substr(approver_id,14,1)='-' AND substr(approver_id,19,1)='-' AND substr(approver_id,24,1)='-' AND length(replace(approver_id,'-',''))=32 AND replace(approver_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  CHECK ((status='APPROVED' AND approver_id IS NOT NULL AND maker_id<>approver_id) OR (status<>'APPROVED' AND approver_id IS NULL)),
  FOREIGN KEY(org_id,project_id) REFERENCES project(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  UNIQUE(org_id,project_id,id), UNIQUE(org_id,doc_type,doc_no)
);
CREATE TABLE doc_line (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
  org_id TEXT NOT NULL, project_id TEXT NOT NULL, header_id TEXT NOT NULL,
  line_no INTEGER NOT NULL CHECK (typeof(line_no)='integer' AND line_no >= 1 AND line_no <= 2147483647),
  FOREIGN KEY(org_id,project_id,header_id) REFERENCES doc_header(org_id,project_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  UNIQUE(org_id,project_id,id), UNIQUE(header_id,line_no)
);
CREATE TABLE posting_event (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
  org_id TEXT NOT NULL, project_id TEXT NOT NULL, source_line_id TEXT NOT NULL,
  event_kind TEXT NOT NULL CHECK (length(event_kind) BETWEEN 1 AND 32 AND substr(event_kind,1,1) GLOB '[A-Za-z0-9]' AND event_kind NOT GLOB '*[^A-Za-z0-9_.:-]*'),
  occurrence TEXT NOT NULL CHECK (length(occurrence)=36 AND substr(occurrence,9,1)='-' AND substr(occurrence,14,1)='-' AND substr(occurrence,19,1)='-' AND substr(occurrence,24,1)='-' AND length(replace(occurrence,'-',''))=32 AND replace(occurrence,'-','') NOT GLOB '*[^0-9a-f]*'),
  actor_id TEXT NOT NULL CHECK (length(actor_id)=36 AND substr(actor_id,9,1)='-' AND substr(actor_id,14,1)='-' AND substr(actor_id,19,1)='-' AND substr(actor_id,24,1)='-' AND length(replace(actor_id,'-',''))=32 AND replace(actor_id,'-','') NOT GLOB '*[^0-9a-f]*'),
  business_day TEXT NOT NULL CHECK (length(business_day)=10 AND substr(business_day,1,4)<>'0000' AND date(business_day,'+0 days') IS NOT NULL AND date(business_day,'+0 days')=business_day),
  posted_at TEXT NOT NULL CHECK (length(posted_at)=24 AND strftime('%Y-%m-%dT%H:%M:%fZ',posted_at,'+0 seconds') IS NOT NULL AND strftime('%Y-%m-%dT%H:%M:%fZ',posted_at,'+0 seconds')=posted_at),
  request_hash TEXT NOT NULL CHECK (length(request_hash)=64 AND request_hash NOT GLOB '*[^0-9a-f]*'),
  FOREIGN KEY(org_id,project_id,source_line_id) REFERENCES doc_line(org_id,project_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  UNIQUE(org_id,project_id,id), UNIQUE(org_id,source_line_id,event_kind,occurrence)
);
CREATE TABLE journal_event (
  posting_id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL, project_id TEXT NOT NULL,
  line_count INTEGER NOT NULL CHECK (typeof(line_count)='integer' AND line_count >= 2 AND line_count <= 1000),
  total_cents BIGINT NOT NULL CHECK (typeof(total_cents)='integer' AND total_cents >= 1),
  UNIQUE(org_id,project_id,posting_id),
  FOREIGN KEY(org_id,project_id,posting_id) REFERENCES posting_event(org_id,project_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE journal_line (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
  posting_id TEXT NOT NULL, org_id TEXT NOT NULL, project_id TEXT NOT NULL,
  line_no INTEGER NOT NULL CHECK (typeof(line_no)='integer' AND line_no >= 1 AND line_no <= 1000),
  account_code TEXT NOT NULL CHECK (length(account_code) BETWEEN 1 AND 32 AND substr(account_code,1,1) GLOB '[A-Za-z0-9]' AND account_code NOT GLOB '*[^A-Za-z0-9_.:-]*'),
  currency TEXT NOT NULL CHECK (currency='CNY'),
  debit_cents BIGINT NOT NULL CHECK (typeof(debit_cents)='integer' AND debit_cents >= 0),
  credit_cents BIGINT NOT NULL CHECK (typeof(credit_cents)='integer' AND credit_cents >= 0),
  CHECK ((debit_cents>0 AND credit_cents=0) OR (debit_cents=0 AND credit_cents>0)),
  FOREIGN KEY(org_id,project_id,posting_id) REFERENCES journal_event(org_id,project_id,posting_id) ON DELETE RESTRICT ON UPDATE RESTRICT DEFERRABLE INITIALLY DEFERRED,
  UNIQUE(posting_id,line_no)
);
CREATE TABLE idempotency (
  posting_id TEXT PRIMARY KEY NOT NULL,
  org_id TEXT NOT NULL, project_id TEXT NOT NULL, actor_id TEXT NOT NULL CHECK (length(actor_id)=36 AND substr(actor_id,9,1)='-' AND substr(actor_id,14,1)='-' AND substr(actor_id,19,1)='-' AND substr(actor_id,24,1)='-' AND length(replace(actor_id,'-',''))=32 AND replace(actor_id,'-','') NOT GLOB '*[^0-9a-f]*'),
  operation TEXT NOT NULL CHECK (length(operation) BETWEEN 1 AND 32 AND substr(operation,1,1) GLOB '[A-Za-z0-9]' AND operation NOT GLOB '*[^A-Za-z0-9_.:-]*'),
  idem_key TEXT NOT NULL CHECK (length(idem_key) BETWEEN 1 AND 128 AND substr(idem_key,1,1) GLOB '[A-Za-z0-9]' AND idem_key NOT GLOB '*[^A-Za-z0-9_.:-]*'),
  request_hash TEXT NOT NULL CHECK (length(request_hash)=64 AND request_hash NOT GLOB '*[^0-9a-f]*'),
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
CREATE TRIGGER seal_journal_event BEFORE INSERT ON journal_event
WHEN (SELECT COUNT(*) FROM journal_line WHERE posting_id=NEW.posting_id AND org_id=NEW.org_id AND project_id=NEW.project_id)<>NEW.line_count OR COALESCE((SELECT SUM(debit_cents) FROM journal_line WHERE posting_id=NEW.posting_id AND org_id=NEW.org_id AND project_id=NEW.project_id),0)<>NEW.total_cents OR COALESCE((SELECT SUM(credit_cents) FROM journal_line WHERE posting_id=NEW.posting_id AND org_id=NEW.org_id AND project_id=NEW.project_id),0)<>NEW.total_cents
BEGIN SELECT RAISE(ABORT,'journal imbalance or count mismatch'); END;
CREATE TRIGGER freeze_journal_line_insert BEFORE INSERT ON journal_line
WHEN EXISTS (SELECT 1 FROM journal_event WHERE posting_id=NEW.posting_id)
BEGIN SELECT RAISE(ABORT,'journal already sealed'); END;
CREATE TRIGGER seal_posting_event BEFORE INSERT ON posting_event
WHEN NOT EXISTS (SELECT 1 FROM doc_line l JOIN doc_header h ON h.id=l.header_id AND h.org_id=l.org_id AND h.project_id=l.project_id WHERE l.id=NEW.source_line_id AND l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND h.status='APPROVED' AND h.maker_id<>NEW.actor_id AND h.approver_id<>NEW.actor_id) OR NOT EXISTS (SELECT 1 FROM journal_event j WHERE j.posting_id=NEW.id AND j.org_id=NEW.org_id AND j.project_id=NEW.project_id) OR NOT EXISTS (SELECT 1 FROM idempotency i WHERE i.posting_id=NEW.id AND i.org_id=NEW.org_id AND i.project_id=NEW.project_id AND i.actor_id=NEW.actor_id AND i.operation=NEW.event_kind AND i.request_hash=NEW.request_hash) OR NOT EXISTS (SELECT 1 FROM outbox o WHERE o.posting_id=NEW.id AND o.org_id=NEW.org_id AND o.project_id=NEW.project_id)
BEGIN SELECT RAISE(ABORT,'posting requires approval, separate actor and complete children'); END;
CREATE TRIGGER immutable_posting_event_update BEFORE UPDATE ON posting_event
WHEN TRUE
BEGIN SELECT RAISE(ABORT,'posted record is immutable'); END;
CREATE TRIGGER immutable_posting_event_delete BEFORE DELETE ON posting_event
WHEN TRUE
BEGIN SELECT RAISE(ABORT,'posted record is immutable'); END;
CREATE TRIGGER immutable_journal_event_update BEFORE UPDATE ON journal_event
WHEN TRUE
BEGIN SELECT RAISE(ABORT,'posted record is immutable'); END;
CREATE TRIGGER immutable_journal_event_delete BEFORE DELETE ON journal_event
WHEN TRUE
BEGIN SELECT RAISE(ABORT,'posted record is immutable'); END;
CREATE TRIGGER immutable_journal_line_update BEFORE UPDATE ON journal_line
WHEN TRUE
BEGIN SELECT RAISE(ABORT,'posted record is immutable'); END;
CREATE TRIGGER immutable_journal_line_delete BEFORE DELETE ON journal_line
WHEN TRUE
BEGIN SELECT RAISE(ABORT,'posted record is immutable'); END;
CREATE TRIGGER immutable_idempotency_update BEFORE UPDATE ON idempotency
WHEN TRUE
BEGIN SELECT RAISE(ABORT,'posted record is immutable'); END;
CREATE TRIGGER immutable_idempotency_delete BEFORE DELETE ON idempotency
WHEN TRUE
BEGIN SELECT RAISE(ABORT,'posted record is immutable'); END;
CREATE TRIGGER immutable_outbox_update BEFORE UPDATE ON outbox
WHEN TRUE
BEGIN SELECT RAISE(ABORT,'posted record is immutable'); END;
CREATE TRIGGER immutable_outbox_delete BEFORE DELETE ON outbox
WHEN TRUE
BEGIN SELECT RAISE(ABORT,'posted record is immutable'); END;
CREATE TRIGGER frozen_doc_header_update BEFORE UPDATE ON doc_header
WHEN EXISTS (SELECT 1 FROM posting_event e JOIN doc_line l ON l.id=e.source_line_id WHERE l.header_id=OLD.id)
BEGIN SELECT RAISE(ABORT,'posted document is immutable'); END;
CREATE TRIGGER frozen_doc_header_delete BEFORE DELETE ON doc_header
WHEN EXISTS (SELECT 1 FROM posting_event e JOIN doc_line l ON l.id=e.source_line_id WHERE l.header_id=OLD.id)
BEGIN SELECT RAISE(ABORT,'posted document is immutable'); END;
CREATE TRIGGER frozen_doc_line_insert BEFORE INSERT ON doc_line
WHEN EXISTS (SELECT 1 FROM posting_event e JOIN doc_line l ON l.id=e.source_line_id WHERE l.header_id=NEW.header_id)
BEGIN SELECT RAISE(ABORT,'posted document line is immutable'); END;
CREATE TRIGGER frozen_doc_line_update BEFORE UPDATE ON doc_line
WHEN EXISTS (SELECT 1 FROM posting_event e JOIN doc_line l ON l.id=e.source_line_id WHERE l.header_id=OLD.header_id) OR EXISTS (SELECT 1 FROM posting_event e JOIN doc_line l ON l.id=e.source_line_id WHERE l.header_id=NEW.header_id)
BEGIN SELECT RAISE(ABORT,'posted document line is immutable'); END;
CREATE TRIGGER frozen_doc_line_delete BEFORE DELETE ON doc_line
WHEN EXISTS (SELECT 1 FROM posting_event e JOIN doc_line l ON l.id=e.source_line_id WHERE l.header_id=OLD.header_id)
BEGIN SELECT RAISE(ABORT,'posted document line is immutable'); END;
-- Reject conflicts before SQLite REPLACE can delete the existing row, even with recursive_triggers OFF.
CREATE TRIGGER reject_replace_posting_event BEFORE INSERT ON posting_event
WHEN EXISTS (SELECT 1 FROM posting_event WHERE id=NEW.id OR (org_id=NEW.org_id AND source_line_id=NEW.source_line_id AND event_kind=NEW.event_kind AND occurrence=NEW.occurrence))
BEGIN SELECT RAISE(ABORT,'immutable conflict'); END;
CREATE TRIGGER reject_replace_journal_event BEFORE INSERT ON journal_event
WHEN EXISTS (SELECT 1 FROM journal_event WHERE posting_id=NEW.posting_id)
BEGIN SELECT RAISE(ABORT,'immutable conflict'); END;
CREATE TRIGGER reject_replace_journal_line BEFORE INSERT ON journal_line
WHEN EXISTS (SELECT 1 FROM journal_line WHERE id=NEW.id OR (posting_id=NEW.posting_id AND line_no=NEW.line_no))
BEGIN SELECT RAISE(ABORT,'immutable conflict'); END;
CREATE TRIGGER reject_replace_idempotency BEFORE INSERT ON idempotency
WHEN EXISTS (SELECT 1 FROM idempotency WHERE posting_id=NEW.posting_id OR (org_id=NEW.org_id AND project_id=NEW.project_id AND actor_id=NEW.actor_id AND operation=NEW.operation AND idem_key=NEW.idem_key))
BEGIN SELECT RAISE(ABORT,'immutable conflict'); END;
CREATE TRIGGER reject_replace_outbox BEFORE INSERT ON outbox
WHEN EXISTS (SELECT 1 FROM outbox WHERE posting_id=NEW.posting_id)
BEGIN SELECT RAISE(ABORT,'immutable conflict'); END;
CREATE TRIGGER reject_replace_doc_header BEFORE INSERT ON doc_header
WHEN EXISTS (SELECT 1 FROM doc_header h JOIN doc_line l ON l.header_id=h.id JOIN posting_event e ON e.source_line_id=l.id WHERE h.id=NEW.id OR (h.org_id=NEW.org_id AND h.doc_type=NEW.doc_type AND h.doc_no=NEW.doc_no))
BEGIN SELECT RAISE(ABORT,'immutable conflict'); END;
CREATE TRIGGER reject_replace_doc_line BEFORE INSERT ON doc_line
WHEN EXISTS (SELECT 1 FROM doc_line l JOIN doc_line source ON source.header_id=l.header_id JOIN posting_event e ON e.source_line_id=source.id WHERE l.id=NEW.id OR (l.header_id=NEW.header_id AND l.line_no=NEW.line_no))
BEGIN SELECT RAISE(ABORT,'immutable conflict'); END;
CREATE TRIGGER reject_replace_doc_header_update BEFORE UPDATE ON doc_header
WHEN EXISTS (SELECT 1 FROM doc_header h JOIN doc_line l ON l.header_id=h.id JOIN posting_event e ON e.source_line_id=l.id WHERE h.id<>OLD.id AND (h.id=NEW.id OR (h.org_id=NEW.org_id AND h.doc_type=NEW.doc_type AND h.doc_no=NEW.doc_no)))
BEGIN SELECT RAISE(ABORT,'immutable conflict'); END;
CREATE TRIGGER reject_replace_doc_line_update BEFORE UPDATE ON doc_line
WHEN EXISTS (SELECT 1 FROM doc_line l JOIN doc_line source ON source.header_id=l.header_id JOIN posting_event e ON e.source_line_id=source.id WHERE l.id<>OLD.id AND (l.id=NEW.id OR (l.header_id=NEW.header_id AND l.line_no=NEW.line_no)))
BEGIN SELECT RAISE(ABORT,'immutable conflict'); END;
COMMIT;
