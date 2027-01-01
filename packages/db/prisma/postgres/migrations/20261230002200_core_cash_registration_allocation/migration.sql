-- C-B3: internal recorded cash and reconciliations; no real transfer.
BEGIN;

CREATE TABLE cash_record_request (
 id TEXT NOT NULL CHECK(id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 org_id TEXT NOT NULL CHECK(org_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 kind TEXT NOT NULL,
 direction TEXT NOT NULL,
 party_id TEXT NOT NULL CHECK(party_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 proof_reference TEXT NOT NULL CHECK(proof_reference ~ '^CASH-MAN-20[0-9]{2}-[0-9]{6}$' AND right(proof_reference,6)<>'000000'),
 actual_date TEXT NOT NULL CHECK(actual_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND to_char(actual_date::date,'YYYY-MM-DD')=actual_date),
 total_cents BIGINT NOT NULL CHECK(total_cents>0),
 part_count BIGINT NOT NULL,
 maker_id TEXT NOT NULL CHECK(maker_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 created_ms BIGINT NOT NULL CHECK(created_ms BETWEEN 946656000000 AND 253402185599999),
 corrects_record_id TEXT CHECK(corrects_record_id IS NULL OR (corrects_record_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$')),
 request_version BIGINT NOT NULL DEFAULT 1,
 PRIMARY KEY(id),
 UNIQUE(org_id,id),
 UNIQUE(org_id,proof_reference),
 CHECK(kind IN ('REGISTER','CORRECT')),
 CHECK(direction IN ('RECEIPT','PAYMENT')),
 CHECK((kind='REGISTER' AND corrects_record_id IS NULL) OR (kind='CORRECT' AND corrects_record_id IS NOT NULL)),
 CHECK(part_count BETWEEN 1 AND 200),
 CHECK(request_version=1)
);

CREATE TABLE cash_record_part (
 id TEXT NOT NULL CHECK(id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 org_id TEXT NOT NULL CHECK(org_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 project_id TEXT NOT NULL CHECK(project_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 amount_cents BIGINT NOT NULL CHECK(amount_cents>0),
 corrects_part_id TEXT CHECK(corrects_part_id IS NULL OR (corrects_part_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$')),
 PRIMARY KEY(id),
 UNIQUE(request_id,project_id),
 UNIQUE(org_id,project_id,id)
);

CREATE TABLE cash_allocation_request (
 id TEXT NOT NULL CHECK(id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 org_id TEXT NOT NULL CHECK(org_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 project_id TEXT NOT NULL CHECK(project_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 kind TEXT NOT NULL,
 direction TEXT NOT NULL,
 party_id TEXT NOT NULL CHECK(party_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 proof_reference TEXT NOT NULL CHECK(proof_reference ~ '^CASH-MAN-20[0-9]{2}-[0-9]{6}$' AND right(proof_reference,6)<>'000000'),
 actual_date TEXT NOT NULL CHECK(actual_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND to_char(actual_date::date,'YYYY-MM-DD')=actual_date),
 amount_cents BIGINT NOT NULL CHECK(amount_cents>0),
 line_count BIGINT NOT NULL,
 reverse_of TEXT CHECK(reverse_of IS NULL OR (reverse_of ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$')),
 maker_id TEXT NOT NULL CHECK(maker_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 created_ms BIGINT NOT NULL CHECK(created_ms BETWEEN 946656000000 AND 253402185599999),
 request_version BIGINT NOT NULL DEFAULT 1,
 PRIMARY KEY(id),
 UNIQUE(org_id,project_id,id),
 UNIQUE(org_id,project_id,proof_reference),
 CHECK(kind IN ('ALLOCATE','REVERSE')),
 CHECK(direction IN ('RECEIPT','PAYMENT')),
 CHECK((kind='ALLOCATE' AND reverse_of IS NULL) OR (kind='REVERSE' AND reverse_of IS NOT NULL)),
 CHECK(line_count BETWEEN 1 AND 200),
 CHECK(request_version=1)
);

CREATE TABLE cash_allocation_line (
 id TEXT NOT NULL CHECK(id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 position BIGINT NOT NULL,
 part_id TEXT NOT NULL CHECK(part_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 item_kind TEXT NOT NULL,
 item_id TEXT NOT NULL CHECK(item_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 amount_cents BIGINT NOT NULL CHECK(amount_cents>0),
 original_line_id TEXT CHECK(original_line_id IS NULL OR (original_line_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$')),
 PRIMARY KEY(id),
 UNIQUE(request_id,position),
 UNIQUE(request_id,part_id,item_kind,item_id,original_line_id),
 CHECK(position BETWEEN 1 AND 200),
 CHECK(item_kind IN ('AR','AP'))
);

CREATE TABLE cash_record_event (
 request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 id TEXT NOT NULL CHECK(id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 version BIGINT NOT NULL,
 actor_id TEXT NOT NULL CHECK(actor_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 operation TEXT NOT NULL,
 reason TEXT,
 occurred_ms BIGINT NOT NULL CHECK(occurred_ms BETWEEN 946656000000 AND 253402185599999),
 business_day TEXT NOT NULL CHECK(business_day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND to_char(business_day::date,'YYYY-MM-DD')=business_day),
 PRIMARY KEY(id),
 UNIQUE(request_id,version),
 UNIQUE(request_id,id,actor_id,operation),
 CHECK((version=1 AND operation='REQUESTED' AND reason IS NULL) OR (version=2 AND operation='APPROVED' AND reason IS NULL) OR (version=2 AND operation IN ('REJECTED','CANCELLED') AND reason IS NOT NULL AND reason IN ('PROOF_NOT_CONFIRMED','WRONG_REFERENCE','WRONG_AMOUNT','STALE_SOURCE','OTHER_REVIEW')) OR (version=3 AND operation='POSTED' AND reason IS NULL) OR (version=3 AND operation='VOIDED' AND reason IS NOT NULL AND reason IN ('PROOF_NOT_CONFIRMED','WRONG_REFERENCE','WRONG_AMOUNT','STALE_SOURCE','OTHER_REVIEW')))
);

CREATE TABLE cash_record_command (
 org_id TEXT NOT NULL CHECK(org_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 actor_id TEXT NOT NULL CHECK(actor_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 operation TEXT NOT NULL,
 idem_key TEXT NOT NULL CHECK(idem_key ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$'),
 request_hash TEXT NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 event_id TEXT NOT NULL CHECK(event_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 PRIMARY KEY(org_id,actor_id,operation,idem_key),
 UNIQUE(request_id,event_id,actor_id,operation),
 UNIQUE(event_id)
);

CREATE TABLE cash_allocation_event (
 request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 id TEXT NOT NULL CHECK(id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 version BIGINT NOT NULL,
 actor_id TEXT NOT NULL CHECK(actor_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 operation TEXT NOT NULL,
 reason TEXT,
 occurred_ms BIGINT NOT NULL CHECK(occurred_ms BETWEEN 946656000000 AND 253402185599999),
 business_day TEXT NOT NULL CHECK(business_day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND to_char(business_day::date,'YYYY-MM-DD')=business_day),
 PRIMARY KEY(id),
 UNIQUE(request_id,version),
 UNIQUE(request_id,id,actor_id,operation),
 CHECK((version=1 AND operation='REQUESTED' AND reason IS NULL) OR (version=2 AND operation='APPROVED' AND reason IS NULL) OR (version=2 AND operation IN ('REJECTED','CANCELLED') AND reason IS NOT NULL AND reason IN ('PROOF_NOT_CONFIRMED','WRONG_REFERENCE','WRONG_AMOUNT','STALE_SOURCE','OTHER_REVIEW')) OR (version=3 AND operation='POSTED' AND reason IS NULL) OR (version=3 AND operation='VOIDED' AND reason IS NOT NULL AND reason IN ('PROOF_NOT_CONFIRMED','WRONG_REFERENCE','WRONG_AMOUNT','STALE_SOURCE','OTHER_REVIEW')))
);

CREATE TABLE cash_allocation_command (
 org_id TEXT NOT NULL CHECK(org_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 project_id TEXT NOT NULL CHECK(project_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 actor_id TEXT NOT NULL CHECK(actor_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 operation TEXT NOT NULL,
 idem_key TEXT NOT NULL CHECK(idem_key ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$'),
 request_hash TEXT NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 event_id TEXT NOT NULL CHECK(event_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 PRIMARY KEY(org_id,project_id,actor_id,operation,idem_key),
 UNIQUE(request_id,event_id,actor_id,operation),
 UNIQUE(event_id)
);

CREATE TABLE cash_record_posting (
 part_id TEXT NOT NULL CHECK(part_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 org_id TEXT NOT NULL CHECK(org_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 project_id TEXT NOT NULL CHECK(project_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 posting_id TEXT NOT NULL CHECK(posting_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 source_line_id TEXT NOT NULL CHECK(source_line_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 actor_id TEXT NOT NULL CHECK(actor_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 event_id TEXT NOT NULL CHECK(event_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 amount_cents BIGINT NOT NULL CHECK(amount_cents>0),
 corrects_part_id TEXT CHECK(corrects_part_id IS NULL OR (corrects_part_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$')),
 PRIMARY KEY(part_id),
 UNIQUE(posting_id),
 UNIQUE(source_line_id),
 UNIQUE(corrects_part_id)
);

CREATE TABLE cash_allocation_posting (
 request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 org_id TEXT NOT NULL CHECK(org_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 project_id TEXT NOT NULL CHECK(project_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 kind TEXT NOT NULL,
 posting_id TEXT NOT NULL CHECK(posting_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 source_line_id TEXT NOT NULL CHECK(source_line_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 actor_id TEXT NOT NULL CHECK(actor_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 event_id TEXT NOT NULL CHECK(event_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 amount_cents BIGINT NOT NULL CHECK(amount_cents>0),
 PRIMARY KEY(request_id),
 UNIQUE(posting_id),
 UNIQUE(source_line_id),
 UNIQUE(org_id,project_id,request_id),
 CHECK(kind IN ('ALLOCATE','REVERSE'))
);

CREATE TABLE cash_allocation_post_line (
 id TEXT NOT NULL CHECK(id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 org_id TEXT NOT NULL CHECK(org_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 project_id TEXT NOT NULL CHECK(project_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 part_id TEXT NOT NULL CHECK(part_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 item_kind TEXT NOT NULL,
 item_id TEXT NOT NULL CHECK(item_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 party_id TEXT NOT NULL CHECK(party_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 amount_cents BIGINT NOT NULL CHECK(amount_cents>0),
 original_line_id TEXT CHECK(original_line_id IS NULL OR (original_line_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$')),
 PRIMARY KEY(id),
 CHECK(item_kind IN ('AR','AP'))
);

CREATE TABLE cash_allocation_reversal (
 reversal_line_id TEXT NOT NULL CHECK(reversal_line_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 original_line_id TEXT NOT NULL CHECK(original_line_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 amount_cents BIGINT NOT NULL CHECK(amount_cents>0),
 PRIMARY KEY(reversal_line_id),
 CHECK(reversal_line_id<>original_line_id)
);

CREATE TABLE finance_item_guard (
 org_id TEXT NOT NULL CHECK(org_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 project_id TEXT NOT NULL CHECK(project_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 item_kind TEXT NOT NULL,
 item_id TEXT NOT NULL CHECK(item_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 generation BIGINT NOT NULL,
 last_event_ms BIGINT NOT NULL CHECK(last_event_ms BETWEEN 946656000000 AND 253402185599999),
 PRIMARY KEY(org_id,project_id,item_kind,item_id),
 CHECK(item_kind IN ('AR','AP','CASH_PART')),
 CHECK(generation>=0),
 CHECK(last_event_ms>=946656000000)
);

ALTER TABLE cash_record_request ADD CONSTRAINT c22_cash_record_request_fk8 FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id);

ALTER TABLE cash_record_request ADD CONSTRAINT c22_cash_record_request_fk9 FOREIGN KEY(org_id,corrects_record_id) REFERENCES cash_record_request(org_id,id);

ALTER TABLE cash_record_request ADD CONSTRAINT c22_cash_record_request_fk10 FOREIGN KEY(id,request_version) REFERENCES cash_record_event(request_id,version) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE cash_record_part ADD CONSTRAINT c22_cash_record_part_fk3 FOREIGN KEY(org_id,request_id) REFERENCES cash_record_request(org_id,id);

ALTER TABLE cash_record_part ADD CONSTRAINT c22_cash_record_part_fk4 FOREIGN KEY(org_id,project_id) REFERENCES project_profile(org_id,project_id);

ALTER TABLE cash_record_part ADD CONSTRAINT c22_cash_record_part_fk5 FOREIGN KEY(org_id,project_id,corrects_part_id) REFERENCES cash_record_part(org_id,project_id,id);

ALTER TABLE cash_allocation_request ADD CONSTRAINT c22_cash_allocation_request_fk8 FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id);

ALTER TABLE cash_allocation_request ADD CONSTRAINT c22_cash_allocation_request_fk9 FOREIGN KEY(org_id,project_id) REFERENCES project_profile(org_id,project_id);

ALTER TABLE cash_allocation_request ADD CONSTRAINT c22_cash_allocation_request_fk10 FOREIGN KEY(org_id,project_id,reverse_of) REFERENCES cash_allocation_request(org_id,project_id,id);

ALTER TABLE cash_allocation_request ADD CONSTRAINT c22_cash_allocation_request_fk11 FOREIGN KEY(id,request_version) REFERENCES cash_allocation_event(request_id,version) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE cash_allocation_line ADD CONSTRAINT c22_cash_allocation_line_fk5 FOREIGN KEY(request_id) REFERENCES cash_allocation_request(id);

ALTER TABLE cash_allocation_line ADD CONSTRAINT c22_cash_allocation_line_fk6 FOREIGN KEY(part_id) REFERENCES cash_record_part(id);

ALTER TABLE cash_allocation_line ADD CONSTRAINT c22_cash_allocation_line_fk7 FOREIGN KEY(original_line_id) REFERENCES cash_allocation_post_line(id);

ALTER TABLE cash_record_event ADD CONSTRAINT c22_cash_record_event_fk3 FOREIGN KEY(request_id) REFERENCES cash_record_request(id);

ALTER TABLE cash_record_event ADD CONSTRAINT c22_cash_record_event_fk4 FOREIGN KEY(request_id,id,actor_id,operation) REFERENCES cash_record_command(request_id,event_id,actor_id,operation) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE cash_record_command ADD CONSTRAINT c22_cash_record_command_fk3 FOREIGN KEY(org_id,request_id) REFERENCES cash_record_request(org_id,id);

ALTER TABLE cash_record_command ADD CONSTRAINT c22_cash_record_command_fk4 FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id);

ALTER TABLE cash_record_command ADD CONSTRAINT c22_cash_record_command_fk5 FOREIGN KEY(request_id,event_id,actor_id,operation) REFERENCES cash_record_event(request_id,id,actor_id,operation) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE cash_allocation_event ADD CONSTRAINT c22_cash_allocation_event_fk3 FOREIGN KEY(request_id) REFERENCES cash_allocation_request(id);

ALTER TABLE cash_allocation_event ADD CONSTRAINT c22_cash_allocation_event_fk4 FOREIGN KEY(request_id,id,actor_id,operation) REFERENCES cash_allocation_command(request_id,event_id,actor_id,operation) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE cash_allocation_command ADD CONSTRAINT c22_cash_allocation_command_fk3 FOREIGN KEY(org_id,project_id,request_id) REFERENCES cash_allocation_request(org_id,project_id,id);

ALTER TABLE cash_allocation_command ADD CONSTRAINT c22_cash_allocation_command_fk4 FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id);

ALTER TABLE cash_allocation_command ADD CONSTRAINT c22_cash_allocation_command_fk5 FOREIGN KEY(request_id,event_id,actor_id,operation) REFERENCES cash_allocation_event(request_id,id,actor_id,operation) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE cash_record_posting ADD CONSTRAINT c22_cash_record_posting_fk4 FOREIGN KEY(org_id,request_id) REFERENCES cash_record_request(org_id,id);

ALTER TABLE cash_record_posting ADD CONSTRAINT c22_cash_record_posting_fk5 FOREIGN KEY(org_id,project_id,part_id) REFERENCES cash_record_part(org_id,project_id,id);

ALTER TABLE cash_record_posting ADD CONSTRAINT c22_cash_record_posting_fk6 FOREIGN KEY(org_id,project_id,posting_id) REFERENCES posting_event(org_id,project_id,id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE cash_record_posting ADD CONSTRAINT c22_cash_record_posting_fk7 FOREIGN KEY(org_id,project_id,source_line_id) REFERENCES doc_line(org_id,project_id,id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE cash_record_posting ADD CONSTRAINT c22_cash_record_posting_fk8 FOREIGN KEY(event_id) REFERENCES cash_record_event(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE cash_allocation_posting ADD CONSTRAINT c22_cash_allocation_posting_fk5 FOREIGN KEY(org_id,project_id,request_id) REFERENCES cash_allocation_request(org_id,project_id,id);

ALTER TABLE cash_allocation_posting ADD CONSTRAINT c22_cash_allocation_posting_fk6 FOREIGN KEY(org_id,project_id,posting_id) REFERENCES posting_event(org_id,project_id,id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE cash_allocation_posting ADD CONSTRAINT c22_cash_allocation_posting_fk7 FOREIGN KEY(org_id,project_id,source_line_id) REFERENCES doc_line(org_id,project_id,id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE cash_allocation_posting ADD CONSTRAINT c22_cash_allocation_posting_fk8 FOREIGN KEY(event_id) REFERENCES cash_allocation_event(id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE cash_allocation_post_line ADD CONSTRAINT c22_cash_allocation_post_line_fk2 FOREIGN KEY(id) REFERENCES cash_allocation_line(id);

ALTER TABLE cash_allocation_post_line ADD CONSTRAINT c22_cash_allocation_post_line_fk3 FOREIGN KEY(org_id,project_id,request_id) REFERENCES cash_allocation_posting(org_id,project_id,request_id);

ALTER TABLE cash_allocation_post_line ADD CONSTRAINT c22_cash_allocation_post_line_fk4 FOREIGN KEY(org_id,project_id,part_id) REFERENCES cash_record_part(org_id,project_id,id);

ALTER TABLE cash_allocation_post_line ADD CONSTRAINT c22_cash_allocation_post_line_fk5 FOREIGN KEY(original_line_id) REFERENCES cash_allocation_post_line(id);

ALTER TABLE cash_allocation_reversal ADD CONSTRAINT c22_cash_allocation_reversal_fk2 FOREIGN KEY(reversal_line_id) REFERENCES cash_allocation_post_line(id);

ALTER TABLE cash_allocation_reversal ADD CONSTRAINT c22_cash_allocation_reversal_fk3 FOREIGN KEY(original_line_id) REFERENCES cash_allocation_post_line(id);

ALTER TABLE finance_item_guard ADD CONSTRAINT c22_finance_item_guard_fk4 FOREIGN KEY(org_id,project_id) REFERENCES project_profile(org_id,project_id);

DROP TRIGGER guard_permission_catalog ON permission;
DROP TRIGGER guard_role_permission_catalog ON role_permission;

INSERT INTO permission(code) VALUES ('cash.registration.request'),('cash.registration.review'),('cash.registration.post'),('cash.allocation.request'),('cash.allocation.review'),('cash.allocation.post'),('cash.allocation.reverse.request'),('cash.allocation.reverse.review'),('cash.allocation.reverse.post'),('cash.registration.read'),('cash.allocation.read');

INSERT INTO role_permission(role_code,permission_code) VALUES ('FINANCE','cash.registration.request'),('OWNER','cash.registration.review'),('FINANCE','cash.registration.post'),('FINANCE','cash.allocation.request'),('OWNER','cash.allocation.review'),('FINANCE','cash.allocation.post'),('FINANCE','cash.allocation.reverse.request'),('OWNER','cash.allocation.reverse.review'),('FINANCE','cash.allocation.reverse.post'),('OWNER','cash.registration.read'),('FINANCE','cash.registration.read'),('OWNER','cash.allocation.read'),('FINANCE','cash.allocation.read');

CREATE TRIGGER guard_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();
CREATE TRIGGER guard_role_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON role_permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();

UPDATE app_user SET auth_version=auth_version+1 WHERE EXISTS(SELECT 1 FROM user_role ur WHERE ur.org_id=app_user.org_id AND ur.user_id=app_user.id AND ur.role_code IN ('OWNER','FINANCE'));

CREATE FUNCTION c22_cash_record_request_immutable_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'C-B3 invariant: c22_cash_record_request_immutable'; END IF; RETURN NEW; END $$;
CREATE TRIGGER c22_cash_record_request_immutable BEFORE UPDATE OR DELETE ON cash_record_request FOR EACH ROW EXECUTE FUNCTION c22_cash_record_request_immutable_fn();

CREATE FUNCTION c22_cash_record_part_immutable_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'C-B3 invariant: c22_cash_record_part_immutable'; END IF; RETURN NEW; END $$;
CREATE TRIGGER c22_cash_record_part_immutable BEFORE UPDATE OR DELETE ON cash_record_part FOR EACH ROW EXECUTE FUNCTION c22_cash_record_part_immutable_fn();

CREATE FUNCTION c22_cash_allocation_request_immutable_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'C-B3 invariant: c22_cash_allocation_request_immutable'; END IF; RETURN NEW; END $$;
CREATE TRIGGER c22_cash_allocation_request_immutable BEFORE UPDATE OR DELETE ON cash_allocation_request FOR EACH ROW EXECUTE FUNCTION c22_cash_allocation_request_immutable_fn();

CREATE FUNCTION c22_cash_allocation_line_immutable_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'C-B3 invariant: c22_cash_allocation_line_immutable'; END IF; RETURN NEW; END $$;
CREATE TRIGGER c22_cash_allocation_line_immutable BEFORE UPDATE OR DELETE ON cash_allocation_line FOR EACH ROW EXECUTE FUNCTION c22_cash_allocation_line_immutable_fn();

CREATE FUNCTION c22_cash_record_event_immutable_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'C-B3 invariant: c22_cash_record_event_immutable'; END IF; RETURN NEW; END $$;
CREATE TRIGGER c22_cash_record_event_immutable BEFORE UPDATE OR DELETE ON cash_record_event FOR EACH ROW EXECUTE FUNCTION c22_cash_record_event_immutable_fn();

CREATE FUNCTION c22_cash_record_command_immutable_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'C-B3 invariant: c22_cash_record_command_immutable'; END IF; RETURN NEW; END $$;
CREATE TRIGGER c22_cash_record_command_immutable BEFORE UPDATE OR DELETE ON cash_record_command FOR EACH ROW EXECUTE FUNCTION c22_cash_record_command_immutable_fn();

CREATE FUNCTION c22_cash_allocation_event_immutable_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'C-B3 invariant: c22_cash_allocation_event_immutable'; END IF; RETURN NEW; END $$;
CREATE TRIGGER c22_cash_allocation_event_immutable BEFORE UPDATE OR DELETE ON cash_allocation_event FOR EACH ROW EXECUTE FUNCTION c22_cash_allocation_event_immutable_fn();

CREATE FUNCTION c22_cash_allocation_command_immutable_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'C-B3 invariant: c22_cash_allocation_command_immutable'; END IF; RETURN NEW; END $$;
CREATE TRIGGER c22_cash_allocation_command_immutable BEFORE UPDATE OR DELETE ON cash_allocation_command FOR EACH ROW EXECUTE FUNCTION c22_cash_allocation_command_immutable_fn();

CREATE FUNCTION c22_cash_record_posting_immutable_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'C-B3 invariant: c22_cash_record_posting_immutable'; END IF; RETURN NEW; END $$;
CREATE TRIGGER c22_cash_record_posting_immutable BEFORE UPDATE OR DELETE ON cash_record_posting FOR EACH ROW EXECUTE FUNCTION c22_cash_record_posting_immutable_fn();

CREATE FUNCTION c22_cash_allocation_posting_immutable_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'C-B3 invariant: c22_cash_allocation_posting_immutable'; END IF; RETURN NEW; END $$;
CREATE TRIGGER c22_cash_allocation_posting_immutable BEFORE UPDATE OR DELETE ON cash_allocation_posting FOR EACH ROW EXECUTE FUNCTION c22_cash_allocation_posting_immutable_fn();

CREATE FUNCTION c22_cash_allocation_post_line_immutable_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'C-B3 invariant: c22_cash_allocation_post_line_immutable'; END IF; RETURN NEW; END $$;
CREATE TRIGGER c22_cash_allocation_post_line_immutable BEFORE UPDATE OR DELETE ON cash_allocation_post_line FOR EACH ROW EXECUTE FUNCTION c22_cash_allocation_post_line_immutable_fn();

CREATE FUNCTION c22_cash_allocation_reversal_immutable_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'C-B3 invariant: c22_cash_allocation_reversal_immutable'; END IF; RETURN NEW; END $$;
CREATE TRIGGER c22_cash_allocation_reversal_immutable BEFORE UPDATE OR DELETE ON cash_allocation_reversal FOR EACH ROW EXECUTE FUNCTION c22_cash_allocation_reversal_immutable_fn();

CREATE INDEX c22_rec_scope ON cash_record_request(org_id,id);

CREATE INDEX c22_rec_part_scope ON cash_record_part(org_id,project_id,id);

CREATE INDEX c22_alloc_scope ON cash_allocation_request(org_id,project_id,id);

CREATE UNIQUE INDEX c22_alloc_distinct_actual ON cash_allocation_line(request_id,part_id,item_kind,item_id) WHERE original_line_id IS NULL;
CREATE UNIQUE INDEX c22_reverse_distinct_actual ON cash_allocation_line(request_id,original_line_id) WHERE original_line_id IS NOT NULL;
CREATE INDEX c22_alloc_item ON cash_allocation_post_line(org_id,project_id,item_kind,item_id);

CREATE INDEX c22_alloc_part ON cash_allocation_post_line(org_id,project_id,part_id);

CREATE INDEX c22_reverse_source ON cash_allocation_reversal(original_line_id);

CREATE FUNCTION c22_record_event_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.business_day<>(to_char((to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai'),'YYYY-MM-DD')) OR NOT EXISTS(SELECT 1 FROM cash_record_request r LEFT JOIN cash_record_event p ON p.request_id=r.id AND p.version=NEW.version-1 LEFT JOIN cash_record_event a ON a.request_id=r.id AND a.version=2 AND a.operation='APPROVED' WHERE r.id=NEW.request_id AND ((NEW.operation='REQUESTED' AND NEW.version=1 AND NEW.occurred_ms=r.created_ms AND NEW.actor_id=r.maker_id AND (SELECT COUNT(*) FROM cash_record_part x WHERE x.request_id=r.id)=r.part_count AND (SELECT SUM(x.amount_cents) FROM cash_record_part x WHERE x.request_id=r.id)=r.total_cents AND NOT EXISTS(SELECT 1 FROM cash_record_part x WHERE x.request_id=r.id AND NOT((r.direction='RECEIPT' AND EXISTS(SELECT 1 FROM project_customer c WHERE c.org_id=r.org_id AND c.project_id=x.project_id AND c.customer_id=r.party_id)) OR (r.direction='PAYMENT' AND EXISTS(SELECT 1 FROM project_supplier c WHERE c.org_id=r.org_id AND c.project_id=x.project_id AND c.supplier_id=r.party_id)))) AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='cash.registration.request' WHERE u.org_id=r.org_id AND u.id=r.maker_id AND u.enabled=1 AND ur.role_code='FINANCE' AND NOT EXISTS(SELECT 1 FROM cash_record_part x WHERE x.request_id=r.id AND NOT EXISTS(SELECT 1 FROM project_member m WHERE m.org_id=r.org_id AND m.project_id=x.project_id AND m.user_id=u.id AND m.role_code='FINANCE')))) OR (NEW.version=2 AND p.operation='REQUESTED' AND NEW.occurred_ms>=p.occurred_ms AND ((NEW.operation='CANCELLED' AND NEW.actor_id=r.maker_id AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='cash.registration.request' WHERE u.org_id=r.org_id AND u.id=r.maker_id AND u.enabled=1 AND ur.role_code='FINANCE' AND NOT EXISTS(SELECT 1 FROM cash_record_part x WHERE x.request_id=r.id AND NOT EXISTS(SELECT 1 FROM project_member m WHERE m.org_id=r.org_id AND m.project_id=x.project_id AND m.user_id=u.id AND m.role_code='FINANCE')))) OR (NEW.actor_id<>r.maker_id AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='cash.registration.review' WHERE u.org_id=r.org_id AND u.id=NEW.actor_id AND u.enabled=1 AND ur.role_code='OWNER') AND (NEW.operation='REJECTED' OR (NEW.operation='APPROVED' AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='cash.registration.request' WHERE u.org_id=r.org_id AND u.id=r.maker_id AND u.enabled=1 AND ur.role_code='FINANCE' AND NOT EXISTS(SELECT 1 FROM cash_record_part x WHERE x.request_id=r.id AND NOT EXISTS(SELECT 1 FROM project_member m WHERE m.org_id=r.org_id AND m.project_id=x.project_id AND m.user_id=u.id AND m.role_code='FINANCE')))))))) OR (NEW.version=3 AND p.operation='APPROVED' AND NEW.occurred_ms>=p.occurred_ms AND NEW.actor_id<>r.maker_id AND ((NEW.operation='VOIDED' AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='cash.registration.review' WHERE u.org_id=r.org_id AND u.id=NEW.actor_id AND u.enabled=1 AND ur.role_code='OWNER')) OR (NEW.operation='POSTED' AND NEW.actor_id<>a.actor_id AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='cash.registration.post' WHERE u.org_id=r.org_id AND u.id=NEW.actor_id AND u.enabled=1 AND ur.role_code='FINANCE' AND NOT EXISTS(SELECT 1 FROM cash_record_part x WHERE x.request_id=r.id AND NOT EXISTS(SELECT 1 FROM project_member m WHERE m.org_id=r.org_id AND m.project_id=x.project_id AND m.user_id=u.id AND m.role_code='FINANCE'))) AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='cash.registration.request' WHERE u.org_id=r.org_id AND u.id=r.maker_id AND u.enabled=1 AND ur.role_code='FINANCE' AND NOT EXISTS(SELECT 1 FROM cash_record_part x WHERE x.request_id=r.id AND NOT EXISTS(SELECT 1 FROM project_member m WHERE m.org_id=r.org_id AND m.project_id=x.project_id AND m.user_id=u.id AND m.role_code='FINANCE'))) AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='cash.registration.review' WHERE u.org_id=r.org_id AND u.id=a.actor_id AND u.enabled=1 AND ur.role_code='OWNER') AND (SELECT COUNT(*) FROM cash_record_posting p WHERE p.request_id=r.id AND p.actor_id=NEW.actor_id AND p.event_id=NEW.id)=r.part_count))))) THEN RAISE EXCEPTION 'C-B3 invariant: c22_record_event'; END IF; RETURN NEW; END $$;
CREATE TRIGGER c22_record_event BEFORE INSERT ON cash_record_event FOR EACH ROW EXECUTE FUNCTION c22_record_event_fn();

CREATE FUNCTION c22_record_ledger_seal_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF (NEW.event_kind IN ('CASH_REGISTERED','CASH_REGISTRATION_CORRECTED') OR EXISTS(SELECT 1 FROM cash_record_posting h WHERE h.posting_id=NEW.id)) AND NOT EXISTS(SELECT 1 FROM cash_record_posting h JOIN cash_record_request r ON r.id=h.request_id JOIN cash_record_part f ON f.id=h.part_id AND f.request_id=r.id AND f.org_id=h.org_id AND f.project_id=h.project_id JOIN cash_record_event e ON e.request_id=r.id AND e.id=h.event_id AND e.operation='POSTED' JOIN cash_record_event a ON a.request_id=r.id AND a.operation='APPROVED' JOIN cash_record_command c ON c.request_id=r.id AND c.event_id=e.id JOIN doc_line l ON l.id=h.source_line_id JOIN doc_header d ON d.id=l.header_id JOIN journal_event j ON j.posting_id=h.posting_id JOIN idempotency i ON i.posting_id=h.posting_id WHERE h.posting_id=NEW.id AND NEW.org_id=h.org_id AND NEW.project_id=h.project_id AND NEW.source_line_id=h.source_line_id AND NEW.occurrence=h.part_id AND NEW.event_kind=CASE r.kind WHEN 'REGISTER' THEN 'CASH_REGISTERED' ELSE 'CASH_REGISTRATION_CORRECTED' END AND NEW.actor_id=e.actor_id AND NEW.actor_id=h.actor_id AND NEW.business_day=e.business_day AND NEW.request_hash=c.request_hash AND i.idem_key=c.idem_key AND d.doc_type='CASH_INTERNAL' AND d.maker_id=r.maker_id AND d.approver_id=a.actor_id AND j.line_count=2 AND j.total_cents=h.amount_cents AND EXISTS(SELECT 1 FROM journal_line b WHERE b.posting_id=h.posting_id AND b.line_no=1 AND b.account_code=(CASE WHEN r.direction='RECEIPT' AND r.kind='REGISTER' THEN 'CASH_REGISTERED_ASSET' WHEN r.direction='RECEIPT' THEN 'CUSTOMER_ADVANCE' WHEN r.kind='REGISTER' THEN 'SUPPLIER_PREPAYMENT' ELSE 'CASH_REGISTERED_ASSET' END) AND b.debit_cents=h.amount_cents AND b.credit_cents=0) AND EXISTS(SELECT 1 FROM journal_line b WHERE b.posting_id=h.posting_id AND b.line_no=2 AND b.account_code=(CASE WHEN r.direction='RECEIPT' AND r.kind='REGISTER' THEN 'CUSTOMER_ADVANCE' WHEN r.direction='RECEIPT' THEN 'CASH_REGISTERED_ASSET' WHEN r.kind='REGISTER' THEN 'CASH_REGISTERED_ASSET' ELSE 'SUPPLIER_PREPAYMENT' END) AND b.debit_cents=0 AND b.credit_cents=h.amount_cents) AND f.amount_cents=h.amount_cents AND ((r.kind='REGISTER' AND h.corrects_part_id IS NULL AND f.corrects_part_id IS NULL) OR (r.kind='CORRECT' AND f.corrects_part_id=h.corrects_part_id AND EXISTS(SELECT 1 FROM cash_record_part orig JOIN cash_record_posting p ON p.part_id=orig.id JOIN posting_event e ON e.id=p.posting_id WHERE orig.id=h.corrects_part_id AND orig.request_id=r.corrects_record_id AND orig.amount_cents=h.amount_cents AND orig.org_id=h.org_id AND orig.project_id=h.project_id)))) THEN RAISE EXCEPTION 'C-B3 invariant: c22_record_ledger_seal'; END IF; RETURN NEW; END $$;
CREATE TRIGGER c22_record_ledger_seal BEFORE INSERT ON posting_event FOR EACH ROW EXECUTE FUNCTION c22_record_ledger_seal_fn();

CREATE FUNCTION c22_record_late_child_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF EXISTS(SELECT 1 FROM cash_record_event e WHERE e.request_id=NEW.request_id) THEN RAISE EXCEPTION 'C-B3 invariant: c22_record_late_child'; END IF; RETURN NEW; END $$;
CREATE TRIGGER c22_record_late_child BEFORE INSERT ON cash_record_part FOR EACH ROW EXECUTE FUNCTION c22_record_late_child_fn();

CREATE FUNCTION c22_allocation_event_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.business_day<>(to_char((to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai'),'YYYY-MM-DD')) OR NOT EXISTS(SELECT 1 FROM cash_allocation_request r LEFT JOIN cash_allocation_event p ON p.request_id=r.id AND p.version=NEW.version-1 LEFT JOIN cash_allocation_event a ON a.request_id=r.id AND a.version=2 AND a.operation='APPROVED' WHERE r.id=NEW.request_id AND ((NEW.operation='REQUESTED' AND NEW.version=1 AND NEW.occurred_ms=r.created_ms AND NEW.actor_id=r.maker_id AND (SELECT COUNT(*) FROM cash_allocation_line x WHERE x.request_id=r.id)=r.line_count AND (SELECT SUM(x.amount_cents) FROM cash_allocation_line x WHERE x.request_id=r.id)=r.amount_cents AND NOT EXISTS(SELECT 1 FROM cash_allocation_line x WHERE x.request_id=r.id AND NOT EXISTS(SELECT 1 FROM cash_record_part p JOIN cash_record_request q ON q.id=p.request_id JOIN cash_record_posting y ON y.part_id=p.id JOIN posting_event e ON e.id=y.posting_id WHERE p.id=x.part_id AND p.org_id=r.org_id AND p.project_id=r.project_id AND q.party_id=r.party_id AND q.direction=r.direction AND q.kind='REGISTER' AND ((r.direction='RECEIPT' AND x.item_kind='AR' AND EXISTS(SELECT 1 FROM receivable_open_item a WHERE a.id=x.item_id AND a.org_id=r.org_id AND a.project_id=r.project_id AND a.customer_id=r.party_id)) OR (r.direction='PAYMENT' AND x.item_kind='AP' AND EXISTS(SELECT 1 FROM open_item a WHERE a.id=x.item_id AND a.org_id=r.org_id AND a.project_id=r.project_id AND a.supplier_id=r.party_id))))) AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code=CASE WHEN r.kind='REVERSE' THEN 'cash.allocation.reverse.request' ELSE 'cash.allocation.request' END WHERE u.org_id=r.org_id AND u.id=r.maker_id AND u.enabled=1 AND ur.role_code='FINANCE' AND EXISTS(SELECT 1 FROM project_member m WHERE m.org_id=r.org_id AND m.project_id=r.project_id AND m.user_id=u.id AND m.role_code='FINANCE'))) OR (NEW.version=2 AND p.operation='REQUESTED' AND NEW.occurred_ms>=p.occurred_ms AND ((NEW.operation='CANCELLED' AND NEW.actor_id=r.maker_id AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code=CASE WHEN r.kind='REVERSE' THEN 'cash.allocation.reverse.request' ELSE 'cash.allocation.request' END WHERE u.org_id=r.org_id AND u.id=r.maker_id AND u.enabled=1 AND ur.role_code='FINANCE' AND EXISTS(SELECT 1 FROM project_member m WHERE m.org_id=r.org_id AND m.project_id=r.project_id AND m.user_id=u.id AND m.role_code='FINANCE'))) OR (NEW.actor_id<>r.maker_id AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code=CASE WHEN r.kind='REVERSE' THEN 'cash.allocation.reverse.review' ELSE 'cash.allocation.review' END WHERE u.org_id=r.org_id AND u.id=NEW.actor_id AND u.enabled=1 AND ur.role_code='OWNER') AND (NEW.operation='REJECTED' OR (NEW.operation='APPROVED' AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code=CASE WHEN r.kind='REVERSE' THEN 'cash.allocation.reverse.request' ELSE 'cash.allocation.request' END WHERE u.org_id=r.org_id AND u.id=r.maker_id AND u.enabled=1 AND ur.role_code='FINANCE' AND EXISTS(SELECT 1 FROM project_member m WHERE m.org_id=r.org_id AND m.project_id=r.project_id AND m.user_id=u.id AND m.role_code='FINANCE'))))))) OR (NEW.version=3 AND p.operation='APPROVED' AND NEW.occurred_ms>=p.occurred_ms AND NEW.actor_id<>r.maker_id AND ((NEW.operation='VOIDED' AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code=CASE WHEN r.kind='REVERSE' THEN 'cash.allocation.reverse.review' ELSE 'cash.allocation.review' END WHERE u.org_id=r.org_id AND u.id=NEW.actor_id AND u.enabled=1 AND ur.role_code='OWNER')) OR (NEW.operation='POSTED' AND NEW.actor_id<>a.actor_id AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code=CASE WHEN r.kind='REVERSE' THEN 'cash.allocation.reverse.post' ELSE 'cash.allocation.post' END WHERE u.org_id=r.org_id AND u.id=NEW.actor_id AND u.enabled=1 AND ur.role_code='FINANCE' AND EXISTS(SELECT 1 FROM project_member m WHERE m.org_id=r.org_id AND m.project_id=r.project_id AND m.user_id=u.id AND m.role_code='FINANCE')) AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code=CASE WHEN r.kind='REVERSE' THEN 'cash.allocation.reverse.request' ELSE 'cash.allocation.request' END WHERE u.org_id=r.org_id AND u.id=r.maker_id AND u.enabled=1 AND ur.role_code='FINANCE' AND EXISTS(SELECT 1 FROM project_member m WHERE m.org_id=r.org_id AND m.project_id=r.project_id AND m.user_id=u.id AND m.role_code='FINANCE')) AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code=CASE WHEN r.kind='REVERSE' THEN 'cash.allocation.reverse.review' ELSE 'cash.allocation.review' END WHERE u.org_id=r.org_id AND u.id=a.actor_id AND u.enabled=1 AND ur.role_code='OWNER') AND EXISTS(SELECT 1 FROM cash_allocation_posting p WHERE p.request_id=r.id AND p.actor_id=NEW.actor_id AND p.event_id=NEW.id AND p.kind=r.kind AND p.amount_cents=r.amount_cents) AND (SELECT COUNT(*) FROM cash_allocation_post_line l WHERE l.request_id=r.id)=r.line_count))))) THEN RAISE EXCEPTION 'C-B3 invariant: c22_allocation_event'; END IF; RETURN NEW; END $$;
CREATE TRIGGER c22_allocation_event BEFORE INSERT ON cash_allocation_event FOR EACH ROW EXECUTE FUNCTION c22_allocation_event_fn();

CREATE FUNCTION c22_allocation_ledger_seal_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF (NEW.event_kind IN ('CASH_ALLOCATED','CASH_ALLOCATION_REVERSED') OR EXISTS(SELECT 1 FROM cash_allocation_posting h WHERE h.posting_id=NEW.id)) AND NOT EXISTS(SELECT 1 FROM cash_allocation_posting h JOIN cash_allocation_request r ON r.id=h.request_id JOIN cash_allocation_event e ON e.request_id=r.id AND e.id=h.event_id AND e.operation='POSTED' JOIN cash_allocation_event a ON a.request_id=r.id AND a.operation='APPROVED' JOIN cash_allocation_command c ON c.request_id=r.id AND c.event_id=e.id JOIN doc_line l ON l.id=h.source_line_id JOIN doc_header d ON d.id=l.header_id JOIN journal_event j ON j.posting_id=h.posting_id JOIN idempotency i ON i.posting_id=h.posting_id WHERE h.posting_id=NEW.id AND NEW.org_id=h.org_id AND NEW.project_id=h.project_id AND NEW.source_line_id=h.source_line_id AND NEW.occurrence=r.id AND NEW.event_kind=CASE r.kind WHEN 'ALLOCATE' THEN 'CASH_ALLOCATED' ELSE 'CASH_ALLOCATION_REVERSED' END AND NEW.actor_id=e.actor_id AND NEW.actor_id=h.actor_id AND NEW.business_day=e.business_day AND NEW.request_hash=c.request_hash AND i.idem_key=c.idem_key AND d.doc_type='CASH_INTERNAL' AND d.maker_id=r.maker_id AND d.approver_id=a.actor_id AND j.line_count=2 AND j.total_cents=h.amount_cents AND EXISTS(SELECT 1 FROM journal_line b WHERE b.posting_id=h.posting_id AND b.line_no=1 AND b.account_code=(CASE WHEN r.direction='RECEIPT' AND r.kind='ALLOCATE' THEN 'CUSTOMER_ADVANCE' WHEN r.direction='RECEIPT' THEN 'ACCOUNTS_RECEIVABLE' WHEN r.kind='ALLOCATE' THEN 'ACCOUNTS_PAYABLE' ELSE 'SUPPLIER_PREPAYMENT' END) AND b.debit_cents=h.amount_cents AND b.credit_cents=0) AND EXISTS(SELECT 1 FROM journal_line b WHERE b.posting_id=h.posting_id AND b.line_no=2 AND b.account_code=(CASE WHEN r.direction='RECEIPT' AND r.kind='ALLOCATE' THEN 'ACCOUNTS_RECEIVABLE' WHEN r.direction='RECEIPT' THEN 'CUSTOMER_ADVANCE' WHEN r.kind='ALLOCATE' THEN 'SUPPLIER_PREPAYMENT' ELSE 'ACCOUNTS_PAYABLE' END) AND b.debit_cents=0 AND b.credit_cents=h.amount_cents) AND h.kind=r.kind AND h.amount_cents=r.amount_cents AND (SELECT COUNT(*) FROM cash_allocation_post_line l WHERE l.request_id=r.id)=r.line_count AND (SELECT SUM(l.amount_cents) FROM cash_allocation_post_line l WHERE l.request_id=r.id)=r.amount_cents AND NOT EXISTS(SELECT 1 FROM cash_allocation_post_line pl WHERE pl.request_id=r.id AND ((r.kind='REVERSE' AND NOT EXISTS(SELECT 1 FROM cash_allocation_reversal rv WHERE rv.reversal_line_id=pl.id AND rv.original_line_id=pl.original_line_id AND rv.amount_cents=pl.amount_cents)) OR (r.kind='ALLOCATE' AND pl.original_line_id IS NOT NULL)))) THEN RAISE EXCEPTION 'C-B3 invariant: c22_allocation_ledger_seal'; END IF; RETURN NEW; END $$;
CREATE TRIGGER c22_allocation_ledger_seal BEFORE INSERT ON posting_event FOR EACH ROW EXECUTE FUNCTION c22_allocation_ledger_seal_fn();

CREATE FUNCTION c22_allocation_late_child_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF EXISTS(SELECT 1 FROM cash_allocation_event e WHERE e.request_id=NEW.request_id) THEN RAISE EXCEPTION 'C-B3 invariant: c22_allocation_late_child'; END IF; RETURN NEW; END $$;
CREATE TRIGGER c22_allocation_late_child BEFORE INSERT ON cash_allocation_line FOR EACH ROW EXECUTE FUNCTION c22_allocation_late_child_fn();

CREATE FUNCTION c22_line_exact_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NOT EXISTS(SELECT 1 FROM cash_allocation_line l JOIN cash_allocation_request r ON r.id=l.request_id JOIN cash_allocation_posting h ON h.request_id=r.id WHERE l.id=NEW.id AND l.request_id=NEW.request_id AND r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND l.part_id=NEW.part_id AND l.item_kind=NEW.item_kind AND l.item_id=NEW.item_id AND l.amount_cents=NEW.amount_cents AND r.party_id=NEW.party_id AND ((r.kind='ALLOCATE' AND l.original_line_id IS NULL AND NEW.original_line_id IS NULL) OR (r.kind='REVERSE' AND l.original_line_id=NEW.original_line_id AND EXISTS(SELECT 1 FROM cash_allocation_post_line p JOIN cash_allocation_posting o ON o.request_id=p.request_id AND o.kind='ALLOCATE' JOIN posting_event e ON e.id=o.posting_id WHERE p.id=NEW.original_line_id AND p.request_id=r.reverse_of AND p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.part_id=NEW.part_id AND p.item_kind=NEW.item_kind AND p.item_id=NEW.item_id AND p.amount_cents>=NEW.amount_cents)))) THEN RAISE EXCEPTION 'C-B3 invariant: c22_line_exact'; END IF; RETURN NEW; END $$;
CREATE TRIGGER c22_line_exact BEFORE INSERT ON cash_allocation_post_line FOR EACH ROW EXECUTE FUNCTION c22_line_exact_fn();

CREATE FUNCTION c22_reverse_exact_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NOT EXISTS(SELECT 1 FROM cash_allocation_post_line l JOIN cash_allocation_posting h ON h.request_id=l.request_id AND h.kind='REVERSE' WHERE l.id=NEW.reversal_line_id AND l.original_line_id=NEW.original_line_id AND l.amount_cents=NEW.amount_cents) THEN RAISE EXCEPTION 'C-B3 invariant: c22_reverse_exact'; END IF; RETURN NEW; END $$;
CREATE TRIGGER c22_reverse_exact BEFORE INSERT ON cash_allocation_reversal FOR EACH ROW EXECUTE FUNCTION c22_reverse_exact_fn();

CREATE FUNCTION c22_guard_change_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.org_id<>OLD.org_id OR NEW.project_id<>OLD.project_id OR NEW.item_kind<>OLD.item_kind OR NEW.item_id<>OLD.item_id OR NEW.generation<>OLD.generation+1 OR NEW.last_event_ms<OLD.last_event_ms THEN RAISE EXCEPTION 'C-B3 invariant: c22_guard_change'; END IF; RETURN NEW; END $$;
CREATE TRIGGER c22_guard_change BEFORE UPDATE ON finance_item_guard FOR EACH ROW EXECUTE FUNCTION c22_guard_change_fn();

CREATE FUNCTION c22_guard_delete_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'C-B3 invariant: c22_guard_delete'; END IF; RETURN NEW; END $$;
CREATE TRIGGER c22_guard_delete BEFORE DELETE ON finance_item_guard FOR EACH ROW EXECUTE FUNCTION c22_guard_delete_fn();

CREATE TRIGGER c22_cash_record_request_truncate BEFORE TRUNCATE ON cash_record_request FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();
CREATE TRIGGER c22_cash_record_part_truncate BEFORE TRUNCATE ON cash_record_part FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();
CREATE TRIGGER c22_cash_record_event_truncate BEFORE TRUNCATE ON cash_record_event FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();
CREATE TRIGGER c22_cash_record_command_truncate BEFORE TRUNCATE ON cash_record_command FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();
CREATE TRIGGER c22_cash_record_posting_truncate BEFORE TRUNCATE ON cash_record_posting FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();
CREATE TRIGGER c22_cash_allocation_request_truncate BEFORE TRUNCATE ON cash_allocation_request FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();
CREATE TRIGGER c22_cash_allocation_line_truncate BEFORE TRUNCATE ON cash_allocation_line FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();
CREATE TRIGGER c22_cash_allocation_event_truncate BEFORE TRUNCATE ON cash_allocation_event FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();
CREATE TRIGGER c22_cash_allocation_command_truncate BEFORE TRUNCATE ON cash_allocation_command FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();
CREATE TRIGGER c22_cash_allocation_posting_truncate BEFORE TRUNCATE ON cash_allocation_posting FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();
CREATE TRIGGER c22_cash_allocation_post_line_truncate BEFORE TRUNCATE ON cash_allocation_post_line FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();
CREATE TRIGGER c22_cash_allocation_reversal_truncate BEFORE TRUNCATE ON cash_allocation_reversal FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();
CREATE TRIGGER c22_finance_item_guard_truncate BEFORE TRUNCATE ON finance_item_guard FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();
CREATE FUNCTION c22_guard_origin_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.generation<>0 OR NOT ((NEW.item_kind='AR' AND EXISTS(SELECT 1 FROM receivable_open_item a JOIN posting_event e ON e.id=a.posting_id WHERE a.id=NEW.item_id AND a.org_id=NEW.org_id AND a.project_id=NEW.project_id)) OR (NEW.item_kind='AP' AND EXISTS(SELECT 1 FROM open_item a JOIN posting_event e ON e.id=a.posting_id WHERE a.id=NEW.item_id AND a.org_id=NEW.org_id AND a.project_id=NEW.project_id)) OR (NEW.item_kind='CASH_PART' AND EXISTS(SELECT 1 FROM cash_record_part a JOIN cash_record_posting h ON h.part_id=a.id JOIN cash_record_request r ON r.id=a.request_id AND r.kind='REGISTER' JOIN posting_event e ON e.id=h.posting_id WHERE a.id=NEW.item_id AND a.org_id=NEW.org_id AND a.project_id=NEW.project_id))) THEN RAISE EXCEPTION 'C-B3 actual origin required'; END IF; RETURN NEW; END $$;
CREATE TRIGGER c22_guard_origin BEFORE INSERT ON finance_item_guard FOR EACH ROW EXECUTE FUNCTION c22_guard_origin_fn();
CREATE FUNCTION c22_ledger_kind_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF EXISTS(SELECT 1 FROM doc_line l JOIN doc_header d ON d.id=l.header_id WHERE l.id=NEW.source_line_id AND d.doc_type='CASH_INTERNAL') AND NEW.event_kind NOT IN ('CASH_REGISTERED','CASH_REGISTRATION_CORRECTED','CASH_ALLOCATED','CASH_ALLOCATION_REVERSED') THEN RAISE EXCEPTION 'C-B3 typed cash event required'; END IF; RETURN NEW; END $$;
CREATE TRIGGER c22_ledger_kind BEFORE INSERT ON posting_event FOR EACH ROW EXECUTE FUNCTION c22_ledger_kind_fn();
COMMIT;
