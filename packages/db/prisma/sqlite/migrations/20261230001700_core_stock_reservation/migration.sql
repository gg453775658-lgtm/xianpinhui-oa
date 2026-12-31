-- core / OA-014-C: stock holds only. No inventory movement, posting, due or cash.
PRAGMA recursive_triggers=ON;
BEGIN;
CREATE TABLE stock_reservation_policy_request (
  id TEXT NOT NULL CHECK((length(id)=36 AND instr(id,char(0))=0 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*')),
  org_id TEXT NOT NULL CHECK((length(org_id)=36 AND instr(org_id,char(0))=0 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  project_id TEXT NOT NULL CHECK((length(project_id)=36 AND instr(project_id,char(0))=0 AND substr(project_id,9,1)='-' AND substr(project_id,14,1)='-' AND substr(project_id,19,1)='-' AND substr(project_id,24,1)='-' AND length(replace(project_id,'-',''))=32 AND replace(project_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  customer_id TEXT NOT NULL CHECK((length(customer_id)=36 AND instr(customer_id,char(0))=0 AND substr(customer_id,9,1)='-' AND substr(customer_id,14,1)='-' AND substr(customer_id,19,1)='-' AND substr(customer_id,24,1)='-' AND length(replace(customer_id,'-',''))=32 AND replace(customer_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  sku_id TEXT NOT NULL CHECK((length(sku_id)=36 AND instr(sku_id,char(0))=0 AND substr(sku_id,9,1)='-' AND substr(sku_id,14,1)='-' AND substr(sku_id,19,1)='-' AND substr(sku_id,24,1)='-' AND length(replace(sku_id,'-',''))=32 AND replace(sku_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  maker_id TEXT NOT NULL CHECK((length(maker_id)=36 AND instr(maker_id,char(0))=0 AND substr(maker_id,9,1)='-' AND substr(maker_id,14,1)='-' AND substr(maker_id,19,1)='-' AND substr(maker_id,24,1)='-' AND length(replace(maker_id,'-',''))=32 AND replace(maker_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  state TEXT NOT NULL,
  expected_version BIGINT NOT NULL CHECK((typeof(expected_version)='integer')),
  project_version BIGINT NOT NULL CHECK((typeof(project_version)='integer')),
  customer_version BIGINT NOT NULL CHECK((typeof(customer_version)='integer')),
  customer_link_version BIGINT NOT NULL CHECK((typeof(customer_link_version)='integer')),
  sku_version BIGINT NOT NULL CHECK((typeof(sku_version)='integer')),
  sku_link_version BIGINT NOT NULL CHECK((typeof(sku_link_version)='integer')),
  minimum_remaining_days INTEGER CHECK(minimum_remaining_days IS NULL OR (typeof(minimum_remaining_days)='integer')),
  max_hold_minutes INTEGER CHECK(max_hold_minutes IS NULL OR (typeof(max_hold_minutes)='integer')),
  valid_until_exclusive TEXT,
  basis_reference TEXT,
  created_ms BIGINT NOT NULL CHECK((typeof(created_ms)='integer')),
  trace TEXT NOT NULL CHECK((length(trace)=36 AND instr(trace,char(0))=0 AND substr(trace,9,1)='-' AND substr(trace,14,1)='-' AND substr(trace,19,1)='-' AND substr(trace,24,1)='-' AND length(replace(trace,'-',''))=32 AND replace(trace,'-','') NOT GLOB '*[^0-9a-f]*')),
  PRIMARY KEY(id),
  CONSTRAINT r17_0_1_uk UNIQUE(org_id,project_id,customer_id,sku_id,id),
  CONSTRAINT r17_0_2_uk UNIQUE(id,maker_id,trace),
  FOREIGN KEY(org_id,project_id,customer_id) REFERENCES project_customer(org_id,project_id,customer_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY(org_id,project_id,sku_id) REFERENCES project_sku(org_id,project_id,sku_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY(id,maker_id,trace) REFERENCES stock_reservation_policy_command(request_id,actor_id,trace) DEFERRABLE INITIALLY DEFERRED,
  CHECK(expected_version BETWEEN 0 AND 9223372036854775806),
  CHECK(project_version BETWEEN 1 AND 9223372036854775807),
  CHECK(customer_version BETWEEN 1 AND 9223372036854775807),
  CHECK(customer_link_version BETWEEN 1 AND 9223372036854775807),
  CHECK(sku_version BETWEEN 1 AND 9223372036854775807),
  CHECK(sku_link_version BETWEEN 1 AND 9223372036854775807),
  CHECK(created_ms BETWEEN 946656000000 AND 253402185599999),
  CHECK((state='DISABLED' AND expected_version>0 AND minimum_remaining_days IS NULL AND max_hold_minutes IS NULL AND valid_until_exclusive IS NULL AND basis_reference IS NULL) OR (state='ACTIVE' AND minimum_remaining_days IS NOT NULL AND minimum_remaining_days BETWEEN 0 AND 3660 AND max_hold_minutes IS NOT NULL AND max_hold_minutes BETWEEN 1 AND 10080 AND valid_until_exclusive IS NOT NULL AND length(valid_until_exclusive)=10 AND valid_until_exclusive>='2000-01-01' AND valid_until_exclusive<='9999-12-31' AND instr(valid_until_exclusive,char(0))=0 AND COALESCE(date(valid_until_exclusive,'+0 days')=valid_until_exclusive,false) AND basis_reference IS NOT NULL AND length(basis_reference)=19 AND basis_reference GLOB 'RSV-POL-20[0-9][0-9]-[0-9][0-9][0-9][0-9][0-9][0-9]' AND instr(basis_reference,char(0))=0 AND substr(basis_reference,14,6)<>'000000'))
);
CREATE TABLE stock_reservation_policy_decision (
  id TEXT NOT NULL CHECK((length(id)=36 AND instr(id,char(0))=0 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*')),
  org_id TEXT NOT NULL CHECK((length(org_id)=36 AND instr(org_id,char(0))=0 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  project_id TEXT NOT NULL CHECK((length(project_id)=36 AND instr(project_id,char(0))=0 AND substr(project_id,9,1)='-' AND substr(project_id,14,1)='-' AND substr(project_id,19,1)='-' AND substr(project_id,24,1)='-' AND length(replace(project_id,'-',''))=32 AND replace(project_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  customer_id TEXT NOT NULL CHECK((length(customer_id)=36 AND instr(customer_id,char(0))=0 AND substr(customer_id,9,1)='-' AND substr(customer_id,14,1)='-' AND substr(customer_id,19,1)='-' AND substr(customer_id,24,1)='-' AND length(replace(customer_id,'-',''))=32 AND replace(customer_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  sku_id TEXT NOT NULL CHECK((length(sku_id)=36 AND instr(sku_id,char(0))=0 AND substr(sku_id,9,1)='-' AND substr(sku_id,14,1)='-' AND substr(sku_id,19,1)='-' AND substr(sku_id,24,1)='-' AND length(replace(sku_id,'-',''))=32 AND replace(sku_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  request_id TEXT NOT NULL CHECK((length(request_id)=36 AND instr(request_id,char(0))=0 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  reviewer_id TEXT NOT NULL CHECK((length(reviewer_id)=36 AND instr(reviewer_id,char(0))=0 AND substr(reviewer_id,9,1)='-' AND substr(reviewer_id,14,1)='-' AND substr(reviewer_id,19,1)='-' AND substr(reviewer_id,24,1)='-' AND length(replace(reviewer_id,'-',''))=32 AND replace(reviewer_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  operation TEXT NOT NULL,
  result_version BIGINT CHECK(result_version IS NULL OR (typeof(result_version)='integer')),
  reason TEXT,
  decided_ms BIGINT NOT NULL CHECK((typeof(decided_ms)='integer')),
  trace TEXT NOT NULL CHECK((length(trace)=36 AND instr(trace,char(0))=0 AND substr(trace,9,1)='-' AND substr(trace,14,1)='-' AND substr(trace,19,1)='-' AND substr(trace,24,1)='-' AND length(replace(trace,'-',''))=32 AND replace(trace,'-','') NOT GLOB '*[^0-9a-f]*')),
  PRIMARY KEY(id),
  CONSTRAINT r17_1_1_uk UNIQUE(request_id),
  CONSTRAINT r17_1_2_uk UNIQUE(org_id,project_id,customer_id,sku_id,result_version),
  CONSTRAINT r17_1_3_uk UNIQUE(org_id,project_id,customer_id,sku_id,id,result_version),
  FOREIGN KEY(org_id,project_id,customer_id,sku_id,request_id) REFERENCES stock_reservation_policy_request(org_id,project_id,customer_id,sku_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY(org_id,reviewer_id) REFERENCES app_user(org_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY(request_id,reviewer_id,trace) REFERENCES stock_reservation_policy_command(request_id,actor_id,trace) DEFERRABLE INITIALLY DEFERRED,
  CHECK(decided_ms BETWEEN 946656000000 AND 253402185599999),
  CHECK((operation='APPROVED' AND result_version IS NOT NULL AND result_version>0 AND reason IS NULL) OR (operation='REJECTED' AND result_version IS NULL AND reason IS NOT NULL AND reason IN ('STALE_VERSION','POLICY_NOT_ACCEPTABLE','REQUEST_NOT_NEEDED')))
);
CREATE TABLE stock_reservation_policy_command (
  org_id TEXT NOT NULL CHECK((length(org_id)=36 AND instr(org_id,char(0))=0 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  project_id TEXT NOT NULL CHECK((length(project_id)=36 AND instr(project_id,char(0))=0 AND substr(project_id,9,1)='-' AND substr(project_id,14,1)='-' AND substr(project_id,19,1)='-' AND substr(project_id,24,1)='-' AND length(replace(project_id,'-',''))=32 AND replace(project_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  request_id TEXT NOT NULL CHECK((length(request_id)=36 AND instr(request_id,char(0))=0 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  actor_id TEXT NOT NULL CHECK((length(actor_id)=36 AND instr(actor_id,char(0))=0 AND substr(actor_id,9,1)='-' AND substr(actor_id,14,1)='-' AND substr(actor_id,19,1)='-' AND substr(actor_id,24,1)='-' AND length(replace(actor_id,'-',''))=32 AND replace(actor_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  operation TEXT NOT NULL,
  idem_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  trace TEXT NOT NULL CHECK((length(trace)=36 AND instr(trace,char(0))=0 AND substr(trace,9,1)='-' AND substr(trace,14,1)='-' AND substr(trace,19,1)='-' AND substr(trace,24,1)='-' AND length(replace(trace,'-',''))=32 AND replace(trace,'-','') NOT GLOB '*[^0-9a-f]*')),
  PRIMARY KEY(org_id,project_id,actor_id,operation,idem_key),
  CONSTRAINT r17_2_1_uk UNIQUE(trace),
  CONSTRAINT r17_2_2_uk UNIQUE(request_id,actor_id,trace),
  CONSTRAINT r17_2_3_uk UNIQUE(request_id,operation),
  FOREIGN KEY(request_id) REFERENCES stock_reservation_policy_request(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CHECK(operation IN ('REQUESTED','APPROVED','REJECTED')),
  CHECK(length(request_hash)=64 AND request_hash NOT GLOB '*[^0-9a-f]*' AND instr(request_hash,char(0))=0),
  CHECK(length(idem_key) BETWEEN 1 AND 128 AND substr(idem_key,1,1) GLOB '[A-Za-z0-9]' AND idem_key NOT GLOB '*[^A-Za-z0-9_.:-]*' AND instr(idem_key,char(0))=0)
);
CREATE TABLE stock_reservation_request (
  id TEXT NOT NULL CHECK((length(id)=36 AND instr(id,char(0))=0 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*')),
  org_id TEXT NOT NULL CHECK((length(org_id)=36 AND instr(org_id,char(0))=0 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  project_id TEXT NOT NULL CHECK((length(project_id)=36 AND instr(project_id,char(0))=0 AND substr(project_id,9,1)='-' AND substr(project_id,14,1)='-' AND substr(project_id,19,1)='-' AND substr(project_id,24,1)='-' AND length(replace(project_id,'-',''))=32 AND replace(project_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  customer_id TEXT NOT NULL CHECK((length(customer_id)=36 AND instr(customer_id,char(0))=0 AND substr(customer_id,9,1)='-' AND substr(customer_id,14,1)='-' AND substr(customer_id,19,1)='-' AND substr(customer_id,24,1)='-' AND length(replace(customer_id,'-',''))=32 AND replace(customer_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  sku_id TEXT NOT NULL CHECK((length(sku_id)=36 AND instr(sku_id,char(0))=0 AND substr(sku_id,9,1)='-' AND substr(sku_id,14,1)='-' AND substr(sku_id,19,1)='-' AND substr(sku_id,24,1)='-' AND length(replace(sku_id,'-',''))=32 AND replace(sku_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  warehouse_id TEXT NOT NULL CHECK((length(warehouse_id)=36 AND instr(warehouse_id,char(0))=0 AND substr(warehouse_id,9,1)='-' AND substr(warehouse_id,14,1)='-' AND substr(warehouse_id,19,1)='-' AND substr(warehouse_id,24,1)='-' AND length(replace(warehouse_id,'-',''))=32 AND replace(warehouse_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  sale_id TEXT NOT NULL CHECK((length(sale_id)=36 AND instr(sale_id,char(0))=0 AND substr(sale_id,9,1)='-' AND substr(sale_id,14,1)='-' AND substr(sale_id,19,1)='-' AND substr(sale_id,24,1)='-' AND length(replace(sale_id,'-',''))=32 AND replace(sale_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  sale_approval_version INTEGER NOT NULL CHECK((typeof(sale_approval_version)='integer')),
  sale_content_version INTEGER NOT NULL CHECK((typeof(sale_content_version)='integer')),
  sale_line_id TEXT NOT NULL CHECK((length(sale_line_id)=36 AND instr(sale_line_id,char(0))=0 AND substr(sale_line_id,9,1)='-' AND substr(sale_line_id,14,1)='-' AND substr(sale_line_id,19,1)='-' AND substr(sale_line_id,24,1)='-' AND length(replace(sale_line_id,'-',''))=32 AND replace(sale_line_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  source_operation TEXT NOT NULL,
  base_unit_id TEXT NOT NULL CHECK((length(base_unit_id)=36 AND instr(base_unit_id,char(0))=0 AND substr(base_unit_id,9,1)='-' AND substr(base_unit_id,14,1)='-' AND substr(base_unit_id,19,1)='-' AND substr(base_unit_id,24,1)='-' AND length(replace(base_unit_id,'-',''))=32 AND replace(base_unit_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  requested_qty_e3 BIGINT NOT NULL CHECK((typeof(requested_qty_e3)='integer')),
  policy_decision_id TEXT NOT NULL CHECK((length(policy_decision_id)=36 AND instr(policy_decision_id,char(0))=0 AND substr(policy_decision_id,9,1)='-' AND substr(policy_decision_id,14,1)='-' AND substr(policy_decision_id,19,1)='-' AND substr(policy_decision_id,24,1)='-' AND length(replace(policy_decision_id,'-',''))=32 AND replace(policy_decision_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  policy_version BIGINT NOT NULL CHECK((typeof(policy_version)='integer')),
  requester_id TEXT NOT NULL CHECK((length(requester_id)=36 AND instr(requester_id,char(0))=0 AND substr(requester_id,9,1)='-' AND substr(requester_id,14,1)='-' AND substr(requester_id,19,1)='-' AND substr(requester_id,24,1)='-' AND length(replace(requester_id,'-',''))=32 AND replace(requester_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  created_ms BIGINT NOT NULL CHECK((typeof(created_ms)='integer')),
  request_trace TEXT NOT NULL CHECK((length(request_trace)=36 AND instr(request_trace,char(0))=0 AND substr(request_trace,9,1)='-' AND substr(request_trace,14,1)='-' AND substr(request_trace,19,1)='-' AND substr(request_trace,24,1)='-' AND length(replace(request_trace,'-',''))=32 AND replace(request_trace,'-','') NOT GLOB '*[^0-9a-f]*')),
  PRIMARY KEY(id),
  CONSTRAINT r17_3_1_uk UNIQUE(org_id,project_id,warehouse_id,id),
  FOREIGN KEY(org_id,project_id,sale_id,sale_content_version,sale_line_id) REFERENCES sales_order_revision_line(org_id,project_id,header_id,content_version,line_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY(org_id,project_id,sale_id,sale_approval_version,sale_content_version,source_operation) REFERENCES sales_order_event(org_id,project_id,header_id,header_version,content_version,operation) ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY(org_id,project_id,customer_id,sku_id,policy_decision_id,policy_version) REFERENCES stock_reservation_policy_decision(org_id,project_id,customer_id,sku_id,id,result_version) ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY(org_id,requester_id) REFERENCES app_user(org_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY(id,requester_id,request_trace) REFERENCES stock_reservation_event(reservation_id,actor_id,trace) DEFERRABLE INITIALLY DEFERRED,
  CHECK(source_operation='APPROVE'),
  CHECK(requested_qty_e3 BETWEEN 1 AND 9223372036854775807),
  CHECK(created_ms BETWEEN 946656000000 AND 253402185599999)
);
CREATE TABLE stock_reservation_event (
  reservation_id TEXT NOT NULL CHECK((length(reservation_id)=36 AND instr(reservation_id,char(0))=0 AND substr(reservation_id,9,1)='-' AND substr(reservation_id,14,1)='-' AND substr(reservation_id,19,1)='-' AND substr(reservation_id,24,1)='-' AND length(replace(reservation_id,'-',''))=32 AND replace(reservation_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  version INTEGER NOT NULL CHECK((typeof(version)='integer')),
  actor_id TEXT NOT NULL CHECK((length(actor_id)=36 AND instr(actor_id,char(0))=0 AND substr(actor_id,9,1)='-' AND substr(actor_id,14,1)='-' AND substr(actor_id,19,1)='-' AND substr(actor_id,24,1)='-' AND length(replace(actor_id,'-',''))=32 AND replace(actor_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  operation TEXT NOT NULL,
  occurred_ms BIGINT NOT NULL CHECK((typeof(occurred_ms)='integer')),
  expires_ms BIGINT CHECK(expires_ms IS NULL OR (typeof(expires_ms)='integer')),
  reason TEXT,
  trace TEXT NOT NULL CHECK((length(trace)=36 AND instr(trace,char(0))=0 AND substr(trace,9,1)='-' AND substr(trace,14,1)='-' AND substr(trace,19,1)='-' AND substr(trace,24,1)='-' AND length(replace(trace,'-',''))=32 AND replace(trace,'-','') NOT GLOB '*[^0-9a-f]*')),
  PRIMARY KEY(reservation_id,version),
  CONSTRAINT r17_4_1_uk UNIQUE(trace),
  CONSTRAINT r17_4_2_uk UNIQUE(reservation_id,actor_id,trace),
  CONSTRAINT r17_4_3_uk UNIQUE(reservation_id,version,operation),
  FOREIGN KEY(reservation_id) REFERENCES stock_reservation_request(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY(reservation_id,version,actor_id,operation,trace) REFERENCES stock_reservation_command(reservation_id,version,actor_id,operation,trace) DEFERRABLE INITIALLY DEFERRED,
  CHECK(occurred_ms BETWEEN 946656000000 AND 253402185599999),
  CHECK((version=1 AND operation='REQUESTED' AND expires_ms IS NULL AND reason IS NULL)
 OR (version=2 AND operation='CONFIRMED' AND expires_ms IS NOT NULL AND expires_ms>occurred_ms AND expires_ms<=253402185599999 AND reason IS NULL)
 OR (version=2 AND operation='CANCELLED' AND expires_ms IS NULL AND reason IS NOT NULL AND reason IN ('CUSTOMER_CANCELLED','REPLAN','OTHER_REVIEW'))
 OR (version=2 AND operation='REJECTED' AND expires_ms IS NULL AND reason IS NOT NULL AND reason IN ('CUSTOMER_CANCELLED','REPLAN','OTHER_REVIEW','POLICY_REVIEW_REQUIRED','QUALITY_BLOCKED','OUT_OF_STOCK'))
 OR (version=3 AND operation='RELEASED' AND expires_ms IS NULL AND reason IS NOT NULL AND reason IN ('CUSTOMER_CANCELLED','REPLAN','OTHER_REVIEW','POLICY_REVIEW_REQUIRED','QUALITY_BLOCKED'))
 OR (version=3 AND operation='EXPIRED' AND expires_ms IS NULL AND reason IS NULL))
);
CREATE TABLE stock_reservation_command (
  org_id TEXT NOT NULL CHECK((length(org_id)=36 AND instr(org_id,char(0))=0 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  project_id TEXT NOT NULL CHECK((length(project_id)=36 AND instr(project_id,char(0))=0 AND substr(project_id,9,1)='-' AND substr(project_id,14,1)='-' AND substr(project_id,19,1)='-' AND substr(project_id,24,1)='-' AND length(replace(project_id,'-',''))=32 AND replace(project_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  warehouse_id TEXT NOT NULL CHECK((length(warehouse_id)=36 AND instr(warehouse_id,char(0))=0 AND substr(warehouse_id,9,1)='-' AND substr(warehouse_id,14,1)='-' AND substr(warehouse_id,19,1)='-' AND substr(warehouse_id,24,1)='-' AND length(replace(warehouse_id,'-',''))=32 AND replace(warehouse_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  reservation_id TEXT NOT NULL CHECK((length(reservation_id)=36 AND instr(reservation_id,char(0))=0 AND substr(reservation_id,9,1)='-' AND substr(reservation_id,14,1)='-' AND substr(reservation_id,19,1)='-' AND substr(reservation_id,24,1)='-' AND length(replace(reservation_id,'-',''))=32 AND replace(reservation_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  version INTEGER NOT NULL CHECK((typeof(version)='integer')),
  actor_id TEXT NOT NULL CHECK((length(actor_id)=36 AND instr(actor_id,char(0))=0 AND substr(actor_id,9,1)='-' AND substr(actor_id,14,1)='-' AND substr(actor_id,19,1)='-' AND substr(actor_id,24,1)='-' AND length(replace(actor_id,'-',''))=32 AND replace(actor_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  operation TEXT NOT NULL,
  idem_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  trace TEXT NOT NULL CHECK((length(trace)=36 AND instr(trace,char(0))=0 AND substr(trace,9,1)='-' AND substr(trace,14,1)='-' AND substr(trace,19,1)='-' AND substr(trace,24,1)='-' AND length(replace(trace,'-',''))=32 AND replace(trace,'-','') NOT GLOB '*[^0-9a-f]*')),
  PRIMARY KEY(org_id,project_id,warehouse_id,actor_id,operation,idem_key),
  CONSTRAINT r17_5_1_uk UNIQUE(reservation_id,version),
  CONSTRAINT r17_5_2_uk UNIQUE(reservation_id,version,actor_id,operation,trace),
  FOREIGN KEY(org_id,project_id,warehouse_id,reservation_id) REFERENCES stock_reservation_request(org_id,project_id,warehouse_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY(reservation_id,actor_id,trace) REFERENCES stock_reservation_event(reservation_id,actor_id,trace) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CHECK(length(request_hash)=64 AND request_hash NOT GLOB '*[^0-9a-f]*' AND instr(request_hash,char(0))=0),
  CHECK(length(idem_key) BETWEEN 1 AND 128 AND substr(idem_key,1,1) GLOB '[A-Za-z0-9]' AND idem_key NOT GLOB '*[^A-Za-z0-9_.:-]*' AND instr(idem_key,char(0))=0)
);
CREATE TABLE stock_reservation_allocation (
  reservation_id TEXT NOT NULL CHECK((length(reservation_id)=36 AND instr(reservation_id,char(0))=0 AND substr(reservation_id,9,1)='-' AND substr(reservation_id,14,1)='-' AND substr(reservation_id,19,1)='-' AND substr(reservation_id,24,1)='-' AND length(replace(reservation_id,'-',''))=32 AND replace(reservation_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  position INTEGER NOT NULL CHECK((typeof(position)='integer')),
  layer_id TEXT NOT NULL CHECK((length(layer_id)=36 AND instr(layer_id,char(0))=0 AND substr(layer_id,9,1)='-' AND substr(layer_id,14,1)='-' AND substr(layer_id,19,1)='-' AND substr(layer_id,24,1)='-' AND length(replace(layer_id,'-',''))=32 AND replace(layer_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  lot_id TEXT NOT NULL CHECK((length(lot_id)=36 AND instr(lot_id,char(0))=0 AND substr(lot_id,9,1)='-' AND substr(lot_id,14,1)='-' AND substr(lot_id,19,1)='-' AND substr(lot_id,24,1)='-' AND length(replace(lot_id,'-',''))=32 AND replace(lot_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  qty_e3 BIGINT NOT NULL CHECK((typeof(qty_e3)='integer')),
  event_version INTEGER NOT NULL CHECK((typeof(event_version)='integer')),
  event_operation TEXT NOT NULL,
  PRIMARY KEY(reservation_id,position),
  CONSTRAINT r17_6_1_uk UNIQUE(reservation_id,layer_id),
  FOREIGN KEY(layer_id) REFERENCES cost_layer(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY(reservation_id,event_version,event_operation) REFERENCES stock_reservation_event(reservation_id,version,operation) DEFERRABLE INITIALLY DEFERRED,
  CHECK(position BETWEEN 1 AND 200),
  CHECK(qty_e3 BETWEEN 1 AND 9223372036854775807),
  CHECK(event_version=2 AND event_operation='CONFIRMED')
);
CREATE TABLE stock_reservation_guard (
  org_id TEXT NOT NULL CHECK((length(org_id)=36 AND instr(org_id,char(0))=0 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  project_id TEXT NOT NULL CHECK((length(project_id)=36 AND instr(project_id,char(0))=0 AND substr(project_id,9,1)='-' AND substr(project_id,14,1)='-' AND substr(project_id,19,1)='-' AND substr(project_id,24,1)='-' AND length(replace(project_id,'-',''))=32 AND replace(project_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  warehouse_id TEXT NOT NULL CHECK((length(warehouse_id)=36 AND instr(warehouse_id,char(0))=0 AND substr(warehouse_id,9,1)='-' AND substr(warehouse_id,14,1)='-' AND substr(warehouse_id,19,1)='-' AND substr(warehouse_id,24,1)='-' AND length(replace(warehouse_id,'-',''))=32 AND replace(warehouse_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  sku_id TEXT NOT NULL CHECK((length(sku_id)=36 AND instr(sku_id,char(0))=0 AND substr(sku_id,9,1)='-' AND substr(sku_id,14,1)='-' AND substr(sku_id,19,1)='-' AND substr(sku_id,24,1)='-' AND length(replace(sku_id,'-',''))=32 AND replace(sku_id,'-','') NOT GLOB '*[^0-9a-f]*')),
  generation BIGINT NOT NULL CHECK((typeof(generation)='integer')),
  last_event_ms BIGINT NOT NULL CHECK((typeof(last_event_ms)='integer')),
  last_trace TEXT NOT NULL CHECK((length(last_trace)=36 AND instr(last_trace,char(0))=0 AND substr(last_trace,9,1)='-' AND substr(last_trace,14,1)='-' AND substr(last_trace,19,1)='-' AND substr(last_trace,24,1)='-' AND length(replace(last_trace,'-',''))=32 AND replace(last_trace,'-','') NOT GLOB '*[^0-9a-f]*')),
  PRIMARY KEY(org_id,project_id,warehouse_id,sku_id),
  CONSTRAINT r17_7_1_uk UNIQUE(last_trace),
  FOREIGN KEY(last_trace) REFERENCES stock_reservation_event(trace) ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY(org_id,project_id,sku_id) REFERENCES project_sku(org_id,project_id,sku_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY(org_id,project_id,warehouse_id) REFERENCES project_warehouse(org_id,project_id,warehouse_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CHECK(generation BETWEEN 1 AND 9223372036854775807),
  CHECK(last_event_ms BETWEEN 946656000000 AND 253402185599999)
);
CREATE INDEX r17_scope_request_idx ON stock_reservation_request(org_id,project_id,warehouse_id,sku_id,id);
CREATE INDEX r17_sale_line_idx ON stock_reservation_request(org_id,project_id,sale_id,sale_content_version,sale_line_id,id);
CREATE INDEX r17_layer_idx ON stock_reservation_allocation(layer_id,reservation_id);
DROP TRIGGER guard_permission_insert;
DROP TRIGGER guard_role_permission_insert;
INSERT INTO permission(code) VALUES ('stock.reservation.policy.read'),('stock.reservation.policy.request'),('stock.reservation.policy.review'),('stock.reservation.read'),('stock.reservation.request'),('stock.reservation.cancel'),('stock.reservation.confirm'),('stock.reservation.release');
INSERT INTO role_permission(role_code,permission_code) VALUES ('OWNER','stock.reservation.policy.read'),('OWNER','stock.reservation.policy.request'),('OWNER','stock.reservation.policy.review'),('OWNER','stock.reservation.read'),('FINANCE','stock.reservation.read'),('WAREHOUSE','stock.reservation.read'),('SALESPERSON','stock.reservation.read'),('SALESPERSON','stock.reservation.request'),('SALESPERSON','stock.reservation.cancel'),('WAREHOUSE','stock.reservation.confirm'),('WAREHOUSE','stock.reservation.release');
CREATE TRIGGER guard_permission_insert BEFORE INSERT ON permission BEGIN SELECT RAISE(ABORT,'RBAC catalog is migration-owned'); END;
CREATE TRIGGER guard_role_permission_insert BEFORE INSERT ON role_permission BEGIN SELECT RAISE(ABORT,'RBAC catalog is migration-owned'); END;
UPDATE app_user SET auth_version=auth_version+1 WHERE EXISTS(SELECT 1 FROM user_role ur WHERE ur.org_id=app_user.org_id AND ur.user_id=app_user.id AND ur.role_code IN ('OWNER','FINANCE','WAREHOUSE','SALESPERSON'));
CREATE TRIGGER r17_policy_request BEFORE INSERT ON stock_reservation_policy_request WHEN NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='OWNER' JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='stock.reservation.policy.request' WHERE u.org_id=NEW.org_id AND u.id=NEW.maker_id AND u.enabled=1) OR NEW.expected_version<>(SELECT COALESCE(MAX(d.result_version),0) FROM stock_reservation_policy_decision d WHERE NEW.org_id=d.org_id AND NEW.project_id=d.project_id AND NEW.customer_id=d.customer_id AND NEW.sku_id=d.sku_id) OR NOT EXISTS(SELECT 1 FROM project_profile pp JOIN project_customer pc ON pc.org_id=pp.org_id AND pc.project_id=pp.project_id
 JOIN customer c ON c.org_id=pc.org_id AND c.id=pc.customer_id JOIN project_sku ps ON ps.org_id=pp.org_id AND ps.project_id=pp.project_id JOIN sku sk ON sk.org_id=ps.org_id AND sk.id=ps.sku_id
 WHERE pp.org_id=NEW.org_id AND pp.project_id=NEW.project_id AND c.id=NEW.customer_id AND sk.id=NEW.sku_id AND pp.kind='BUSINESS'
 AND pp.version=NEW.project_version AND pc.version=NEW.customer_link_version AND c.version=NEW.customer_version AND sk.version=NEW.sku_version AND ps.version=NEW.sku_link_version
 AND (NEW.state='DISABLED' OR (pp.status='ACTIVE' AND pc.status='ACTIVE' AND ps.status='ACTIVE' AND sk.status='ACTIVE' AND c.status='ACTIVE'
 AND pp.valid_from<=strftime('%Y-%m-%d',NEW.created_ms/1000,'unixepoch','+8 hours') AND pc.valid_from<=strftime('%Y-%m-%d',NEW.created_ms/1000,'unixepoch','+8 hours') AND ps.valid_from<=strftime('%Y-%m-%d',NEW.created_ms/1000,'unixepoch','+8 hours') AND NEW.valid_until_exclusive>strftime('%Y-%m-%d',NEW.created_ms/1000,'unixepoch','+8 hours')
 AND (pp.valid_until_exclusive IS NULL OR pp.valid_until_exclusive>=NEW.valid_until_exclusive) AND (pc.valid_until_exclusive IS NULL OR pc.valid_until_exclusive>=NEW.valid_until_exclusive) AND (ps.valid_until_exclusive IS NULL OR ps.valid_until_exclusive>=NEW.valid_until_exclusive)))) OR EXISTS(SELECT 1 FROM stock_reservation_policy_decision d WHERE NEW.org_id=d.org_id AND NEW.project_id=d.project_id AND NEW.customer_id=d.customer_id AND NEW.sku_id=d.sku_id AND d.decided_ms>NEW.created_ms) BEGIN SELECT RAISE(ABORT,'Stock reservation invariant'); END;
CREATE TRIGGER r17_policy_decision BEFORE INSERT ON stock_reservation_policy_decision WHEN NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='OWNER' JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='stock.reservation.policy.review' WHERE u.org_id=NEW.org_id AND u.id=NEW.reviewer_id AND u.enabled=1) OR NOT EXISTS(SELECT 1 FROM stock_reservation_policy_request p WHERE p.id=NEW.request_id AND p.maker_id<>NEW.reviewer_id AND NEW.decided_ms>=p.created_ms AND (NEW.operation='REJECTED' OR (NEW.result_version=p.expected_version+1 AND p.expected_version=(SELECT COALESCE(MAX(d.result_version),0) FROM stock_reservation_policy_decision d WHERE p.org_id=d.org_id AND p.project_id=d.project_id AND p.customer_id=d.customer_id AND p.sku_id=d.sku_id) AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='OWNER' JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='stock.reservation.policy.request' WHERE u.org_id=p.org_id AND u.id=p.maker_id AND u.enabled=1) AND EXISTS(SELECT 1 FROM project_profile pp JOIN project_customer pc ON pc.org_id=pp.org_id AND pc.project_id=pp.project_id
 JOIN customer c ON c.org_id=pc.org_id AND c.id=pc.customer_id JOIN project_sku ps ON ps.org_id=pp.org_id AND ps.project_id=pp.project_id JOIN sku sk ON sk.org_id=ps.org_id AND sk.id=ps.sku_id
 WHERE pp.org_id=p.org_id AND pp.project_id=p.project_id AND c.id=p.customer_id AND sk.id=p.sku_id AND pp.kind='BUSINESS'
 AND pp.version=p.project_version AND pc.version=p.customer_link_version AND c.version=p.customer_version AND sk.version=p.sku_version AND ps.version=p.sku_link_version
 AND (p.state='DISABLED' OR (pp.status='ACTIVE' AND pc.status='ACTIVE' AND ps.status='ACTIVE' AND sk.status='ACTIVE' AND c.status='ACTIVE'
 AND pp.valid_from<=strftime('%Y-%m-%d',NEW.decided_ms/1000,'unixepoch','+8 hours') AND pc.valid_from<=strftime('%Y-%m-%d',NEW.decided_ms/1000,'unixepoch','+8 hours') AND ps.valid_from<=strftime('%Y-%m-%d',NEW.decided_ms/1000,'unixepoch','+8 hours') AND p.valid_until_exclusive>strftime('%Y-%m-%d',NEW.decided_ms/1000,'unixepoch','+8 hours')
 AND (pp.valid_until_exclusive IS NULL OR pp.valid_until_exclusive>=p.valid_until_exclusive) AND (pc.valid_until_exclusive IS NULL OR pc.valid_until_exclusive>=p.valid_until_exclusive) AND (ps.valid_until_exclusive IS NULL OR ps.valid_until_exclusive>=p.valid_until_exclusive)))) AND NOT EXISTS(SELECT 1 FROM stock_reservation_policy_decision d WHERE p.org_id=d.org_id AND p.project_id=d.project_id AND p.customer_id=d.customer_id AND p.sku_id=d.sku_id AND d.decided_ms>NEW.decided_ms)))) BEGIN SELECT RAISE(ABORT,'Stock reservation invariant'); END;
CREATE TRIGGER r17_policy_command BEFORE INSERT ON stock_reservation_policy_command WHEN NOT EXISTS(SELECT 1 FROM stock_reservation_policy_request r WHERE r.id=NEW.request_id AND r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND ((NEW.operation='REQUESTED' AND r.trace=NEW.trace AND r.maker_id=NEW.actor_id) OR EXISTS(SELECT 1 FROM stock_reservation_policy_decision d WHERE d.request_id=r.id AND d.trace=NEW.trace AND d.reviewer_id=NEW.actor_id AND d.operation=NEW.operation))) BEGIN SELECT RAISE(ABORT,'Stock reservation invariant'); END;
CREATE TRIGGER r17_request BEFORE INSERT ON stock_reservation_request WHEN NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='SALESPERSON'
 JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='stock.reservation.request'
 JOIN project_member pm ON pm.org_id=u.org_id AND pm.user_id=u.id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id
 JOIN warehouse_member wm ON wm.org_id=u.org_id AND wm.user_id=u.id AND wm.role_code=ur.role_code AND wm.warehouse_id=NEW.warehouse_id
 WHERE u.org_id=NEW.org_id AND u.id=NEW.requester_id AND u.enabled=1) OR NOT EXISTS(SELECT 1 FROM sales_order s JOIN doc_header h ON h.org_id=s.org_id AND h.project_id=s.project_id AND h.id=s.id AND h.maker_id=s.maker_id AND h.doc_type='SALES_ORDER' AND h.status='APPROVED'
 JOIN sales_order_event e ON e.org_id=h.org_id AND e.project_id=h.project_id AND e.header_id=h.id AND e.header_version=h.version AND e.actor_id=h.approver_id AND e.operation='APPROVE' AND e.after_state='APPROVED'
 JOIN sales_order_command cmd ON cmd.org_id=e.org_id AND cmd.project_id=e.project_id AND cmd.header_id=e.header_id AND cmd.header_version=e.header_version AND cmd.actor_id=e.actor_id AND cmd.operation=e.operation
 JOIN sales_order_revision v ON v.org_id=e.org_id AND v.project_id=e.project_id AND v.header_id=e.header_id AND v.content_version=e.content_version
 JOIN sales_order_revision_line l ON l.org_id=v.org_id AND l.project_id=v.project_id AND l.header_id=v.header_id AND l.content_version=v.content_version AND l.customer_id=v.customer_id
 JOIN warehouse_profile wh ON wh.org_id=s.org_id AND wh.warehouse_id=v.warehouse_id JOIN project_warehouse pw ON pw.org_id=s.org_id AND pw.project_id=s.project_id AND pw.warehouse_id=wh.warehouse_id
 JOIN stock_reservation_policy_decision d ON d.id=NEW.policy_decision_id JOIN stock_reservation_policy_request p ON p.id=d.request_id
 WHERE s.org_id=NEW.org_id AND s.project_id=NEW.project_id AND s.id=NEW.sale_id AND e.header_version=NEW.sale_approval_version AND e.content_version=NEW.sale_content_version AND l.line_id=NEW.sale_line_id AND l.sku_id=NEW.sku_id AND l.base_unit_id=NEW.base_unit_id AND l.base_unit_version=1 AND v.customer_id=NEW.customer_id AND v.warehouse_id=NEW.warehouse_id AND NEW.requested_qty_e3<=l.base_qty_e3 AND h.approver_id<>s.maker_id AND e.occurred_ms<=NEW.created_ms
 AND p.state='ACTIVE' AND d.operation='APPROVED' AND d.decided_ms<=NEW.created_ms AND d.result_version=(SELECT COALESCE(MAX(d.result_version),0) FROM stock_reservation_policy_decision d WHERE p.org_id=d.org_id AND p.project_id=d.project_id AND p.customer_id=d.customer_id AND p.sku_id=d.sku_id) AND d.result_version=NEW.policy_version AND p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.customer_id=NEW.customer_id AND p.sku_id=NEW.sku_id AND EXISTS(SELECT 1 FROM project_profile pp JOIN project_customer pc ON pc.org_id=pp.org_id AND pc.project_id=pp.project_id
 JOIN customer c ON c.org_id=pc.org_id AND c.id=pc.customer_id JOIN project_sku ps ON ps.org_id=pp.org_id AND ps.project_id=pp.project_id JOIN sku sk ON sk.org_id=ps.org_id AND sk.id=ps.sku_id
 WHERE pp.org_id=p.org_id AND pp.project_id=p.project_id AND c.id=p.customer_id AND sk.id=p.sku_id AND pp.kind='BUSINESS'
 AND pp.version=p.project_version AND pc.version=p.customer_link_version AND c.version=p.customer_version AND sk.version=p.sku_version AND ps.version=p.sku_link_version
 AND (p.state='DISABLED' OR (pp.status='ACTIVE' AND pc.status='ACTIVE' AND ps.status='ACTIVE' AND sk.status='ACTIVE' AND c.status='ACTIVE'
 AND pp.valid_from<=strftime('%Y-%m-%d',NEW.created_ms/1000,'unixepoch','+8 hours') AND pc.valid_from<=strftime('%Y-%m-%d',NEW.created_ms/1000,'unixepoch','+8 hours') AND ps.valid_from<=strftime('%Y-%m-%d',NEW.created_ms/1000,'unixepoch','+8 hours') AND p.valid_until_exclusive>strftime('%Y-%m-%d',NEW.created_ms/1000,'unixepoch','+8 hours')
 AND (pp.valid_until_exclusive IS NULL OR pp.valid_until_exclusive>=p.valid_until_exclusive) AND (pc.valid_until_exclusive IS NULL OR pc.valid_until_exclusive>=p.valid_until_exclusive) AND (ps.valid_until_exclusive IS NULL OR ps.valid_until_exclusive>=p.valid_until_exclusive))))
 AND v.planned_delivery_date>=strftime('%Y-%m-%d',NEW.created_ms/1000,'unixepoch','+8 hours') AND v.planned_delivery_date<p.valid_until_exclusive AND wh.status='ACTIVE' AND pw.status='ACTIVE' AND wh.valid_from<=strftime('%Y-%m-%d',NEW.created_ms/1000,'unixepoch','+8 hours') AND pw.valid_from<=strftime('%Y-%m-%d',NEW.created_ms/1000,'unixepoch','+8 hours') AND (wh.valid_until_exclusive IS NULL OR wh.valid_until_exclusive>v.planned_delivery_date) AND (pw.valid_until_exclusive IS NULL OR pw.valid_until_exclusive>v.planned_delivery_date)) BEGIN SELECT RAISE(ABORT,'Stock reservation invariant'); END;
CREATE TRIGGER r17_allocation BEFORE INSERT ON stock_reservation_allocation WHEN EXISTS(SELECT 1 FROM stock_reservation_event z WHERE z.reservation_id=NEW.reservation_id AND z.version>=2)
 OR NOT EXISTS(SELECT 1 FROM stock_reservation_request r JOIN cost_layer l ON l.id=NEW.layer_id AND l.org_id=r.org_id AND l.project_id=r.project_id AND l.warehouse_id=r.warehouse_id AND l.sku_id=r.sku_id AND l.stock_project_id=r.project_id AND l.lot_id=NEW.lot_id AND l.base_unit_id=r.base_unit_id AND l.base_unit_version=1 AND l.bucket='QUALIFIED' AND l.qty_e3>=NEW.qty_e3
 WHERE r.id=NEW.reservation_id AND EXISTS(SELECT 1 FROM stock_reservation_event t WHERE t.reservation_id=r.id AND t.version=1)) BEGIN SELECT RAISE(ABORT,'Stock reservation invariant'); END;
CREATE TRIGGER r17_event_guard AFTER INSERT ON stock_reservation_event WHEN NEW.operation IN ('CONFIRMED','RELEASED','EXPIRED') BEGIN INSERT INTO stock_reservation_guard(org_id,project_id,warehouse_id,sku_id,generation,last_event_ms,last_trace)
 SELECT r.org_id,r.project_id,r.warehouse_id,r.sku_id,COALESCE((SELECT g.generation FROM stock_reservation_guard g WHERE r.org_id=g.org_id AND r.project_id=g.project_id AND r.warehouse_id=g.warehouse_id AND r.sku_id=g.sku_id),0)+1,NEW.occurred_ms,NEW.trace FROM stock_reservation_request r WHERE r.id=NEW.reservation_id
 ON CONFLICT(org_id,project_id,warehouse_id,sku_id) DO UPDATE SET generation=excluded.generation,last_event_ms=excluded.last_event_ms,last_trace=excluded.last_trace; END;
CREATE TRIGGER r17_event BEFORE INSERT ON stock_reservation_event WHEN NOT EXISTS(SELECT 1 FROM stock_reservation_request r JOIN doc_header h ON h.id=r.sale_id AND h.org_id=r.org_id AND h.project_id=r.project_id WHERE r.id=NEW.reservation_id AND r.created_ms<=NEW.occurred_ms
 AND ((NEW.operation='REQUESTED' AND NEW.trace=r.request_trace AND NEW.occurred_ms=r.created_ms AND NEW.actor_id=r.requester_id)
 OR (NEW.version=2 AND EXISTS(SELECT 1 FROM stock_reservation_event prev WHERE prev.reservation_id=r.id AND prev.version=1 AND prev.operation='REQUESTED' AND prev.occurred_ms<=NEW.occurred_ms)
 AND ((NEW.operation='CANCELLED' AND NEW.actor_id=r.requester_id AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='SALESPERSON'
 JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='stock.reservation.cancel'
 JOIN project_member pm ON pm.org_id=u.org_id AND pm.user_id=u.id AND pm.role_code=ur.role_code AND pm.project_id=r.project_id
 JOIN warehouse_member wm ON wm.org_id=u.org_id AND wm.user_id=u.id AND wm.role_code=ur.role_code AND wm.warehouse_id=r.warehouse_id
 WHERE u.org_id=r.org_id AND u.id=NEW.actor_id AND u.enabled=1))
 OR (NEW.actor_id<>r.requester_id AND NEW.actor_id<>h.maker_id AND NEW.actor_id<>h.approver_id AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='WAREHOUSE'
 JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='stock.reservation.confirm'
 JOIN project_member pm ON pm.org_id=u.org_id AND pm.user_id=u.id AND pm.role_code=ur.role_code AND pm.project_id=r.project_id
 JOIN warehouse_member wm ON wm.org_id=u.org_id AND wm.user_id=u.id AND wm.role_code=ur.role_code AND wm.warehouse_id=r.warehouse_id
 WHERE u.org_id=r.org_id AND u.id=NEW.actor_id AND u.enabled=1) AND (NEW.operation='REJECTED' OR (NEW.operation='CONFIRMED' AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='SALESPERSON'
 JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='stock.reservation.request'
 JOIN project_member pm ON pm.org_id=u.org_id AND pm.user_id=u.id AND pm.role_code=ur.role_code AND pm.project_id=r.project_id
 JOIN warehouse_member wm ON wm.org_id=u.org_id AND wm.user_id=u.id AND wm.role_code=ur.role_code AND wm.warehouse_id=r.warehouse_id
 WHERE u.org_id=r.org_id AND u.id=r.requester_id AND u.enabled=1) AND EXISTS(SELECT 1 FROM sales_order s JOIN doc_header h ON h.org_id=s.org_id AND h.project_id=s.project_id AND h.id=s.id AND h.maker_id=s.maker_id AND h.doc_type='SALES_ORDER' AND h.status='APPROVED'
 JOIN sales_order_event e ON e.org_id=h.org_id AND e.project_id=h.project_id AND e.header_id=h.id AND e.header_version=h.version AND e.actor_id=h.approver_id AND e.operation='APPROVE' AND e.after_state='APPROVED'
 JOIN sales_order_command cmd ON cmd.org_id=e.org_id AND cmd.project_id=e.project_id AND cmd.header_id=e.header_id AND cmd.header_version=e.header_version AND cmd.actor_id=e.actor_id AND cmd.operation=e.operation
 JOIN sales_order_revision v ON v.org_id=e.org_id AND v.project_id=e.project_id AND v.header_id=e.header_id AND v.content_version=e.content_version
 JOIN sales_order_revision_line l ON l.org_id=v.org_id AND l.project_id=v.project_id AND l.header_id=v.header_id AND l.content_version=v.content_version AND l.customer_id=v.customer_id
 JOIN warehouse_profile wh ON wh.org_id=s.org_id AND wh.warehouse_id=v.warehouse_id JOIN project_warehouse pw ON pw.org_id=s.org_id AND pw.project_id=s.project_id AND pw.warehouse_id=wh.warehouse_id
 JOIN stock_reservation_policy_decision d ON d.id=r.policy_decision_id JOIN stock_reservation_policy_request p ON p.id=d.request_id
 WHERE s.org_id=r.org_id AND s.project_id=r.project_id AND s.id=r.sale_id AND e.header_version=r.sale_approval_version AND e.content_version=r.sale_content_version AND l.line_id=r.sale_line_id AND l.sku_id=r.sku_id AND l.base_unit_id=r.base_unit_id AND l.base_unit_version=1 AND v.customer_id=r.customer_id AND v.warehouse_id=r.warehouse_id AND r.requested_qty_e3<=l.base_qty_e3 AND h.approver_id<>s.maker_id AND e.occurred_ms<=NEW.occurred_ms
 AND p.state='ACTIVE' AND d.operation='APPROVED' AND d.decided_ms<=NEW.occurred_ms AND d.result_version=(SELECT COALESCE(MAX(d.result_version),0) FROM stock_reservation_policy_decision d WHERE p.org_id=d.org_id AND p.project_id=d.project_id AND p.customer_id=d.customer_id AND p.sku_id=d.sku_id) AND d.result_version=r.policy_version AND p.org_id=r.org_id AND p.project_id=r.project_id AND p.customer_id=r.customer_id AND p.sku_id=r.sku_id AND EXISTS(SELECT 1 FROM project_profile pp JOIN project_customer pc ON pc.org_id=pp.org_id AND pc.project_id=pp.project_id
 JOIN customer c ON c.org_id=pc.org_id AND c.id=pc.customer_id JOIN project_sku ps ON ps.org_id=pp.org_id AND ps.project_id=pp.project_id JOIN sku sk ON sk.org_id=ps.org_id AND sk.id=ps.sku_id
 WHERE pp.org_id=p.org_id AND pp.project_id=p.project_id AND c.id=p.customer_id AND sk.id=p.sku_id AND pp.kind='BUSINESS'
 AND pp.version=p.project_version AND pc.version=p.customer_link_version AND c.version=p.customer_version AND sk.version=p.sku_version AND ps.version=p.sku_link_version
 AND (p.state='DISABLED' OR (pp.status='ACTIVE' AND pc.status='ACTIVE' AND ps.status='ACTIVE' AND sk.status='ACTIVE' AND c.status='ACTIVE'
 AND pp.valid_from<=strftime('%Y-%m-%d',NEW.occurred_ms/1000,'unixepoch','+8 hours') AND pc.valid_from<=strftime('%Y-%m-%d',NEW.occurred_ms/1000,'unixepoch','+8 hours') AND ps.valid_from<=strftime('%Y-%m-%d',NEW.occurred_ms/1000,'unixepoch','+8 hours') AND p.valid_until_exclusive>strftime('%Y-%m-%d',NEW.occurred_ms/1000,'unixepoch','+8 hours')
 AND (pp.valid_until_exclusive IS NULL OR pp.valid_until_exclusive>=p.valid_until_exclusive) AND (pc.valid_until_exclusive IS NULL OR pc.valid_until_exclusive>=p.valid_until_exclusive) AND (ps.valid_until_exclusive IS NULL OR ps.valid_until_exclusive>=p.valid_until_exclusive))))
 AND v.planned_delivery_date>=strftime('%Y-%m-%d',NEW.occurred_ms/1000,'unixepoch','+8 hours') AND v.planned_delivery_date<p.valid_until_exclusive AND wh.status='ACTIVE' AND pw.status='ACTIVE' AND wh.valid_from<=strftime('%Y-%m-%d',NEW.occurred_ms/1000,'unixepoch','+8 hours') AND pw.valid_from<=strftime('%Y-%m-%d',NEW.occurred_ms/1000,'unixepoch','+8 hours') AND (wh.valid_until_exclusive IS NULL OR wh.valid_until_exclusive>v.planned_delivery_date) AND (pw.valid_until_exclusive IS NULL OR pw.valid_until_exclusive>v.planned_delivery_date)) AND EXISTS(SELECT 1 FROM sales_order_revision v JOIN sales_order_revision_line sl ON sl.org_id=v.org_id AND sl.project_id=v.project_id AND sl.header_id=v.header_id AND sl.content_version=v.content_version AND sl.line_id=r.sale_line_id JOIN stock_reservation_policy_decision d ON d.id=r.policy_decision_id JOIN stock_reservation_policy_request p ON p.id=d.request_id WHERE v.org_id=r.org_id AND v.project_id=r.project_id AND v.header_id=r.sale_id AND v.content_version=r.sale_content_version AND EXISTS(SELECT COUNT(*) FROM stock_reservation_allocation a WHERE a.reservation_id=r.id HAVING COUNT(*) BETWEEN 1 AND 200 AND MIN(position)=1 AND MAX(position)=COUNT(*) AND SUM(qty_e3)=r.requested_qty_e3) AND NOT EXISTS(SELECT 1 FROM stock_reservation_allocation a JOIN cost_layer l ON l.id=a.layer_id WHERE a.reservation_id=r.id AND a.qty_e3>l.qty_e3-COALESCE((SELECT SUM(b.qty_e3) FROM stock_reservation_allocation b WHERE b.layer_id=l.id AND EXISTS(SELECT 1 FROM stock_reservation_event ac WHERE ac.reservation_id=b.reservation_id AND ac.operation='CONFIRMED') AND NOT EXISTS(SELECT 1 FROM stock_reservation_event ter WHERE ter.reservation_id=b.reservation_id AND ter.version=3)),0)) AND r.requested_qty_e3<=sl.base_qty_e3-COALESCE((SELECT SUM(b.qty_e3) FROM stock_reservation_allocation b JOIN stock_reservation_request other ON other.id=b.reservation_id WHERE other.org_id=r.org_id AND other.project_id=r.project_id AND other.sale_id=r.sale_id AND other.sale_content_version=r.sale_content_version AND other.sale_line_id=r.sale_line_id AND EXISTS(SELECT 1 FROM stock_reservation_event ac WHERE ac.reservation_id=b.reservation_id AND ac.operation='CONFIRMED') AND NOT EXISTS(SELECT 1 FROM stock_reservation_event ter WHERE ter.reservation_id=b.reservation_id AND ter.version=3)),0)
 AND NOT EXISTS(SELECT 1 FROM stock_reservation_allocation a JOIN production_lot b ON b.org_id=r.org_id AND b.id=a.lot_id JOIN cost_layer cl ON cl.id=a.layer_id JOIN goods_receipt gr ON gr.id=cl.receipt_id WHERE a.reservation_id=r.id AND (b.expiry_exclusive<=v.planned_delivery_date OR (CAST(julianday(b.expiry_exclusive)-julianday(v.planned_delivery_date) AS INTEGER))<p.minimum_remaining_days OR gr.posted_ms>NEW.occurred_ms)) AND NEW.expires_ms=MIN(NEW.occurred_ms+p.max_hold_minutes*60000,CAST(strftime('%s',p.valid_until_exclusive,'-8 hours') AS INTEGER)*1000,CAST(strftime('%s',date(v.planned_delivery_date,'+1 day'),'-8 hours') AS INTEGER)*1000,(SELECT MIN(CAST(strftime('%s',lot.expiry_exclusive,'-8 hours') AS INTEGER)*1000) FROM stock_reservation_allocation a JOIN production_lot lot ON lot.org_id=r.org_id AND lot.id=a.lot_id WHERE a.reservation_id=r.id))))))))
 OR (NEW.version=3 AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='WAREHOUSE'
 JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='stock.reservation.release'
 JOIN project_member pm ON pm.org_id=u.org_id AND pm.user_id=u.id AND pm.role_code=ur.role_code AND pm.project_id=r.project_id
 JOIN warehouse_member wm ON wm.org_id=u.org_id AND wm.user_id=u.id AND wm.role_code=ur.role_code AND wm.warehouse_id=r.warehouse_id
 WHERE u.org_id=r.org_id AND u.id=NEW.actor_id AND u.enabled=1) AND EXISTS(SELECT 1 FROM stock_reservation_event prev WHERE prev.reservation_id=r.id AND prev.version=2 AND prev.operation='CONFIRMED' AND prev.occurred_ms<=NEW.occurred_ms AND (NEW.operation='RELEASED' OR (NEW.operation='EXPIRED' AND NEW.occurred_ms>=prev.expires_ms)))))) BEGIN SELECT RAISE(ABORT,'Stock reservation invariant'); END;
CREATE TRIGGER r17_guard_insert BEFORE INSERT ON stock_reservation_guard WHEN NOT EXISTS(SELECT 1 FROM stock_reservation_request r JOIN stock_reservation_event e ON e.reservation_id=r.id WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.warehouse_id=NEW.warehouse_id AND r.sku_id=NEW.sku_id AND e.operation IN ('CONFIRMED','RELEASED','EXPIRED') AND e.trace=NEW.last_trace AND e.occurred_ms=NEW.last_event_ms) OR NEW.generation<>(SELECT COUNT(*) FROM stock_reservation_request r JOIN stock_reservation_event e ON e.reservation_id=r.id WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.warehouse_id=NEW.warehouse_id AND r.sku_id=NEW.sku_id AND e.operation IN ('CONFIRMED','RELEASED','EXPIRED')) OR NEW.last_event_ms<>(SELECT MAX(e.occurred_ms) FROM stock_reservation_request r JOIN stock_reservation_event e ON e.reservation_id=r.id WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.warehouse_id=NEW.warehouse_id AND r.sku_id=NEW.sku_id AND e.operation IN ('CONFIRMED','RELEASED','EXPIRED')) OR EXISTS(SELECT 1 FROM stock_reservation_guard g WHERE g.org_id=NEW.org_id AND g.project_id=NEW.project_id AND g.warehouse_id=NEW.warehouse_id AND g.sku_id=NEW.sku_id AND (NEW.generation<>g.generation+1 OR NEW.last_event_ms<g.last_event_ms)) BEGIN SELECT RAISE(ABORT,'Stock reservation invariant'); END;
CREATE TRIGGER r17_guard_update BEFORE UPDATE ON stock_reservation_guard WHEN NOT EXISTS(SELECT 1 FROM stock_reservation_request r JOIN stock_reservation_event e ON e.reservation_id=r.id WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.warehouse_id=NEW.warehouse_id AND r.sku_id=NEW.sku_id AND e.operation IN ('CONFIRMED','RELEASED','EXPIRED') AND e.trace=NEW.last_trace AND e.occurred_ms=NEW.last_event_ms) OR NEW.generation<>(SELECT COUNT(*) FROM stock_reservation_request r JOIN stock_reservation_event e ON e.reservation_id=r.id WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.warehouse_id=NEW.warehouse_id AND r.sku_id=NEW.sku_id AND e.operation IN ('CONFIRMED','RELEASED','EXPIRED')) OR NEW.last_event_ms<>(SELECT MAX(e.occurred_ms) FROM stock_reservation_request r JOIN stock_reservation_event e ON e.reservation_id=r.id WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.warehouse_id=NEW.warehouse_id AND r.sku_id=NEW.sku_id AND e.operation IN ('CONFIRMED','RELEASED','EXPIRED')) OR NOT (NEW.org_id=OLD.org_id AND NEW.project_id=OLD.project_id AND NEW.warehouse_id=OLD.warehouse_id AND NEW.sku_id=OLD.sku_id) OR NEW.generation<>OLD.generation+1 OR NEW.last_event_ms<OLD.last_event_ms OR NEW.last_trace=OLD.last_trace BEGIN SELECT RAISE(ABORT,'Stock reservation invariant'); END;
CREATE TRIGGER r17_guard_delete BEFORE DELETE ON stock_reservation_guard WHEN TRUE BEGIN SELECT RAISE(ABORT,'Stock reservation invariant'); END;
CREATE TRIGGER r17_immut_0_update BEFORE UPDATE ON stock_reservation_policy_request WHEN TRUE BEGIN SELECT RAISE(ABORT,'Stock reservation invariant'); END;
CREATE TRIGGER r17_immut_0_delete BEFORE DELETE ON stock_reservation_policy_request WHEN TRUE BEGIN SELECT RAISE(ABORT,'Stock reservation invariant'); END;
CREATE TRIGGER r17_replace_0 BEFORE INSERT ON stock_reservation_policy_request WHEN EXISTS(SELECT 1 FROM stock_reservation_policy_request x WHERE x.id=NEW.id) OR EXISTS(SELECT 1 FROM stock_reservation_policy_request x WHERE x.org_id=NEW.org_id AND x.project_id=NEW.project_id AND x.customer_id=NEW.customer_id AND x.sku_id=NEW.sku_id AND x.id=NEW.id) OR EXISTS(SELECT 1 FROM stock_reservation_policy_request x WHERE x.id=NEW.id AND x.maker_id=NEW.maker_id AND x.trace=NEW.trace) BEGIN SELECT RAISE(ABORT,'Stock reservation invariant'); END;
CREATE TRIGGER r17_immut_1_update BEFORE UPDATE ON stock_reservation_policy_decision WHEN TRUE BEGIN SELECT RAISE(ABORT,'Stock reservation invariant'); END;
CREATE TRIGGER r17_immut_1_delete BEFORE DELETE ON stock_reservation_policy_decision WHEN TRUE BEGIN SELECT RAISE(ABORT,'Stock reservation invariant'); END;
CREATE TRIGGER r17_replace_1 BEFORE INSERT ON stock_reservation_policy_decision WHEN EXISTS(SELECT 1 FROM stock_reservation_policy_decision x WHERE x.id=NEW.id) OR EXISTS(SELECT 1 FROM stock_reservation_policy_decision x WHERE x.request_id=NEW.request_id) OR EXISTS(SELECT 1 FROM stock_reservation_policy_decision x WHERE x.org_id=NEW.org_id AND x.project_id=NEW.project_id AND x.customer_id=NEW.customer_id AND x.sku_id=NEW.sku_id AND x.result_version=NEW.result_version) OR EXISTS(SELECT 1 FROM stock_reservation_policy_decision x WHERE x.org_id=NEW.org_id AND x.project_id=NEW.project_id AND x.customer_id=NEW.customer_id AND x.sku_id=NEW.sku_id AND x.id=NEW.id AND x.result_version=NEW.result_version) BEGIN SELECT RAISE(ABORT,'Stock reservation invariant'); END;
CREATE TRIGGER r17_immut_2_update BEFORE UPDATE ON stock_reservation_policy_command WHEN TRUE BEGIN SELECT RAISE(ABORT,'Stock reservation invariant'); END;
CREATE TRIGGER r17_immut_2_delete BEFORE DELETE ON stock_reservation_policy_command WHEN TRUE BEGIN SELECT RAISE(ABORT,'Stock reservation invariant'); END;
CREATE TRIGGER r17_replace_2 BEFORE INSERT ON stock_reservation_policy_command WHEN EXISTS(SELECT 1 FROM stock_reservation_policy_command x WHERE x.org_id=NEW.org_id AND x.project_id=NEW.project_id AND x.actor_id=NEW.actor_id AND x.operation=NEW.operation AND x.idem_key=NEW.idem_key) OR EXISTS(SELECT 1 FROM stock_reservation_policy_command x WHERE x.trace=NEW.trace) OR EXISTS(SELECT 1 FROM stock_reservation_policy_command x WHERE x.request_id=NEW.request_id AND x.actor_id=NEW.actor_id AND x.trace=NEW.trace) OR EXISTS(SELECT 1 FROM stock_reservation_policy_command x WHERE x.request_id=NEW.request_id AND x.operation=NEW.operation) BEGIN SELECT RAISE(ABORT,'Stock reservation invariant'); END;
CREATE TRIGGER r17_immut_3_update BEFORE UPDATE ON stock_reservation_request WHEN TRUE BEGIN SELECT RAISE(ABORT,'Stock reservation invariant'); END;
CREATE TRIGGER r17_immut_3_delete BEFORE DELETE ON stock_reservation_request WHEN TRUE BEGIN SELECT RAISE(ABORT,'Stock reservation invariant'); END;
CREATE TRIGGER r17_replace_3 BEFORE INSERT ON stock_reservation_request WHEN EXISTS(SELECT 1 FROM stock_reservation_request x WHERE x.id=NEW.id) OR EXISTS(SELECT 1 FROM stock_reservation_request x WHERE x.org_id=NEW.org_id AND x.project_id=NEW.project_id AND x.warehouse_id=NEW.warehouse_id AND x.id=NEW.id) BEGIN SELECT RAISE(ABORT,'Stock reservation invariant'); END;
CREATE TRIGGER r17_immut_4_update BEFORE UPDATE ON stock_reservation_event WHEN TRUE BEGIN SELECT RAISE(ABORT,'Stock reservation invariant'); END;
CREATE TRIGGER r17_immut_4_delete BEFORE DELETE ON stock_reservation_event WHEN TRUE BEGIN SELECT RAISE(ABORT,'Stock reservation invariant'); END;
CREATE TRIGGER r17_replace_4 BEFORE INSERT ON stock_reservation_event WHEN EXISTS(SELECT 1 FROM stock_reservation_event x WHERE x.reservation_id=NEW.reservation_id AND x.version=NEW.version) OR EXISTS(SELECT 1 FROM stock_reservation_event x WHERE x.trace=NEW.trace) OR EXISTS(SELECT 1 FROM stock_reservation_event x WHERE x.reservation_id=NEW.reservation_id AND x.actor_id=NEW.actor_id AND x.trace=NEW.trace) OR EXISTS(SELECT 1 FROM stock_reservation_event x WHERE x.reservation_id=NEW.reservation_id AND x.version=NEW.version AND x.operation=NEW.operation) BEGIN SELECT RAISE(ABORT,'Stock reservation invariant'); END;
CREATE TRIGGER r17_immut_5_update BEFORE UPDATE ON stock_reservation_command WHEN TRUE BEGIN SELECT RAISE(ABORT,'Stock reservation invariant'); END;
CREATE TRIGGER r17_immut_5_delete BEFORE DELETE ON stock_reservation_command WHEN TRUE BEGIN SELECT RAISE(ABORT,'Stock reservation invariant'); END;
CREATE TRIGGER r17_replace_5 BEFORE INSERT ON stock_reservation_command WHEN EXISTS(SELECT 1 FROM stock_reservation_command x WHERE x.org_id=NEW.org_id AND x.project_id=NEW.project_id AND x.warehouse_id=NEW.warehouse_id AND x.actor_id=NEW.actor_id AND x.operation=NEW.operation AND x.idem_key=NEW.idem_key) OR EXISTS(SELECT 1 FROM stock_reservation_command x WHERE x.reservation_id=NEW.reservation_id AND x.version=NEW.version) OR EXISTS(SELECT 1 FROM stock_reservation_command x WHERE x.reservation_id=NEW.reservation_id AND x.version=NEW.version AND x.actor_id=NEW.actor_id AND x.operation=NEW.operation AND x.trace=NEW.trace) BEGIN SELECT RAISE(ABORT,'Stock reservation invariant'); END;
CREATE TRIGGER r17_immut_6_update BEFORE UPDATE ON stock_reservation_allocation WHEN TRUE BEGIN SELECT RAISE(ABORT,'Stock reservation invariant'); END;
CREATE TRIGGER r17_immut_6_delete BEFORE DELETE ON stock_reservation_allocation WHEN TRUE BEGIN SELECT RAISE(ABORT,'Stock reservation invariant'); END;
CREATE TRIGGER r17_replace_6 BEFORE INSERT ON stock_reservation_allocation WHEN EXISTS(SELECT 1 FROM stock_reservation_allocation x WHERE x.reservation_id=NEW.reservation_id AND x.position=NEW.position) OR EXISTS(SELECT 1 FROM stock_reservation_allocation x WHERE x.reservation_id=NEW.reservation_id AND x.layer_id=NEW.layer_id) BEGIN SELECT RAISE(ABORT,'Stock reservation invariant'); END;
COMMIT;
