-- C-B3: internal recorded cash and reconciliations; no real transfer.
PRAGMA recursive_triggers=ON;
BEGIN;

CREATE TABLE cash_record_request (
 id TEXT NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(id,char(0))=0),
 org_id TEXT NOT NULL CHECK(length(org_id)=36 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(org_id,char(0))=0),
 kind TEXT NOT NULL,
 direction TEXT NOT NULL,
 party_id TEXT NOT NULL CHECK(length(party_id)=36 AND substr(party_id,9,1)='-' AND substr(party_id,14,1)='-' AND substr(party_id,19,1)='-' AND substr(party_id,24,1)='-' AND length(replace(party_id,'-',''))=32 AND replace(party_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(party_id,char(0))=0),
 proof_reference TEXT NOT NULL CHECK(length(proof_reference)=20 AND proof_reference GLOB 'CASH-MAN-20[0-9][0-9]-[0-9][0-9][0-9][0-9][0-9][0-9]' AND substr(proof_reference,-6)<>'000000'),
 actual_date TEXT NOT NULL CHECK(length(actual_date)=10 AND date(actual_date,'+0 days') IS NOT NULL AND date(actual_date,'+0 days')=actual_date),
 total_cents BIGINT NOT NULL CHECK(typeof(total_cents)='integer' AND total_cents>0),
 part_count BIGINT NOT NULL CHECK(typeof(part_count)='integer'),
 maker_id TEXT NOT NULL CHECK(length(maker_id)=36 AND substr(maker_id,9,1)='-' AND substr(maker_id,14,1)='-' AND substr(maker_id,19,1)='-' AND substr(maker_id,24,1)='-' AND length(replace(maker_id,'-',''))=32 AND replace(maker_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(maker_id,char(0))=0),
 created_ms BIGINT NOT NULL CHECK(typeof(created_ms)='integer' AND created_ms BETWEEN 946656000000 AND 253402185599999),
 corrects_record_id TEXT CHECK(corrects_record_id IS NULL OR (length(corrects_record_id)=36 AND substr(corrects_record_id,9,1)='-' AND substr(corrects_record_id,14,1)='-' AND substr(corrects_record_id,19,1)='-' AND substr(corrects_record_id,24,1)='-' AND length(replace(corrects_record_id,'-',''))=32 AND replace(corrects_record_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(corrects_record_id,char(0))=0)),
 request_version BIGINT NOT NULL DEFAULT 1 CHECK(typeof(request_version)='integer'),
 PRIMARY KEY(id),
 UNIQUE(org_id,id),
 UNIQUE(org_id,proof_reference),
 CHECK(kind IN ('REGISTER','CORRECT')),
 CHECK(direction IN ('RECEIPT','PAYMENT')),
 CHECK((kind='REGISTER' AND corrects_record_id IS NULL) OR (kind='CORRECT' AND corrects_record_id IS NOT NULL)),
 CHECK(part_count BETWEEN 1 AND 200),
 CHECK(request_version=1),
 FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id),
 FOREIGN KEY(org_id,corrects_record_id) REFERENCES cash_record_request(org_id,id),
 FOREIGN KEY(id,request_version) REFERENCES cash_record_event(request_id,version) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE cash_record_part (
 id TEXT NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(id,char(0))=0),
 request_id TEXT NOT NULL CHECK(length(request_id)=36 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(request_id,char(0))=0),
 org_id TEXT NOT NULL CHECK(length(org_id)=36 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(org_id,char(0))=0),
 project_id TEXT NOT NULL CHECK(length(project_id)=36 AND substr(project_id,9,1)='-' AND substr(project_id,14,1)='-' AND substr(project_id,19,1)='-' AND substr(project_id,24,1)='-' AND length(replace(project_id,'-',''))=32 AND replace(project_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(project_id,char(0))=0),
 amount_cents BIGINT NOT NULL CHECK(typeof(amount_cents)='integer' AND amount_cents>0),
 corrects_part_id TEXT CHECK(corrects_part_id IS NULL OR (length(corrects_part_id)=36 AND substr(corrects_part_id,9,1)='-' AND substr(corrects_part_id,14,1)='-' AND substr(corrects_part_id,19,1)='-' AND substr(corrects_part_id,24,1)='-' AND length(replace(corrects_part_id,'-',''))=32 AND replace(corrects_part_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(corrects_part_id,char(0))=0)),
 PRIMARY KEY(id),
 UNIQUE(request_id,project_id),
 UNIQUE(org_id,project_id,id),
 FOREIGN KEY(org_id,request_id) REFERENCES cash_record_request(org_id,id),
 FOREIGN KEY(org_id,project_id) REFERENCES project_profile(org_id,project_id),
 FOREIGN KEY(org_id,project_id,corrects_part_id) REFERENCES cash_record_part(org_id,project_id,id)
);

CREATE TABLE cash_allocation_request (
 id TEXT NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(id,char(0))=0),
 org_id TEXT NOT NULL CHECK(length(org_id)=36 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(org_id,char(0))=0),
 project_id TEXT NOT NULL CHECK(length(project_id)=36 AND substr(project_id,9,1)='-' AND substr(project_id,14,1)='-' AND substr(project_id,19,1)='-' AND substr(project_id,24,1)='-' AND length(replace(project_id,'-',''))=32 AND replace(project_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(project_id,char(0))=0),
 kind TEXT NOT NULL,
 direction TEXT NOT NULL,
 party_id TEXT NOT NULL CHECK(length(party_id)=36 AND substr(party_id,9,1)='-' AND substr(party_id,14,1)='-' AND substr(party_id,19,1)='-' AND substr(party_id,24,1)='-' AND length(replace(party_id,'-',''))=32 AND replace(party_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(party_id,char(0))=0),
 proof_reference TEXT NOT NULL CHECK(length(proof_reference)=20 AND proof_reference GLOB 'CASH-MAN-20[0-9][0-9]-[0-9][0-9][0-9][0-9][0-9][0-9]' AND substr(proof_reference,-6)<>'000000'),
 actual_date TEXT NOT NULL CHECK(length(actual_date)=10 AND date(actual_date,'+0 days') IS NOT NULL AND date(actual_date,'+0 days')=actual_date),
 amount_cents BIGINT NOT NULL CHECK(typeof(amount_cents)='integer' AND amount_cents>0),
 line_count BIGINT NOT NULL CHECK(typeof(line_count)='integer'),
 reverse_of TEXT CHECK(reverse_of IS NULL OR (length(reverse_of)=36 AND substr(reverse_of,9,1)='-' AND substr(reverse_of,14,1)='-' AND substr(reverse_of,19,1)='-' AND substr(reverse_of,24,1)='-' AND length(replace(reverse_of,'-',''))=32 AND replace(reverse_of,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(reverse_of,char(0))=0)),
 maker_id TEXT NOT NULL CHECK(length(maker_id)=36 AND substr(maker_id,9,1)='-' AND substr(maker_id,14,1)='-' AND substr(maker_id,19,1)='-' AND substr(maker_id,24,1)='-' AND length(replace(maker_id,'-',''))=32 AND replace(maker_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(maker_id,char(0))=0),
 created_ms BIGINT NOT NULL CHECK(typeof(created_ms)='integer' AND created_ms BETWEEN 946656000000 AND 253402185599999),
 request_version BIGINT NOT NULL DEFAULT 1 CHECK(typeof(request_version)='integer'),
 PRIMARY KEY(id),
 UNIQUE(org_id,project_id,id),
 UNIQUE(org_id,project_id,proof_reference),
 CHECK(kind IN ('ALLOCATE','REVERSE')),
 CHECK(direction IN ('RECEIPT','PAYMENT')),
 CHECK((kind='ALLOCATE' AND reverse_of IS NULL) OR (kind='REVERSE' AND reverse_of IS NOT NULL)),
 CHECK(line_count BETWEEN 1 AND 200),
 CHECK(request_version=1),
 FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id),
 FOREIGN KEY(org_id,project_id) REFERENCES project_profile(org_id,project_id),
 FOREIGN KEY(org_id,project_id,reverse_of) REFERENCES cash_allocation_request(org_id,project_id,id),
 FOREIGN KEY(id,request_version) REFERENCES cash_allocation_event(request_id,version) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE cash_allocation_line (
 id TEXT NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(id,char(0))=0),
 request_id TEXT NOT NULL CHECK(length(request_id)=36 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(request_id,char(0))=0),
 position BIGINT NOT NULL CHECK(typeof(position)='integer'),
 part_id TEXT NOT NULL CHECK(length(part_id)=36 AND substr(part_id,9,1)='-' AND substr(part_id,14,1)='-' AND substr(part_id,19,1)='-' AND substr(part_id,24,1)='-' AND length(replace(part_id,'-',''))=32 AND replace(part_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(part_id,char(0))=0),
 item_kind TEXT NOT NULL,
 item_id TEXT NOT NULL CHECK(length(item_id)=36 AND substr(item_id,9,1)='-' AND substr(item_id,14,1)='-' AND substr(item_id,19,1)='-' AND substr(item_id,24,1)='-' AND length(replace(item_id,'-',''))=32 AND replace(item_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(item_id,char(0))=0),
 amount_cents BIGINT NOT NULL CHECK(typeof(amount_cents)='integer' AND amount_cents>0),
 original_line_id TEXT CHECK(original_line_id IS NULL OR (length(original_line_id)=36 AND substr(original_line_id,9,1)='-' AND substr(original_line_id,14,1)='-' AND substr(original_line_id,19,1)='-' AND substr(original_line_id,24,1)='-' AND length(replace(original_line_id,'-',''))=32 AND replace(original_line_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(original_line_id,char(0))=0)),
 PRIMARY KEY(id),
 UNIQUE(request_id,position),
 UNIQUE(request_id,part_id,item_kind,item_id,original_line_id),
 CHECK(position BETWEEN 1 AND 200),
 CHECK(item_kind IN ('AR','AP')),
 FOREIGN KEY(request_id) REFERENCES cash_allocation_request(id),
 FOREIGN KEY(part_id) REFERENCES cash_record_part(id),
 FOREIGN KEY(original_line_id) REFERENCES cash_allocation_post_line(id)
);

CREATE TABLE cash_record_event (
 request_id TEXT NOT NULL CHECK(length(request_id)=36 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(request_id,char(0))=0),
 id TEXT NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(id,char(0))=0),
 version BIGINT NOT NULL CHECK(typeof(version)='integer'),
 actor_id TEXT NOT NULL CHECK(length(actor_id)=36 AND substr(actor_id,9,1)='-' AND substr(actor_id,14,1)='-' AND substr(actor_id,19,1)='-' AND substr(actor_id,24,1)='-' AND length(replace(actor_id,'-',''))=32 AND replace(actor_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(actor_id,char(0))=0),
 operation TEXT NOT NULL,
 reason TEXT,
 occurred_ms BIGINT NOT NULL CHECK(typeof(occurred_ms)='integer' AND occurred_ms BETWEEN 946656000000 AND 253402185599999),
 business_day TEXT NOT NULL CHECK(length(business_day)=10 AND date(business_day,'+0 days') IS NOT NULL AND date(business_day,'+0 days')=business_day),
 PRIMARY KEY(id),
 UNIQUE(request_id,version),
 UNIQUE(request_id,id,actor_id,operation),
 FOREIGN KEY(request_id) REFERENCES cash_record_request(id),
 FOREIGN KEY(request_id,id,actor_id,operation) REFERENCES cash_record_command(request_id,event_id,actor_id,operation) DEFERRABLE INITIALLY DEFERRED,
 CHECK((version=1 AND operation='REQUESTED' AND reason IS NULL) OR (version=2 AND operation='APPROVED' AND reason IS NULL) OR (version=2 AND operation IN ('REJECTED','CANCELLED') AND reason IS NOT NULL AND reason IN ('PROOF_NOT_CONFIRMED','WRONG_REFERENCE','WRONG_AMOUNT','STALE_SOURCE','OTHER_REVIEW')) OR (version=3 AND operation='POSTED' AND reason IS NULL) OR (version=3 AND operation='VOIDED' AND reason IS NOT NULL AND reason IN ('PROOF_NOT_CONFIRMED','WRONG_REFERENCE','WRONG_AMOUNT','STALE_SOURCE','OTHER_REVIEW')))
);

CREATE TABLE cash_record_command (
 org_id TEXT NOT NULL CHECK(length(org_id)=36 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(org_id,char(0))=0),
 actor_id TEXT NOT NULL CHECK(length(actor_id)=36 AND substr(actor_id,9,1)='-' AND substr(actor_id,14,1)='-' AND substr(actor_id,19,1)='-' AND substr(actor_id,24,1)='-' AND length(replace(actor_id,'-',''))=32 AND replace(actor_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(actor_id,char(0))=0),
 operation TEXT NOT NULL,
 idem_key TEXT NOT NULL CHECK(length(idem_key) BETWEEN 1 AND 128 AND substr(idem_key,1,1) GLOB '[A-Za-z0-9]' AND idem_key NOT GLOB '*[^A-Za-z0-9_.:-]*'),
 request_hash TEXT NOT NULL CHECK(length(request_hash)=64 AND request_hash NOT GLOB '*[^0-9a-f]*'),
 request_id TEXT NOT NULL CHECK(length(request_id)=36 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(request_id,char(0))=0),
 event_id TEXT NOT NULL CHECK(length(event_id)=36 AND substr(event_id,9,1)='-' AND substr(event_id,14,1)='-' AND substr(event_id,19,1)='-' AND substr(event_id,24,1)='-' AND length(replace(event_id,'-',''))=32 AND replace(event_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(event_id,char(0))=0),
 PRIMARY KEY(org_id,actor_id,operation,idem_key),
 UNIQUE(request_id,event_id,actor_id,operation),
 UNIQUE(event_id),
 FOREIGN KEY(org_id,request_id) REFERENCES cash_record_request(org_id,id),
 FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id),
 FOREIGN KEY(request_id,event_id,actor_id,operation) REFERENCES cash_record_event(request_id,id,actor_id,operation) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE cash_allocation_event (
 request_id TEXT NOT NULL CHECK(length(request_id)=36 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(request_id,char(0))=0),
 id TEXT NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(id,char(0))=0),
 version BIGINT NOT NULL CHECK(typeof(version)='integer'),
 actor_id TEXT NOT NULL CHECK(length(actor_id)=36 AND substr(actor_id,9,1)='-' AND substr(actor_id,14,1)='-' AND substr(actor_id,19,1)='-' AND substr(actor_id,24,1)='-' AND length(replace(actor_id,'-',''))=32 AND replace(actor_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(actor_id,char(0))=0),
 operation TEXT NOT NULL,
 reason TEXT,
 occurred_ms BIGINT NOT NULL CHECK(typeof(occurred_ms)='integer' AND occurred_ms BETWEEN 946656000000 AND 253402185599999),
 business_day TEXT NOT NULL CHECK(length(business_day)=10 AND date(business_day,'+0 days') IS NOT NULL AND date(business_day,'+0 days')=business_day),
 PRIMARY KEY(id),
 UNIQUE(request_id,version),
 UNIQUE(request_id,id,actor_id,operation),
 FOREIGN KEY(request_id) REFERENCES cash_allocation_request(id),
 FOREIGN KEY(request_id,id,actor_id,operation) REFERENCES cash_allocation_command(request_id,event_id,actor_id,operation) DEFERRABLE INITIALLY DEFERRED,
 CHECK((version=1 AND operation='REQUESTED' AND reason IS NULL) OR (version=2 AND operation='APPROVED' AND reason IS NULL) OR (version=2 AND operation IN ('REJECTED','CANCELLED') AND reason IS NOT NULL AND reason IN ('PROOF_NOT_CONFIRMED','WRONG_REFERENCE','WRONG_AMOUNT','STALE_SOURCE','OTHER_REVIEW')) OR (version=3 AND operation='POSTED' AND reason IS NULL) OR (version=3 AND operation='VOIDED' AND reason IS NOT NULL AND reason IN ('PROOF_NOT_CONFIRMED','WRONG_REFERENCE','WRONG_AMOUNT','STALE_SOURCE','OTHER_REVIEW')))
);

CREATE TABLE cash_allocation_command (
 org_id TEXT NOT NULL CHECK(length(org_id)=36 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(org_id,char(0))=0),
 project_id TEXT NOT NULL CHECK(length(project_id)=36 AND substr(project_id,9,1)='-' AND substr(project_id,14,1)='-' AND substr(project_id,19,1)='-' AND substr(project_id,24,1)='-' AND length(replace(project_id,'-',''))=32 AND replace(project_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(project_id,char(0))=0),
 actor_id TEXT NOT NULL CHECK(length(actor_id)=36 AND substr(actor_id,9,1)='-' AND substr(actor_id,14,1)='-' AND substr(actor_id,19,1)='-' AND substr(actor_id,24,1)='-' AND length(replace(actor_id,'-',''))=32 AND replace(actor_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(actor_id,char(0))=0),
 operation TEXT NOT NULL,
 idem_key TEXT NOT NULL CHECK(length(idem_key) BETWEEN 1 AND 128 AND substr(idem_key,1,1) GLOB '[A-Za-z0-9]' AND idem_key NOT GLOB '*[^A-Za-z0-9_.:-]*'),
 request_hash TEXT NOT NULL CHECK(length(request_hash)=64 AND request_hash NOT GLOB '*[^0-9a-f]*'),
 request_id TEXT NOT NULL CHECK(length(request_id)=36 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(request_id,char(0))=0),
 event_id TEXT NOT NULL CHECK(length(event_id)=36 AND substr(event_id,9,1)='-' AND substr(event_id,14,1)='-' AND substr(event_id,19,1)='-' AND substr(event_id,24,1)='-' AND length(replace(event_id,'-',''))=32 AND replace(event_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(event_id,char(0))=0),
 PRIMARY KEY(org_id,project_id,actor_id,operation,idem_key),
 UNIQUE(request_id,event_id,actor_id,operation),
 UNIQUE(event_id),
 FOREIGN KEY(org_id,project_id,request_id) REFERENCES cash_allocation_request(org_id,project_id,id),
 FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id),
 FOREIGN KEY(request_id,event_id,actor_id,operation) REFERENCES cash_allocation_event(request_id,id,actor_id,operation) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE cash_record_posting (
 part_id TEXT NOT NULL CHECK(length(part_id)=36 AND substr(part_id,9,1)='-' AND substr(part_id,14,1)='-' AND substr(part_id,19,1)='-' AND substr(part_id,24,1)='-' AND length(replace(part_id,'-',''))=32 AND replace(part_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(part_id,char(0))=0),
 request_id TEXT NOT NULL CHECK(length(request_id)=36 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(request_id,char(0))=0),
 org_id TEXT NOT NULL CHECK(length(org_id)=36 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(org_id,char(0))=0),
 project_id TEXT NOT NULL CHECK(length(project_id)=36 AND substr(project_id,9,1)='-' AND substr(project_id,14,1)='-' AND substr(project_id,19,1)='-' AND substr(project_id,24,1)='-' AND length(replace(project_id,'-',''))=32 AND replace(project_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(project_id,char(0))=0),
 posting_id TEXT NOT NULL CHECK(length(posting_id)=36 AND substr(posting_id,9,1)='-' AND substr(posting_id,14,1)='-' AND substr(posting_id,19,1)='-' AND substr(posting_id,24,1)='-' AND length(replace(posting_id,'-',''))=32 AND replace(posting_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(posting_id,char(0))=0),
 source_line_id TEXT NOT NULL CHECK(length(source_line_id)=36 AND substr(source_line_id,9,1)='-' AND substr(source_line_id,14,1)='-' AND substr(source_line_id,19,1)='-' AND substr(source_line_id,24,1)='-' AND length(replace(source_line_id,'-',''))=32 AND replace(source_line_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(source_line_id,char(0))=0),
 actor_id TEXT NOT NULL CHECK(length(actor_id)=36 AND substr(actor_id,9,1)='-' AND substr(actor_id,14,1)='-' AND substr(actor_id,19,1)='-' AND substr(actor_id,24,1)='-' AND length(replace(actor_id,'-',''))=32 AND replace(actor_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(actor_id,char(0))=0),
 event_id TEXT NOT NULL CHECK(length(event_id)=36 AND substr(event_id,9,1)='-' AND substr(event_id,14,1)='-' AND substr(event_id,19,1)='-' AND substr(event_id,24,1)='-' AND length(replace(event_id,'-',''))=32 AND replace(event_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(event_id,char(0))=0),
 amount_cents BIGINT NOT NULL CHECK(typeof(amount_cents)='integer' AND amount_cents>0),
 corrects_part_id TEXT CHECK(corrects_part_id IS NULL OR (length(corrects_part_id)=36 AND substr(corrects_part_id,9,1)='-' AND substr(corrects_part_id,14,1)='-' AND substr(corrects_part_id,19,1)='-' AND substr(corrects_part_id,24,1)='-' AND length(replace(corrects_part_id,'-',''))=32 AND replace(corrects_part_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(corrects_part_id,char(0))=0)),
 PRIMARY KEY(part_id),
 UNIQUE(posting_id),
 UNIQUE(source_line_id),
 UNIQUE(corrects_part_id),
 FOREIGN KEY(org_id,request_id) REFERENCES cash_record_request(org_id,id),
 FOREIGN KEY(org_id,project_id,part_id) REFERENCES cash_record_part(org_id,project_id,id),
 FOREIGN KEY(org_id,project_id,posting_id) REFERENCES posting_event(org_id,project_id,id) DEFERRABLE INITIALLY DEFERRED,
 FOREIGN KEY(org_id,project_id,source_line_id) REFERENCES doc_line(org_id,project_id,id) DEFERRABLE INITIALLY DEFERRED,
 FOREIGN KEY(event_id) REFERENCES cash_record_event(id) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE cash_allocation_posting (
 request_id TEXT NOT NULL CHECK(length(request_id)=36 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(request_id,char(0))=0),
 org_id TEXT NOT NULL CHECK(length(org_id)=36 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(org_id,char(0))=0),
 project_id TEXT NOT NULL CHECK(length(project_id)=36 AND substr(project_id,9,1)='-' AND substr(project_id,14,1)='-' AND substr(project_id,19,1)='-' AND substr(project_id,24,1)='-' AND length(replace(project_id,'-',''))=32 AND replace(project_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(project_id,char(0))=0),
 kind TEXT NOT NULL,
 posting_id TEXT NOT NULL CHECK(length(posting_id)=36 AND substr(posting_id,9,1)='-' AND substr(posting_id,14,1)='-' AND substr(posting_id,19,1)='-' AND substr(posting_id,24,1)='-' AND length(replace(posting_id,'-',''))=32 AND replace(posting_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(posting_id,char(0))=0),
 source_line_id TEXT NOT NULL CHECK(length(source_line_id)=36 AND substr(source_line_id,9,1)='-' AND substr(source_line_id,14,1)='-' AND substr(source_line_id,19,1)='-' AND substr(source_line_id,24,1)='-' AND length(replace(source_line_id,'-',''))=32 AND replace(source_line_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(source_line_id,char(0))=0),
 actor_id TEXT NOT NULL CHECK(length(actor_id)=36 AND substr(actor_id,9,1)='-' AND substr(actor_id,14,1)='-' AND substr(actor_id,19,1)='-' AND substr(actor_id,24,1)='-' AND length(replace(actor_id,'-',''))=32 AND replace(actor_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(actor_id,char(0))=0),
 event_id TEXT NOT NULL CHECK(length(event_id)=36 AND substr(event_id,9,1)='-' AND substr(event_id,14,1)='-' AND substr(event_id,19,1)='-' AND substr(event_id,24,1)='-' AND length(replace(event_id,'-',''))=32 AND replace(event_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(event_id,char(0))=0),
 amount_cents BIGINT NOT NULL CHECK(typeof(amount_cents)='integer' AND amount_cents>0),
 PRIMARY KEY(request_id),
 UNIQUE(posting_id),
 UNIQUE(source_line_id),
 UNIQUE(org_id,project_id,request_id),
 CHECK(kind IN ('ALLOCATE','REVERSE')),
 FOREIGN KEY(org_id,project_id,request_id) REFERENCES cash_allocation_request(org_id,project_id,id),
 FOREIGN KEY(org_id,project_id,posting_id) REFERENCES posting_event(org_id,project_id,id) DEFERRABLE INITIALLY DEFERRED,
 FOREIGN KEY(org_id,project_id,source_line_id) REFERENCES doc_line(org_id,project_id,id) DEFERRABLE INITIALLY DEFERRED,
 FOREIGN KEY(event_id) REFERENCES cash_allocation_event(id) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE cash_allocation_post_line (
 id TEXT NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(id,char(0))=0),
 request_id TEXT NOT NULL CHECK(length(request_id)=36 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(request_id,char(0))=0),
 org_id TEXT NOT NULL CHECK(length(org_id)=36 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(org_id,char(0))=0),
 project_id TEXT NOT NULL CHECK(length(project_id)=36 AND substr(project_id,9,1)='-' AND substr(project_id,14,1)='-' AND substr(project_id,19,1)='-' AND substr(project_id,24,1)='-' AND length(replace(project_id,'-',''))=32 AND replace(project_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(project_id,char(0))=0),
 part_id TEXT NOT NULL CHECK(length(part_id)=36 AND substr(part_id,9,1)='-' AND substr(part_id,14,1)='-' AND substr(part_id,19,1)='-' AND substr(part_id,24,1)='-' AND length(replace(part_id,'-',''))=32 AND replace(part_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(part_id,char(0))=0),
 item_kind TEXT NOT NULL,
 item_id TEXT NOT NULL CHECK(length(item_id)=36 AND substr(item_id,9,1)='-' AND substr(item_id,14,1)='-' AND substr(item_id,19,1)='-' AND substr(item_id,24,1)='-' AND length(replace(item_id,'-',''))=32 AND replace(item_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(item_id,char(0))=0),
 party_id TEXT NOT NULL CHECK(length(party_id)=36 AND substr(party_id,9,1)='-' AND substr(party_id,14,1)='-' AND substr(party_id,19,1)='-' AND substr(party_id,24,1)='-' AND length(replace(party_id,'-',''))=32 AND replace(party_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(party_id,char(0))=0),
 amount_cents BIGINT NOT NULL CHECK(typeof(amount_cents)='integer' AND amount_cents>0),
 original_line_id TEXT CHECK(original_line_id IS NULL OR (length(original_line_id)=36 AND substr(original_line_id,9,1)='-' AND substr(original_line_id,14,1)='-' AND substr(original_line_id,19,1)='-' AND substr(original_line_id,24,1)='-' AND length(replace(original_line_id,'-',''))=32 AND replace(original_line_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(original_line_id,char(0))=0)),
 PRIMARY KEY(id),
 CHECK(item_kind IN ('AR','AP')),
 FOREIGN KEY(id) REFERENCES cash_allocation_line(id),
 FOREIGN KEY(org_id,project_id,request_id) REFERENCES cash_allocation_posting(org_id,project_id,request_id),
 FOREIGN KEY(org_id,project_id,part_id) REFERENCES cash_record_part(org_id,project_id,id),
 FOREIGN KEY(original_line_id) REFERENCES cash_allocation_post_line(id)
);

CREATE TABLE cash_allocation_reversal (
 reversal_line_id TEXT NOT NULL CHECK(length(reversal_line_id)=36 AND substr(reversal_line_id,9,1)='-' AND substr(reversal_line_id,14,1)='-' AND substr(reversal_line_id,19,1)='-' AND substr(reversal_line_id,24,1)='-' AND length(replace(reversal_line_id,'-',''))=32 AND replace(reversal_line_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(reversal_line_id,char(0))=0),
 original_line_id TEXT NOT NULL CHECK(length(original_line_id)=36 AND substr(original_line_id,9,1)='-' AND substr(original_line_id,14,1)='-' AND substr(original_line_id,19,1)='-' AND substr(original_line_id,24,1)='-' AND length(replace(original_line_id,'-',''))=32 AND replace(original_line_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(original_line_id,char(0))=0),
 amount_cents BIGINT NOT NULL CHECK(typeof(amount_cents)='integer' AND amount_cents>0),
 PRIMARY KEY(reversal_line_id),
 CHECK(reversal_line_id<>original_line_id),
 FOREIGN KEY(reversal_line_id) REFERENCES cash_allocation_post_line(id),
 FOREIGN KEY(original_line_id) REFERENCES cash_allocation_post_line(id)
);

CREATE TABLE finance_item_guard (
 org_id TEXT NOT NULL CHECK(length(org_id)=36 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(org_id,char(0))=0),
 project_id TEXT NOT NULL CHECK(length(project_id)=36 AND substr(project_id,9,1)='-' AND substr(project_id,14,1)='-' AND substr(project_id,19,1)='-' AND substr(project_id,24,1)='-' AND length(replace(project_id,'-',''))=32 AND replace(project_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(project_id,char(0))=0),
 item_kind TEXT NOT NULL,
 item_id TEXT NOT NULL CHECK(length(item_id)=36 AND substr(item_id,9,1)='-' AND substr(item_id,14,1)='-' AND substr(item_id,19,1)='-' AND substr(item_id,24,1)='-' AND length(replace(item_id,'-',''))=32 AND replace(item_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(item_id,char(0))=0),
 generation BIGINT NOT NULL CHECK(typeof(generation)='integer'),
 last_event_ms BIGINT NOT NULL CHECK(typeof(last_event_ms)='integer' AND last_event_ms BETWEEN 946656000000 AND 253402185599999),
 PRIMARY KEY(org_id,project_id,item_kind,item_id),
 CHECK(item_kind IN ('AR','AP','CASH_PART')),
 CHECK(generation>=0),
 CHECK(last_event_ms>=946656000000),
 FOREIGN KEY(org_id,project_id) REFERENCES project_profile(org_id,project_id)
);

DROP TRIGGER guard_permission_insert;
DROP TRIGGER guard_role_permission_insert;

INSERT INTO permission(code) VALUES ('cash.registration.request'),('cash.registration.review'),('cash.registration.post'),('cash.allocation.request'),('cash.allocation.review'),('cash.allocation.post'),('cash.allocation.reverse.request'),('cash.allocation.reverse.review'),('cash.allocation.reverse.post'),('cash.registration.read'),('cash.allocation.read');

INSERT INTO role_permission(role_code,permission_code) VALUES ('FINANCE','cash.registration.request'),('OWNER','cash.registration.review'),('FINANCE','cash.registration.post'),('FINANCE','cash.allocation.request'),('OWNER','cash.allocation.review'),('FINANCE','cash.allocation.post'),('FINANCE','cash.allocation.reverse.request'),('OWNER','cash.allocation.reverse.review'),('FINANCE','cash.allocation.reverse.post'),('OWNER','cash.registration.read'),('FINANCE','cash.registration.read'),('OWNER','cash.allocation.read'),('FINANCE','cash.allocation.read');

CREATE TRIGGER guard_permission_insert BEFORE INSERT ON permission BEGIN SELECT RAISE(ABORT,'RBAC catalog is migration-owned'); END;
CREATE TRIGGER guard_role_permission_insert BEFORE INSERT ON role_permission BEGIN SELECT RAISE(ABORT,'RBAC catalog is migration-owned'); END;

UPDATE app_user SET auth_version=auth_version+1 WHERE EXISTS(SELECT 1 FROM user_role ur WHERE ur.org_id=app_user.org_id AND ur.user_id=app_user.id AND ur.role_code IN ('OWNER','FINANCE'));

CREATE TRIGGER c22_cash_record_request_immutable BEFORE UPDATE ON cash_record_request WHEN TRUE BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_record_request_immutable'); END;

CREATE TRIGGER c22_cash_record_request_delete BEFORE DELETE ON cash_record_request WHEN TRUE BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_record_request_delete'); END;

CREATE TRIGGER c22_cash_record_request_replace BEFORE INSERT ON cash_record_request WHEN EXISTS(SELECT 1 FROM cash_record_request x WHERE x.id=NEW.id) BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_record_request_replace'); END;

CREATE TRIGGER c22_cash_record_part_immutable BEFORE UPDATE ON cash_record_part WHEN TRUE BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_record_part_immutable'); END;

CREATE TRIGGER c22_cash_record_part_delete BEFORE DELETE ON cash_record_part WHEN TRUE BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_record_part_delete'); END;

CREATE TRIGGER c22_cash_record_part_replace BEFORE INSERT ON cash_record_part WHEN EXISTS(SELECT 1 FROM cash_record_part x WHERE x.id=NEW.id) BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_record_part_replace'); END;

CREATE TRIGGER c22_cash_allocation_request_immutable BEFORE UPDATE ON cash_allocation_request WHEN TRUE BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_allocation_request_immutable'); END;

CREATE TRIGGER c22_cash_allocation_request_delete BEFORE DELETE ON cash_allocation_request WHEN TRUE BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_allocation_request_delete'); END;

CREATE TRIGGER c22_cash_allocation_request_replace BEFORE INSERT ON cash_allocation_request WHEN EXISTS(SELECT 1 FROM cash_allocation_request x WHERE x.id=NEW.id) BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_allocation_request_replace'); END;

CREATE TRIGGER c22_cash_allocation_line_immutable BEFORE UPDATE ON cash_allocation_line WHEN TRUE BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_allocation_line_immutable'); END;

CREATE TRIGGER c22_cash_allocation_line_delete BEFORE DELETE ON cash_allocation_line WHEN TRUE BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_allocation_line_delete'); END;

CREATE TRIGGER c22_cash_allocation_line_replace BEFORE INSERT ON cash_allocation_line WHEN EXISTS(SELECT 1 FROM cash_allocation_line x WHERE x.id=NEW.id) BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_allocation_line_replace'); END;

CREATE TRIGGER c22_cash_record_event_immutable BEFORE UPDATE ON cash_record_event WHEN TRUE BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_record_event_immutable'); END;

CREATE TRIGGER c22_cash_record_event_delete BEFORE DELETE ON cash_record_event WHEN TRUE BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_record_event_delete'); END;

CREATE TRIGGER c22_cash_record_event_replace BEFORE INSERT ON cash_record_event WHEN EXISTS(SELECT 1 FROM cash_record_event x WHERE x.id=NEW.id) BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_record_event_replace'); END;

CREATE TRIGGER c22_cash_record_command_immutable BEFORE UPDATE ON cash_record_command WHEN TRUE BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_record_command_immutable'); END;

CREATE TRIGGER c22_cash_record_command_delete BEFORE DELETE ON cash_record_command WHEN TRUE BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_record_command_delete'); END;

CREATE TRIGGER c22_cash_record_command_replace BEFORE INSERT ON cash_record_command WHEN EXISTS(SELECT 1 FROM cash_record_command x WHERE x.org_id=NEW.org_id AND x.actor_id=NEW.actor_id AND x.operation=NEW.operation AND x.idem_key=NEW.idem_key) BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_record_command_replace'); END;

CREATE TRIGGER c22_cash_allocation_event_immutable BEFORE UPDATE ON cash_allocation_event WHEN TRUE BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_allocation_event_immutable'); END;

CREATE TRIGGER c22_cash_allocation_event_delete BEFORE DELETE ON cash_allocation_event WHEN TRUE BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_allocation_event_delete'); END;

CREATE TRIGGER c22_cash_allocation_event_replace BEFORE INSERT ON cash_allocation_event WHEN EXISTS(SELECT 1 FROM cash_allocation_event x WHERE x.id=NEW.id) BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_allocation_event_replace'); END;

CREATE TRIGGER c22_cash_allocation_command_immutable BEFORE UPDATE ON cash_allocation_command WHEN TRUE BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_allocation_command_immutable'); END;

CREATE TRIGGER c22_cash_allocation_command_delete BEFORE DELETE ON cash_allocation_command WHEN TRUE BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_allocation_command_delete'); END;

CREATE TRIGGER c22_cash_allocation_command_replace BEFORE INSERT ON cash_allocation_command WHEN EXISTS(SELECT 1 FROM cash_allocation_command x WHERE x.org_id=NEW.org_id AND x.project_id=NEW.project_id AND x.actor_id=NEW.actor_id AND x.operation=NEW.operation AND x.idem_key=NEW.idem_key) BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_allocation_command_replace'); END;

CREATE TRIGGER c22_cash_record_posting_immutable BEFORE UPDATE ON cash_record_posting WHEN TRUE BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_record_posting_immutable'); END;

CREATE TRIGGER c22_cash_record_posting_delete BEFORE DELETE ON cash_record_posting WHEN TRUE BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_record_posting_delete'); END;

CREATE TRIGGER c22_cash_record_posting_replace BEFORE INSERT ON cash_record_posting WHEN EXISTS(SELECT 1 FROM cash_record_posting x WHERE x.part_id=NEW.part_id) BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_record_posting_replace'); END;

CREATE TRIGGER c22_cash_allocation_posting_immutable BEFORE UPDATE ON cash_allocation_posting WHEN TRUE BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_allocation_posting_immutable'); END;

CREATE TRIGGER c22_cash_allocation_posting_delete BEFORE DELETE ON cash_allocation_posting WHEN TRUE BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_allocation_posting_delete'); END;

CREATE TRIGGER c22_cash_allocation_posting_replace BEFORE INSERT ON cash_allocation_posting WHEN EXISTS(SELECT 1 FROM cash_allocation_posting x WHERE x.request_id=NEW.request_id) BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_allocation_posting_replace'); END;

CREATE TRIGGER c22_cash_allocation_post_line_immutable BEFORE UPDATE ON cash_allocation_post_line WHEN TRUE BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_allocation_post_line_immutable'); END;

CREATE TRIGGER c22_cash_allocation_post_line_delete BEFORE DELETE ON cash_allocation_post_line WHEN TRUE BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_allocation_post_line_delete'); END;

CREATE TRIGGER c22_cash_allocation_post_line_replace BEFORE INSERT ON cash_allocation_post_line WHEN EXISTS(SELECT 1 FROM cash_allocation_post_line x WHERE x.id=NEW.id) BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_allocation_post_line_replace'); END;

CREATE TRIGGER c22_cash_allocation_reversal_immutable BEFORE UPDATE ON cash_allocation_reversal WHEN TRUE BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_allocation_reversal_immutable'); END;

CREATE TRIGGER c22_cash_allocation_reversal_delete BEFORE DELETE ON cash_allocation_reversal WHEN TRUE BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_allocation_reversal_delete'); END;

CREATE TRIGGER c22_cash_allocation_reversal_replace BEFORE INSERT ON cash_allocation_reversal WHEN EXISTS(SELECT 1 FROM cash_allocation_reversal x WHERE x.reversal_line_id=NEW.reversal_line_id) BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_cash_allocation_reversal_replace'); END;

CREATE INDEX c22_rec_scope ON cash_record_request(org_id,id);

CREATE INDEX c22_rec_part_scope ON cash_record_part(org_id,project_id,id);

CREATE INDEX c22_alloc_scope ON cash_allocation_request(org_id,project_id,id);

CREATE UNIQUE INDEX c22_alloc_distinct_actual ON cash_allocation_line(request_id,part_id,item_kind,item_id) WHERE original_line_id IS NULL;
CREATE UNIQUE INDEX c22_reverse_distinct_actual ON cash_allocation_line(request_id,original_line_id) WHERE original_line_id IS NOT NULL;
CREATE INDEX c22_alloc_item ON cash_allocation_post_line(org_id,project_id,item_kind,item_id);

CREATE INDEX c22_alloc_part ON cash_allocation_post_line(org_id,project_id,part_id);

CREATE INDEX c22_reverse_source ON cash_allocation_reversal(original_line_id);

CREATE TRIGGER c22_record_event BEFORE INSERT ON cash_record_event WHEN NEW.business_day<>(strftime('%Y-%m-%d',NEW.occurred_ms/1000,'unixepoch','+8 hours')) OR NOT EXISTS(SELECT 1 FROM cash_record_request r LEFT JOIN cash_record_event p ON p.request_id=r.id AND p.version=NEW.version-1 LEFT JOIN cash_record_event a ON a.request_id=r.id AND a.version=2 AND a.operation='APPROVED' WHERE r.id=NEW.request_id AND ((NEW.operation='REQUESTED' AND NEW.version=1 AND NEW.occurred_ms=r.created_ms AND NEW.actor_id=r.maker_id AND (SELECT COUNT(*) FROM cash_record_part x WHERE x.request_id=r.id)=r.part_count AND (SELECT SUM(x.amount_cents) FROM cash_record_part x WHERE x.request_id=r.id)=r.total_cents AND NOT EXISTS(SELECT 1 FROM cash_record_part x WHERE x.request_id=r.id AND NOT((r.direction='RECEIPT' AND EXISTS(SELECT 1 FROM project_customer c WHERE c.org_id=r.org_id AND c.project_id=x.project_id AND c.customer_id=r.party_id)) OR (r.direction='PAYMENT' AND EXISTS(SELECT 1 FROM project_supplier c WHERE c.org_id=r.org_id AND c.project_id=x.project_id AND c.supplier_id=r.party_id)))) AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='cash.registration.request' WHERE u.org_id=r.org_id AND u.id=r.maker_id AND u.enabled=1 AND ur.role_code='FINANCE' AND NOT EXISTS(SELECT 1 FROM cash_record_part x WHERE x.request_id=r.id AND NOT EXISTS(SELECT 1 FROM project_member m WHERE m.org_id=r.org_id AND m.project_id=x.project_id AND m.user_id=u.id AND m.role_code='FINANCE')))) OR (NEW.version=2 AND p.operation='REQUESTED' AND NEW.occurred_ms>=p.occurred_ms AND ((NEW.operation='CANCELLED' AND NEW.actor_id=r.maker_id AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='cash.registration.request' WHERE u.org_id=r.org_id AND u.id=r.maker_id AND u.enabled=1 AND ur.role_code='FINANCE' AND NOT EXISTS(SELECT 1 FROM cash_record_part x WHERE x.request_id=r.id AND NOT EXISTS(SELECT 1 FROM project_member m WHERE m.org_id=r.org_id AND m.project_id=x.project_id AND m.user_id=u.id AND m.role_code='FINANCE')))) OR (NEW.actor_id<>r.maker_id AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='cash.registration.review' WHERE u.org_id=r.org_id AND u.id=NEW.actor_id AND u.enabled=1 AND ur.role_code='OWNER') AND (NEW.operation='REJECTED' OR (NEW.operation='APPROVED' AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='cash.registration.request' WHERE u.org_id=r.org_id AND u.id=r.maker_id AND u.enabled=1 AND ur.role_code='FINANCE' AND NOT EXISTS(SELECT 1 FROM cash_record_part x WHERE x.request_id=r.id AND NOT EXISTS(SELECT 1 FROM project_member m WHERE m.org_id=r.org_id AND m.project_id=x.project_id AND m.user_id=u.id AND m.role_code='FINANCE')))))))) OR (NEW.version=3 AND p.operation='APPROVED' AND NEW.occurred_ms>=p.occurred_ms AND NEW.actor_id<>r.maker_id AND ((NEW.operation='VOIDED' AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='cash.registration.review' WHERE u.org_id=r.org_id AND u.id=NEW.actor_id AND u.enabled=1 AND ur.role_code='OWNER')) OR (NEW.operation='POSTED' AND NEW.actor_id<>a.actor_id AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='cash.registration.post' WHERE u.org_id=r.org_id AND u.id=NEW.actor_id AND u.enabled=1 AND ur.role_code='FINANCE' AND NOT EXISTS(SELECT 1 FROM cash_record_part x WHERE x.request_id=r.id AND NOT EXISTS(SELECT 1 FROM project_member m WHERE m.org_id=r.org_id AND m.project_id=x.project_id AND m.user_id=u.id AND m.role_code='FINANCE'))) AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='cash.registration.request' WHERE u.org_id=r.org_id AND u.id=r.maker_id AND u.enabled=1 AND ur.role_code='FINANCE' AND NOT EXISTS(SELECT 1 FROM cash_record_part x WHERE x.request_id=r.id AND NOT EXISTS(SELECT 1 FROM project_member m WHERE m.org_id=r.org_id AND m.project_id=x.project_id AND m.user_id=u.id AND m.role_code='FINANCE'))) AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='cash.registration.review' WHERE u.org_id=r.org_id AND u.id=a.actor_id AND u.enabled=1 AND ur.role_code='OWNER') AND (SELECT COUNT(*) FROM cash_record_posting p WHERE p.request_id=r.id AND p.actor_id=NEW.actor_id AND p.event_id=NEW.id)=r.part_count))))) BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_record_event'); END;

CREATE TRIGGER c22_record_ledger_seal BEFORE INSERT ON posting_event WHEN (NEW.event_kind IN ('CASH_REGISTERED','CASH_REGISTRATION_CORRECTED') OR EXISTS(SELECT 1 FROM cash_record_posting h WHERE h.posting_id=NEW.id)) AND NOT EXISTS(SELECT 1 FROM cash_record_posting h JOIN cash_record_request r ON r.id=h.request_id JOIN cash_record_part f ON f.id=h.part_id AND f.request_id=r.id AND f.org_id=h.org_id AND f.project_id=h.project_id JOIN cash_record_event e ON e.request_id=r.id AND e.id=h.event_id AND e.operation='POSTED' JOIN cash_record_event a ON a.request_id=r.id AND a.operation='APPROVED' JOIN cash_record_command c ON c.request_id=r.id AND c.event_id=e.id JOIN doc_line l ON l.id=h.source_line_id JOIN doc_header d ON d.id=l.header_id JOIN journal_event j ON j.posting_id=h.posting_id JOIN idempotency i ON i.posting_id=h.posting_id WHERE h.posting_id=NEW.id AND NEW.org_id=h.org_id AND NEW.project_id=h.project_id AND NEW.source_line_id=h.source_line_id AND NEW.occurrence=h.part_id AND NEW.event_kind=CASE r.kind WHEN 'REGISTER' THEN 'CASH_REGISTERED' ELSE 'CASH_REGISTRATION_CORRECTED' END AND NEW.actor_id=e.actor_id AND NEW.actor_id=h.actor_id AND NEW.business_day=e.business_day AND NEW.request_hash=c.request_hash AND i.idem_key=c.idem_key AND d.doc_type='CASH_INTERNAL' AND d.maker_id=r.maker_id AND d.approver_id=a.actor_id AND j.line_count=2 AND j.total_cents=h.amount_cents AND EXISTS(SELECT 1 FROM journal_line b WHERE b.posting_id=h.posting_id AND b.line_no=1 AND b.account_code=(CASE WHEN r.direction='RECEIPT' AND r.kind='REGISTER' THEN 'CASH_REGISTERED_ASSET' WHEN r.direction='RECEIPT' THEN 'CUSTOMER_ADVANCE' WHEN r.kind='REGISTER' THEN 'SUPPLIER_PREPAYMENT' ELSE 'CASH_REGISTERED_ASSET' END) AND b.debit_cents=h.amount_cents AND b.credit_cents=0) AND EXISTS(SELECT 1 FROM journal_line b WHERE b.posting_id=h.posting_id AND b.line_no=2 AND b.account_code=(CASE WHEN r.direction='RECEIPT' AND r.kind='REGISTER' THEN 'CUSTOMER_ADVANCE' WHEN r.direction='RECEIPT' THEN 'CASH_REGISTERED_ASSET' WHEN r.kind='REGISTER' THEN 'CASH_REGISTERED_ASSET' ELSE 'SUPPLIER_PREPAYMENT' END) AND b.debit_cents=0 AND b.credit_cents=h.amount_cents) AND f.amount_cents=h.amount_cents AND ((r.kind='REGISTER' AND h.corrects_part_id IS NULL AND f.corrects_part_id IS NULL) OR (r.kind='CORRECT' AND f.corrects_part_id=h.corrects_part_id AND EXISTS(SELECT 1 FROM cash_record_part orig JOIN cash_record_posting p ON p.part_id=orig.id JOIN posting_event e ON e.id=p.posting_id WHERE orig.id=h.corrects_part_id AND orig.request_id=r.corrects_record_id AND orig.amount_cents=h.amount_cents AND orig.org_id=h.org_id AND orig.project_id=h.project_id)))) BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_record_ledger_seal'); END;

CREATE TRIGGER c22_record_late_child BEFORE INSERT ON cash_record_part WHEN EXISTS(SELECT 1 FROM cash_record_event e WHERE e.request_id=NEW.request_id) BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_record_late_child'); END;

CREATE TRIGGER c22_allocation_event BEFORE INSERT ON cash_allocation_event WHEN NEW.business_day<>(strftime('%Y-%m-%d',NEW.occurred_ms/1000,'unixepoch','+8 hours')) OR NOT EXISTS(SELECT 1 FROM cash_allocation_request r LEFT JOIN cash_allocation_event p ON p.request_id=r.id AND p.version=NEW.version-1 LEFT JOIN cash_allocation_event a ON a.request_id=r.id AND a.version=2 AND a.operation='APPROVED' WHERE r.id=NEW.request_id AND ((NEW.operation='REQUESTED' AND NEW.version=1 AND NEW.occurred_ms=r.created_ms AND NEW.actor_id=r.maker_id AND (SELECT COUNT(*) FROM cash_allocation_line x WHERE x.request_id=r.id)=r.line_count AND (SELECT SUM(x.amount_cents) FROM cash_allocation_line x WHERE x.request_id=r.id)=r.amount_cents AND NOT EXISTS(SELECT 1 FROM cash_allocation_line x WHERE x.request_id=r.id AND NOT EXISTS(SELECT 1 FROM cash_record_part p JOIN cash_record_request q ON q.id=p.request_id JOIN cash_record_posting y ON y.part_id=p.id JOIN posting_event e ON e.id=y.posting_id WHERE p.id=x.part_id AND p.org_id=r.org_id AND p.project_id=r.project_id AND q.party_id=r.party_id AND q.direction=r.direction AND q.kind='REGISTER' AND ((r.direction='RECEIPT' AND x.item_kind='AR' AND EXISTS(SELECT 1 FROM receivable_open_item a WHERE a.id=x.item_id AND a.org_id=r.org_id AND a.project_id=r.project_id AND a.customer_id=r.party_id)) OR (r.direction='PAYMENT' AND x.item_kind='AP' AND EXISTS(SELECT 1 FROM open_item a WHERE a.id=x.item_id AND a.org_id=r.org_id AND a.project_id=r.project_id AND a.supplier_id=r.party_id))))) AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code=CASE WHEN r.kind='REVERSE' THEN 'cash.allocation.reverse.request' ELSE 'cash.allocation.request' END WHERE u.org_id=r.org_id AND u.id=r.maker_id AND u.enabled=1 AND ur.role_code='FINANCE' AND EXISTS(SELECT 1 FROM project_member m WHERE m.org_id=r.org_id AND m.project_id=r.project_id AND m.user_id=u.id AND m.role_code='FINANCE'))) OR (NEW.version=2 AND p.operation='REQUESTED' AND NEW.occurred_ms>=p.occurred_ms AND ((NEW.operation='CANCELLED' AND NEW.actor_id=r.maker_id AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code=CASE WHEN r.kind='REVERSE' THEN 'cash.allocation.reverse.request' ELSE 'cash.allocation.request' END WHERE u.org_id=r.org_id AND u.id=r.maker_id AND u.enabled=1 AND ur.role_code='FINANCE' AND EXISTS(SELECT 1 FROM project_member m WHERE m.org_id=r.org_id AND m.project_id=r.project_id AND m.user_id=u.id AND m.role_code='FINANCE'))) OR (NEW.actor_id<>r.maker_id AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code=CASE WHEN r.kind='REVERSE' THEN 'cash.allocation.reverse.review' ELSE 'cash.allocation.review' END WHERE u.org_id=r.org_id AND u.id=NEW.actor_id AND u.enabled=1 AND ur.role_code='OWNER') AND (NEW.operation='REJECTED' OR (NEW.operation='APPROVED' AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code=CASE WHEN r.kind='REVERSE' THEN 'cash.allocation.reverse.request' ELSE 'cash.allocation.request' END WHERE u.org_id=r.org_id AND u.id=r.maker_id AND u.enabled=1 AND ur.role_code='FINANCE' AND EXISTS(SELECT 1 FROM project_member m WHERE m.org_id=r.org_id AND m.project_id=r.project_id AND m.user_id=u.id AND m.role_code='FINANCE'))))))) OR (NEW.version=3 AND p.operation='APPROVED' AND NEW.occurred_ms>=p.occurred_ms AND NEW.actor_id<>r.maker_id AND ((NEW.operation='VOIDED' AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code=CASE WHEN r.kind='REVERSE' THEN 'cash.allocation.reverse.review' ELSE 'cash.allocation.review' END WHERE u.org_id=r.org_id AND u.id=NEW.actor_id AND u.enabled=1 AND ur.role_code='OWNER')) OR (NEW.operation='POSTED' AND NEW.actor_id<>a.actor_id AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code=CASE WHEN r.kind='REVERSE' THEN 'cash.allocation.reverse.post' ELSE 'cash.allocation.post' END WHERE u.org_id=r.org_id AND u.id=NEW.actor_id AND u.enabled=1 AND ur.role_code='FINANCE' AND EXISTS(SELECT 1 FROM project_member m WHERE m.org_id=r.org_id AND m.project_id=r.project_id AND m.user_id=u.id AND m.role_code='FINANCE')) AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code=CASE WHEN r.kind='REVERSE' THEN 'cash.allocation.reverse.request' ELSE 'cash.allocation.request' END WHERE u.org_id=r.org_id AND u.id=r.maker_id AND u.enabled=1 AND ur.role_code='FINANCE' AND EXISTS(SELECT 1 FROM project_member m WHERE m.org_id=r.org_id AND m.project_id=r.project_id AND m.user_id=u.id AND m.role_code='FINANCE')) AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code=CASE WHEN r.kind='REVERSE' THEN 'cash.allocation.reverse.review' ELSE 'cash.allocation.review' END WHERE u.org_id=r.org_id AND u.id=a.actor_id AND u.enabled=1 AND ur.role_code='OWNER') AND EXISTS(SELECT 1 FROM cash_allocation_posting p WHERE p.request_id=r.id AND p.actor_id=NEW.actor_id AND p.event_id=NEW.id AND p.kind=r.kind AND p.amount_cents=r.amount_cents) AND (SELECT COUNT(*) FROM cash_allocation_post_line l WHERE l.request_id=r.id)=r.line_count))))) BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_allocation_event'); END;

CREATE TRIGGER c22_allocation_ledger_seal BEFORE INSERT ON posting_event WHEN (NEW.event_kind IN ('CASH_ALLOCATED','CASH_ALLOCATION_REVERSED') OR EXISTS(SELECT 1 FROM cash_allocation_posting h WHERE h.posting_id=NEW.id)) AND NOT EXISTS(SELECT 1 FROM cash_allocation_posting h JOIN cash_allocation_request r ON r.id=h.request_id JOIN cash_allocation_event e ON e.request_id=r.id AND e.id=h.event_id AND e.operation='POSTED' JOIN cash_allocation_event a ON a.request_id=r.id AND a.operation='APPROVED' JOIN cash_allocation_command c ON c.request_id=r.id AND c.event_id=e.id JOIN doc_line l ON l.id=h.source_line_id JOIN doc_header d ON d.id=l.header_id JOIN journal_event j ON j.posting_id=h.posting_id JOIN idempotency i ON i.posting_id=h.posting_id WHERE h.posting_id=NEW.id AND NEW.org_id=h.org_id AND NEW.project_id=h.project_id AND NEW.source_line_id=h.source_line_id AND NEW.occurrence=r.id AND NEW.event_kind=CASE r.kind WHEN 'ALLOCATE' THEN 'CASH_ALLOCATED' ELSE 'CASH_ALLOCATION_REVERSED' END AND NEW.actor_id=e.actor_id AND NEW.actor_id=h.actor_id AND NEW.business_day=e.business_day AND NEW.request_hash=c.request_hash AND i.idem_key=c.idem_key AND d.doc_type='CASH_INTERNAL' AND d.maker_id=r.maker_id AND d.approver_id=a.actor_id AND j.line_count=2 AND j.total_cents=h.amount_cents AND EXISTS(SELECT 1 FROM journal_line b WHERE b.posting_id=h.posting_id AND b.line_no=1 AND b.account_code=(CASE WHEN r.direction='RECEIPT' AND r.kind='ALLOCATE' THEN 'CUSTOMER_ADVANCE' WHEN r.direction='RECEIPT' THEN 'ACCOUNTS_RECEIVABLE' WHEN r.kind='ALLOCATE' THEN 'ACCOUNTS_PAYABLE' ELSE 'SUPPLIER_PREPAYMENT' END) AND b.debit_cents=h.amount_cents AND b.credit_cents=0) AND EXISTS(SELECT 1 FROM journal_line b WHERE b.posting_id=h.posting_id AND b.line_no=2 AND b.account_code=(CASE WHEN r.direction='RECEIPT' AND r.kind='ALLOCATE' THEN 'ACCOUNTS_RECEIVABLE' WHEN r.direction='RECEIPT' THEN 'CUSTOMER_ADVANCE' WHEN r.kind='ALLOCATE' THEN 'SUPPLIER_PREPAYMENT' ELSE 'ACCOUNTS_PAYABLE' END) AND b.debit_cents=0 AND b.credit_cents=h.amount_cents) AND h.kind=r.kind AND h.amount_cents=r.amount_cents AND (SELECT COUNT(*) FROM cash_allocation_post_line l WHERE l.request_id=r.id)=r.line_count AND (SELECT SUM(l.amount_cents) FROM cash_allocation_post_line l WHERE l.request_id=r.id)=r.amount_cents AND NOT EXISTS(SELECT 1 FROM cash_allocation_post_line pl WHERE pl.request_id=r.id AND ((r.kind='REVERSE' AND NOT EXISTS(SELECT 1 FROM cash_allocation_reversal rv WHERE rv.reversal_line_id=pl.id AND rv.original_line_id=pl.original_line_id AND rv.amount_cents=pl.amount_cents)) OR (r.kind='ALLOCATE' AND pl.original_line_id IS NOT NULL)))) BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_allocation_ledger_seal'); END;

CREATE TRIGGER c22_allocation_late_child BEFORE INSERT ON cash_allocation_line WHEN EXISTS(SELECT 1 FROM cash_allocation_event e WHERE e.request_id=NEW.request_id) BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_allocation_late_child'); END;

CREATE TRIGGER c22_line_exact BEFORE INSERT ON cash_allocation_post_line WHEN NOT EXISTS(SELECT 1 FROM cash_allocation_line l JOIN cash_allocation_request r ON r.id=l.request_id JOIN cash_allocation_posting h ON h.request_id=r.id WHERE l.id=NEW.id AND l.request_id=NEW.request_id AND r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND l.part_id=NEW.part_id AND l.item_kind=NEW.item_kind AND l.item_id=NEW.item_id AND l.amount_cents=NEW.amount_cents AND r.party_id=NEW.party_id AND ((r.kind='ALLOCATE' AND l.original_line_id IS NULL AND NEW.original_line_id IS NULL) OR (r.kind='REVERSE' AND l.original_line_id=NEW.original_line_id AND EXISTS(SELECT 1 FROM cash_allocation_post_line p JOIN cash_allocation_posting o ON o.request_id=p.request_id AND o.kind='ALLOCATE' JOIN posting_event e ON e.id=o.posting_id WHERE p.id=NEW.original_line_id AND p.request_id=r.reverse_of AND p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.part_id=NEW.part_id AND p.item_kind=NEW.item_kind AND p.item_id=NEW.item_id AND p.amount_cents>=NEW.amount_cents)))) BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_line_exact'); END;

CREATE TRIGGER c22_reverse_exact BEFORE INSERT ON cash_allocation_reversal WHEN NOT EXISTS(SELECT 1 FROM cash_allocation_post_line l JOIN cash_allocation_posting h ON h.request_id=l.request_id AND h.kind='REVERSE' WHERE l.id=NEW.reversal_line_id AND l.original_line_id=NEW.original_line_id AND l.amount_cents=NEW.amount_cents) BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_reverse_exact'); END;

CREATE TRIGGER c22_guard_change BEFORE UPDATE ON finance_item_guard WHEN NEW.org_id<>OLD.org_id OR NEW.project_id<>OLD.project_id OR NEW.item_kind<>OLD.item_kind OR NEW.item_id<>OLD.item_id OR NEW.generation<>OLD.generation+1 OR NEW.last_event_ms<OLD.last_event_ms BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_guard_change'); END;

CREATE TRIGGER c22_guard_delete BEFORE DELETE ON finance_item_guard WHEN TRUE BEGIN SELECT RAISE(ABORT,'C-B3 invariant: c22_guard_delete'); END;

CREATE TRIGGER c22_guard_origin BEFORE INSERT ON finance_item_guard WHEN NEW.generation<>0 OR NOT ((NEW.item_kind='AR' AND EXISTS(SELECT 1 FROM receivable_open_item a JOIN posting_event e ON e.id=a.posting_id WHERE a.id=NEW.item_id AND a.org_id=NEW.org_id AND a.project_id=NEW.project_id)) OR (NEW.item_kind='AP' AND EXISTS(SELECT 1 FROM open_item a JOIN posting_event e ON e.id=a.posting_id WHERE a.id=NEW.item_id AND a.org_id=NEW.org_id AND a.project_id=NEW.project_id)) OR (NEW.item_kind='CASH_PART' AND EXISTS(SELECT 1 FROM cash_record_part a JOIN cash_record_posting h ON h.part_id=a.id JOIN cash_record_request r ON r.id=a.request_id AND r.kind='REGISTER' JOIN posting_event e ON e.id=h.posting_id WHERE a.id=NEW.item_id AND a.org_id=NEW.org_id AND a.project_id=NEW.project_id))) BEGIN SELECT RAISE(ABORT,'C-B3 actual origin required'); END;
CREATE TRIGGER c22_ledger_kind BEFORE INSERT ON posting_event WHEN EXISTS(SELECT 1 FROM doc_line l JOIN doc_header d ON d.id=l.header_id WHERE l.id=NEW.source_line_id AND d.doc_type='CASH_INTERNAL') AND NEW.event_kind NOT IN ('CASH_REGISTERED','CASH_REGISTRATION_CORRECTED','CASH_ALLOCATED','CASH_ALLOCATION_REVERSED') BEGIN SELECT RAISE(ABORT,'C-B3 typed cash event required'); END;
COMMIT;
