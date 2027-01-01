-- C-B2: actual already-signed physical returns and separately evidenced value correction.
PRAGMA recursive_triggers=ON;
BEGIN;

CREATE TABLE signed_return_guard (
 signature_id TEXT NOT NULL CHECK(length(signature_id)=36 AND instr(signature_id,char(0))=0 AND substr(signature_id,9,1)='-' AND substr(signature_id,14,1)='-' AND substr(signature_id,19,1)='-' AND substr(signature_id,24,1)='-' AND length(replace(signature_id,'-',''))=32 AND replace(signature_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 generation BIGINT NOT NULL CHECK(typeof(generation)='integer' AND generation>=0),
 last_ms BIGINT NOT NULL CHECK(typeof(last_ms)='integer' AND last_ms>=946656000000 AND last_ms<=253402185599999),
 PRIMARY KEY(signature_id),
 FOREIGN KEY(signature_id) REFERENCES delivery_signature_posting(request_id)
);

CREATE TABLE signed_return_request (
 id TEXT NOT NULL CHECK(length(id)=36 AND instr(id,char(0))=0 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
 org_id TEXT NOT NULL CHECK(length(org_id)=36 AND instr(org_id,char(0))=0 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 project_id TEXT NOT NULL CHECK(length(project_id)=36 AND instr(project_id,char(0))=0 AND substr(project_id,9,1)='-' AND substr(project_id,14,1)='-' AND substr(project_id,19,1)='-' AND substr(project_id,24,1)='-' AND length(replace(project_id,'-',''))=32 AND replace(project_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 warehouse_id TEXT NOT NULL CHECK(length(warehouse_id)=36 AND instr(warehouse_id,char(0))=0 AND substr(warehouse_id,9,1)='-' AND substr(warehouse_id,14,1)='-' AND substr(warehouse_id,19,1)='-' AND substr(warehouse_id,24,1)='-' AND length(replace(warehouse_id,'-',''))=32 AND replace(warehouse_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 signature_id TEXT NOT NULL CHECK(length(signature_id)=36 AND instr(signature_id,char(0))=0 AND substr(signature_id,9,1)='-' AND substr(signature_id,14,1)='-' AND substr(signature_id,19,1)='-' AND substr(signature_id,24,1)='-' AND length(replace(signature_id,'-',''))=32 AND replace(signature_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 original_posting_id TEXT NOT NULL CHECK(length(original_posting_id)=36 AND instr(original_posting_id,char(0))=0 AND substr(original_posting_id,9,1)='-' AND substr(original_posting_id,14,1)='-' AND substr(original_posting_id,19,1)='-' AND substr(original_posting_id,24,1)='-' AND length(replace(original_posting_id,'-',''))=32 AND replace(original_posting_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 customer_id TEXT NOT NULL CHECK(length(customer_id)=36 AND instr(customer_id,char(0))=0 AND substr(customer_id,9,1)='-' AND substr(customer_id,14,1)='-' AND substr(customer_id,19,1)='-' AND substr(customer_id,24,1)='-' AND length(replace(customer_id,'-',''))=32 AND replace(customer_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 sku_id TEXT NOT NULL CHECK(length(sku_id)=36 AND instr(sku_id,char(0))=0 AND substr(sku_id,9,1)='-' AND substr(sku_id,14,1)='-' AND substr(sku_id,19,1)='-' AND substr(sku_id,24,1)='-' AND length(replace(sku_id,'-',''))=32 AND replace(sku_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 sale_line_id TEXT NOT NULL CHECK(length(sale_line_id)=36 AND instr(sale_line_id,char(0))=0 AND substr(sale_line_id,9,1)='-' AND substr(sale_line_id,14,1)='-' AND substr(sale_line_id,19,1)='-' AND substr(sale_line_id,24,1)='-' AND length(replace(sale_line_id,'-',''))=32 AND replace(sale_line_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 maker_id TEXT NOT NULL CHECK(length(maker_id)=36 AND instr(maker_id,char(0))=0 AND substr(maker_id,9,1)='-' AND substr(maker_id,14,1)='-' AND substr(maker_id,19,1)='-' AND substr(maker_id,24,1)='-' AND length(replace(maker_id,'-',''))=32 AND replace(maker_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 trace TEXT NOT NULL CHECK(length(trace)=36 AND instr(trace,char(0))=0 AND substr(trace,9,1)='-' AND substr(trace,14,1)='-' AND substr(trace,19,1)='-' AND substr(trace,24,1)='-' AND length(replace(trace,'-',''))=32 AND replace(trace,'-','') NOT GLOB '*[^0-9a-f]*'),
 request_version BIGINT NOT NULL DEFAULT 1 CHECK(typeof(request_version)='integer' AND request_version=1),
 kind TEXT NOT NULL CHECK(kind IN ('PHYSICAL_RETURN','VALUE_CORRECTION')),
 expected_version BIGINT NOT NULL CHECK(typeof(expected_version)='integer' AND expected_version>=0),
 actual_date TEXT NOT NULL CHECK(length(actual_date)=10 AND date(actual_date,'+0 days') IS NOT NULL AND actual_date=date(actual_date,'+0 days')),
 proof_reference TEXT NOT NULL,
 line_count BIGINT NOT NULL CHECK(typeof(line_count)='integer' AND line_count BETWEEN 0 AND 200),
 created_ms BIGINT NOT NULL CHECK(typeof(created_ms)='integer' AND created_ms>=946656000000 AND created_ms<=253402185599999),
 PRIMARY KEY(id),
 UNIQUE(trace),
 UNIQUE(id,signature_id),
 FOREIGN KEY(signature_id) REFERENCES delivery_signature_posting(request_id),
 FOREIGN KEY(org_id,project_id,warehouse_id,signature_id) REFERENCES delivery_signature_request(org_id,project_id,warehouse_id,id),
 CHECK((kind='PHYSICAL_RETURN' AND line_count>0) OR (kind='VALUE_CORRECTION' AND line_count=0)),
 FOREIGN KEY(id,request_version) REFERENCES signed_return_event(request_id,version) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE signed_return_request_line (
 request_id TEXT NOT NULL CHECK(length(request_id)=36 AND instr(request_id,char(0))=0 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 signature_id TEXT NOT NULL CHECK(length(signature_id)=36 AND instr(signature_id,char(0))=0 AND substr(signature_id,9,1)='-' AND substr(signature_id,14,1)='-' AND substr(signature_id,19,1)='-' AND substr(signature_id,24,1)='-' AND length(replace(signature_id,'-',''))=32 AND replace(signature_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 transit_line_id TEXT NOT NULL CHECK(length(transit_line_id)=36 AND instr(transit_line_id,char(0))=0 AND substr(transit_line_id,9,1)='-' AND substr(transit_line_id,14,1)='-' AND substr(transit_line_id,19,1)='-' AND substr(transit_line_id,24,1)='-' AND length(replace(transit_line_id,'-',''))=32 AND replace(transit_line_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 lot_id TEXT NOT NULL CHECK(length(lot_id)=36 AND instr(lot_id,char(0))=0 AND substr(lot_id,9,1)='-' AND substr(lot_id,14,1)='-' AND substr(lot_id,19,1)='-' AND substr(lot_id,24,1)='-' AND length(replace(lot_id,'-',''))=32 AND replace(lot_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 qty_e3 BIGINT NOT NULL CHECK(typeof(qty_e3)='integer' AND qty_e3>0),
 PRIMARY KEY(request_id,transit_line_id),
 FOREIGN KEY(request_id,signature_id) REFERENCES signed_return_request(id,signature_id),
 FOREIGN KEY(signature_id,transit_line_id) REFERENCES delivery_signature_post_line(request_id,transit_line_id)
);

CREATE TABLE signed_return_event (
 request_id TEXT NOT NULL CHECK(length(request_id)=36 AND instr(request_id,char(0))=0 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 actor_id TEXT NOT NULL CHECK(length(actor_id)=36 AND instr(actor_id,char(0))=0 AND substr(actor_id,9,1)='-' AND substr(actor_id,14,1)='-' AND substr(actor_id,19,1)='-' AND substr(actor_id,24,1)='-' AND length(replace(actor_id,'-',''))=32 AND replace(actor_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 trace TEXT NOT NULL CHECK(length(trace)=36 AND instr(trace,char(0))=0 AND substr(trace,9,1)='-' AND substr(trace,14,1)='-' AND substr(trace,19,1)='-' AND substr(trace,24,1)='-' AND length(replace(trace,'-',''))=32 AND replace(trace,'-','') NOT GLOB '*[^0-9a-f]*'),
 operation TEXT NOT NULL CHECK(operation IN ('REQUESTED','APPROVED','REJECTED','CANCELLED','VOIDED','POSTED')),
 version BIGINT NOT NULL CHECK(typeof(version)='integer' AND version BETWEEN 1 AND 3),
 occurred_ms BIGINT NOT NULL CHECK(typeof(occurred_ms)='integer' AND occurred_ms>=946656000000 AND occurred_ms<=253402185599999),
 business_day TEXT NOT NULL CHECK(length(business_day)=10 AND date(business_day,'+0 days') IS NOT NULL AND business_day=date(business_day,'+0 days')),
 reason TEXT CHECK(reason IN ('PROOF_NOT_CONFIRMED','QUANTITY_DISAGREEMENT','QUALITY_EXCEPTION','STALE_SOURCE','OTHER_REVIEW')),
 PRIMARY KEY(request_id,version),
 UNIQUE(trace),
 UNIQUE(request_id,version,actor_id,operation,trace),
 FOREIGN KEY(request_id) REFERENCES signed_return_request(id),
 FOREIGN KEY(request_id,version) REFERENCES signed_return_command(request_id,version) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE signed_return_command (
 request_id TEXT NOT NULL CHECK(length(request_id)=36 AND instr(request_id,char(0))=0 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 org_id TEXT NOT NULL CHECK(length(org_id)=36 AND instr(org_id,char(0))=0 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 project_id TEXT NOT NULL CHECK(length(project_id)=36 AND instr(project_id,char(0))=0 AND substr(project_id,9,1)='-' AND substr(project_id,14,1)='-' AND substr(project_id,19,1)='-' AND substr(project_id,24,1)='-' AND length(replace(project_id,'-',''))=32 AND replace(project_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 warehouse_id TEXT NOT NULL CHECK(length(warehouse_id)=36 AND instr(warehouse_id,char(0))=0 AND substr(warehouse_id,9,1)='-' AND substr(warehouse_id,14,1)='-' AND substr(warehouse_id,19,1)='-' AND substr(warehouse_id,24,1)='-' AND length(replace(warehouse_id,'-',''))=32 AND replace(warehouse_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 actor_id TEXT NOT NULL CHECK(length(actor_id)=36 AND instr(actor_id,char(0))=0 AND substr(actor_id,9,1)='-' AND substr(actor_id,14,1)='-' AND substr(actor_id,19,1)='-' AND substr(actor_id,24,1)='-' AND length(replace(actor_id,'-',''))=32 AND replace(actor_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 trace TEXT NOT NULL CHECK(length(trace)=36 AND instr(trace,char(0))=0 AND substr(trace,9,1)='-' AND substr(trace,14,1)='-' AND substr(trace,19,1)='-' AND substr(trace,24,1)='-' AND length(replace(trace,'-',''))=32 AND replace(trace,'-','') NOT GLOB '*[^0-9a-f]*'),
 operation TEXT NOT NULL CHECK(operation IN ('REQUESTED','APPROVED','REJECTED','CANCELLED','VOIDED','POSTED')),
 version BIGINT NOT NULL CHECK(typeof(version)='integer' AND version BETWEEN 1 AND 3),
 idem_key TEXT NOT NULL CHECK(length(idem_key) BETWEEN 1 AND 128 AND instr(idem_key,char(0))=0 AND substr(idem_key,1,1) GLOB '[A-Za-z0-9]' AND idem_key NOT GLOB '*[^A-Za-z0-9_.:-]*'),
 request_hash TEXT NOT NULL CHECK(length(request_hash)=64 AND instr(request_hash,char(0))=0 AND request_hash NOT GLOB '*[^0-9a-f]*'),
 PRIMARY KEY(request_id,version),
 UNIQUE(trace),
 UNIQUE(org_id,project_id,warehouse_id,actor_id,operation,idem_key),
 FOREIGN KEY(request_id,version,actor_id,operation,trace) REFERENCES signed_return_event(request_id,version,actor_id,operation,trace)
);

CREATE TABLE signed_return_posting (
 request_id TEXT NOT NULL CHECK(length(request_id)=36 AND instr(request_id,char(0))=0 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 org_id TEXT NOT NULL CHECK(length(org_id)=36 AND instr(org_id,char(0))=0 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 project_id TEXT NOT NULL CHECK(length(project_id)=36 AND instr(project_id,char(0))=0 AND substr(project_id,9,1)='-' AND substr(project_id,14,1)='-' AND substr(project_id,19,1)='-' AND substr(project_id,24,1)='-' AND length(replace(project_id,'-',''))=32 AND replace(project_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 warehouse_id TEXT NOT NULL CHECK(length(warehouse_id)=36 AND instr(warehouse_id,char(0))=0 AND substr(warehouse_id,9,1)='-' AND substr(warehouse_id,14,1)='-' AND substr(warehouse_id,19,1)='-' AND substr(warehouse_id,24,1)='-' AND length(replace(warehouse_id,'-',''))=32 AND replace(warehouse_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 signature_id TEXT NOT NULL CHECK(length(signature_id)=36 AND instr(signature_id,char(0))=0 AND substr(signature_id,9,1)='-' AND substr(signature_id,14,1)='-' AND substr(signature_id,19,1)='-' AND substr(signature_id,24,1)='-' AND length(replace(signature_id,'-',''))=32 AND replace(signature_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 posting_id TEXT NOT NULL CHECK(length(posting_id)=36 AND instr(posting_id,char(0))=0 AND substr(posting_id,9,1)='-' AND substr(posting_id,14,1)='-' AND substr(posting_id,19,1)='-' AND substr(posting_id,24,1)='-' AND length(replace(posting_id,'-',''))=32 AND replace(posting_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 source_line_id TEXT NOT NULL CHECK(length(source_line_id)=36 AND instr(source_line_id,char(0))=0 AND substr(source_line_id,9,1)='-' AND substr(source_line_id,14,1)='-' AND substr(source_line_id,19,1)='-' AND substr(source_line_id,24,1)='-' AND length(replace(source_line_id,'-',''))=32 AND replace(source_line_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 actor_id TEXT NOT NULL CHECK(length(actor_id)=36 AND instr(actor_id,char(0))=0 AND substr(actor_id,9,1)='-' AND substr(actor_id,14,1)='-' AND substr(actor_id,19,1)='-' AND substr(actor_id,24,1)='-' AND length(replace(actor_id,'-',''))=32 AND replace(actor_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 trace TEXT NOT NULL CHECK(length(trace)=36 AND instr(trace,char(0))=0 AND substr(trace,9,1)='-' AND substr(trace,14,1)='-' AND substr(trace,19,1)='-' AND substr(trace,24,1)='-' AND length(replace(trace,'-',''))=32 AND replace(trace,'-','') NOT GLOB '*[^0-9a-f]*'),
 kind TEXT NOT NULL CHECK(kind IN ('PHYSICAL_RETURN','VALUE_CORRECTION')),
 proof_reference TEXT NOT NULL,
 prior_correction_id TEXT REFERENCES signed_return_posting(request_id),
 version BIGINT NOT NULL CHECK(typeof(version)='integer' AND version>0),
 qty_e3 BIGINT NOT NULL CHECK(typeof(qty_e3)='integer' AND qty_e3>=0),
 gross_cents BIGINT NOT NULL CHECK(typeof(gross_cents)='integer' AND gross_cents>=0),
 net_cents BIGINT NOT NULL CHECK(typeof(net_cents)='integer' AND net_cents>=0),
 tax_cents BIGINT NOT NULL CHECK(typeof(tax_cents)='integer' AND tax_cents>=0),
 cost_cents BIGINT NOT NULL CHECK(typeof(cost_cents)='integer' AND cost_cents>=0),
 business_day TEXT NOT NULL CHECK(length(business_day)=10 AND date(business_day,'+0 days') IS NOT NULL AND business_day=date(business_day,'+0 days')),
 occurred_ms BIGINT NOT NULL CHECK(typeof(occurred_ms)='integer' AND occurred_ms>=946656000000 AND occurred_ms<=253402185599999),
 PRIMARY KEY(request_id),
 UNIQUE(posting_id),
 UNIQUE(source_line_id),
 UNIQUE(trace),
 UNIQUE(signature_id,version),
 UNIQUE(signature_id,proof_reference),
 FOREIGN KEY(request_id,signature_id) REFERENCES signed_return_request(id,signature_id),
 FOREIGN KEY(posting_id) REFERENCES posting_event(id) DEFERRABLE INITIALLY DEFERRED,
 CHECK(tax_cents=gross_cents-net_cents),
 CHECK((kind='PHYSICAL_RETURN' AND qty_e3>0) OR (kind='VALUE_CORRECTION' AND qty_e3=0 AND gross_cents>0 AND cost_cents=0))
);

CREATE TABLE signed_return_post_line (
 returned_layer_id TEXT NOT NULL CHECK(length(returned_layer_id)=36 AND instr(returned_layer_id,char(0))=0 AND substr(returned_layer_id,9,1)='-' AND substr(returned_layer_id,14,1)='-' AND substr(returned_layer_id,19,1)='-' AND substr(returned_layer_id,24,1)='-' AND length(replace(returned_layer_id,'-',''))=32 AND replace(returned_layer_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 request_id TEXT NOT NULL CHECK(length(request_id)=36 AND instr(request_id,char(0))=0 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 signature_id TEXT NOT NULL CHECK(length(signature_id)=36 AND instr(signature_id,char(0))=0 AND substr(signature_id,9,1)='-' AND substr(signature_id,14,1)='-' AND substr(signature_id,19,1)='-' AND substr(signature_id,24,1)='-' AND length(replace(signature_id,'-',''))=32 AND replace(signature_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 transit_line_id TEXT NOT NULL CHECK(length(transit_line_id)=36 AND instr(transit_line_id,char(0))=0 AND substr(transit_line_id,9,1)='-' AND substr(transit_line_id,14,1)='-' AND substr(transit_line_id,19,1)='-' AND substr(transit_line_id,24,1)='-' AND length(replace(transit_line_id,'-',''))=32 AND replace(transit_line_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 lot_id TEXT NOT NULL CHECK(length(lot_id)=36 AND instr(lot_id,char(0))=0 AND substr(lot_id,9,1)='-' AND substr(lot_id,14,1)='-' AND substr(lot_id,19,1)='-' AND substr(lot_id,24,1)='-' AND length(replace(lot_id,'-',''))=32 AND replace(lot_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 before_qty BIGINT NOT NULL CHECK(typeof(before_qty)='integer' AND before_qty>=0),
 qty_e3 BIGINT NOT NULL CHECK(typeof(qty_e3)='integer' AND qty_e3>0),
 after_qty BIGINT NOT NULL CHECK(typeof(after_qty)='integer' AND after_qty>0),
 before_cost BIGINT NOT NULL CHECK(typeof(before_cost)='integer' AND before_cost>=0),
 after_cost BIGINT NOT NULL CHECK(typeof(after_cost)='integer' AND after_cost>=0),
 cost_cents BIGINT NOT NULL CHECK(typeof(cost_cents)='integer' AND cost_cents>=0),
 bucket TEXT NOT NULL CHECK(bucket='QUARANTINE'),
 PRIMARY KEY(returned_layer_id),
 UNIQUE(request_id,transit_line_id),
 UNIQUE(signature_id,transit_line_id,before_qty),
 FOREIGN KEY(request_id) REFERENCES signed_return_posting(request_id),
 FOREIGN KEY(request_id,transit_line_id) REFERENCES signed_return_request_line(request_id,transit_line_id),
 CHECK(qty_e3=after_qty-before_qty AND cost_cents=after_cost-before_cost)
);

CREATE TABLE receivable_adjustment (
 request_id TEXT NOT NULL CHECK(length(request_id)=36 AND instr(request_id,char(0))=0 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 receivable_id TEXT NOT NULL CHECK(length(receivable_id)=36 AND instr(receivable_id,char(0))=0 AND substr(receivable_id,9,1)='-' AND substr(receivable_id,14,1)='-' AND substr(receivable_id,19,1)='-' AND substr(receivable_id,24,1)='-' AND length(replace(receivable_id,'-',''))=32 AND replace(receivable_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 org_id TEXT NOT NULL CHECK(length(org_id)=36 AND instr(org_id,char(0))=0 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 project_id TEXT NOT NULL CHECK(length(project_id)=36 AND instr(project_id,char(0))=0 AND substr(project_id,9,1)='-' AND substr(project_id,14,1)='-' AND substr(project_id,19,1)='-' AND substr(project_id,24,1)='-' AND length(replace(project_id,'-',''))=32 AND replace(project_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 customer_id TEXT NOT NULL CHECK(length(customer_id)=36 AND instr(customer_id,char(0))=0 AND substr(customer_id,9,1)='-' AND substr(customer_id,14,1)='-' AND substr(customer_id,19,1)='-' AND substr(customer_id,24,1)='-' AND length(replace(customer_id,'-',''))=32 AND replace(customer_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 credit_cents BIGINT NOT NULL CHECK(typeof(credit_cents)='integer' AND credit_cents>0),
 PRIMARY KEY(request_id),
 FOREIGN KEY(request_id) REFERENCES signed_return_posting(request_id),
 FOREIGN KEY(receivable_id) REFERENCES receivable_open_item(id)
);

CREATE INDEX s21_request_scope ON signed_return_request(org_id,project_id,warehouse_id,id); CREATE INDEX s21_request_source ON signed_return_request(signature_id,id); CREATE INDEX s21_adjust_ar ON receivable_adjustment(receivable_id,request_id);

CREATE TRIGGER c21_signed_return_request_update BEFORE UPDATE ON signed_return_request WHEN TRUE BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: c21_signed_return_request_update');
END;

CREATE TRIGGER c21_signed_return_request_delete BEFORE DELETE ON signed_return_request WHEN TRUE BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: c21_signed_return_request_delete');
END;

CREATE TRIGGER c21_signed_return_request_replace BEFORE INSERT ON signed_return_request WHEN EXISTS(SELECT 1 FROM signed_return_request x WHERE x.id=NEW.id OR x.trace=NEW.trace) BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: c21_signed_return_request_replace');
END;

CREATE TRIGGER c21_signed_return_request_line_update BEFORE UPDATE ON signed_return_request_line WHEN TRUE BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: c21_signed_return_request_line_update');
END;

CREATE TRIGGER c21_signed_return_request_line_delete BEFORE DELETE ON signed_return_request_line WHEN TRUE BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: c21_signed_return_request_line_delete');
END;

CREATE TRIGGER c21_signed_return_request_line_replace BEFORE INSERT ON signed_return_request_line WHEN EXISTS(SELECT 1 FROM signed_return_request_line x WHERE x.request_id=NEW.request_id AND x.transit_line_id=NEW.transit_line_id) BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: c21_signed_return_request_line_replace');
END;

CREATE TRIGGER c21_signed_return_event_update BEFORE UPDATE ON signed_return_event WHEN TRUE BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: c21_signed_return_event_update');
END;

CREATE TRIGGER c21_signed_return_event_delete BEFORE DELETE ON signed_return_event WHEN TRUE BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: c21_signed_return_event_delete');
END;

CREATE TRIGGER c21_signed_return_event_replace BEFORE INSERT ON signed_return_event WHEN EXISTS(SELECT 1 FROM signed_return_event x WHERE x.trace=NEW.trace OR (x.request_id=NEW.request_id AND x.version=NEW.version)) BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: c21_signed_return_event_replace');
END;

CREATE TRIGGER c21_signed_return_command_update BEFORE UPDATE ON signed_return_command WHEN TRUE BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: c21_signed_return_command_update');
END;

CREATE TRIGGER c21_signed_return_command_delete BEFORE DELETE ON signed_return_command WHEN TRUE BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: c21_signed_return_command_delete');
END;

CREATE TRIGGER c21_signed_return_command_replace BEFORE INSERT ON signed_return_command WHEN EXISTS(SELECT 1 FROM signed_return_command x WHERE x.trace=NEW.trace OR (x.request_id=NEW.request_id AND x.version=NEW.version) OR (x.org_id=NEW.org_id AND x.project_id=NEW.project_id AND x.warehouse_id=NEW.warehouse_id AND x.actor_id=NEW.actor_id AND x.operation=NEW.operation AND x.idem_key=NEW.idem_key)) BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: c21_signed_return_command_replace');
END;

CREATE TRIGGER c21_signed_return_posting_update BEFORE UPDATE ON signed_return_posting WHEN TRUE BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: c21_signed_return_posting_update');
END;

CREATE TRIGGER c21_signed_return_posting_delete BEFORE DELETE ON signed_return_posting WHEN TRUE BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: c21_signed_return_posting_delete');
END;

CREATE TRIGGER c21_signed_return_posting_replace BEFORE INSERT ON signed_return_posting WHEN EXISTS(SELECT 1 FROM signed_return_posting x WHERE x.request_id=NEW.request_id OR x.trace=NEW.trace OR x.posting_id=NEW.posting_id OR x.source_line_id=NEW.source_line_id OR (x.signature_id=NEW.signature_id AND (x.version=NEW.version OR x.proof_reference=NEW.proof_reference))) BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: c21_signed_return_posting_replace');
END;

CREATE TRIGGER c21_signed_return_post_line_update BEFORE UPDATE ON signed_return_post_line WHEN TRUE BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: c21_signed_return_post_line_update');
END;

CREATE TRIGGER c21_signed_return_post_line_delete BEFORE DELETE ON signed_return_post_line WHEN TRUE BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: c21_signed_return_post_line_delete');
END;

CREATE TRIGGER c21_signed_return_post_line_replace BEFORE INSERT ON signed_return_post_line WHEN EXISTS(SELECT 1 FROM signed_return_post_line x WHERE x.returned_layer_id=NEW.returned_layer_id OR (x.request_id=NEW.request_id AND x.transit_line_id=NEW.transit_line_id) OR (x.signature_id=NEW.signature_id AND x.transit_line_id=NEW.transit_line_id AND x.before_qty=NEW.before_qty)) BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: c21_signed_return_post_line_replace');
END;

CREATE TRIGGER c21_receivable_adjustment_update BEFORE UPDATE ON receivable_adjustment WHEN TRUE BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: c21_receivable_adjustment_update');
END;

CREATE TRIGGER c21_receivable_adjustment_delete BEFORE DELETE ON receivable_adjustment WHEN TRUE BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: c21_receivable_adjustment_delete');
END;

CREATE TRIGGER c21_receivable_adjustment_replace BEFORE INSERT ON receivable_adjustment WHEN EXISTS(SELECT 1 FROM receivable_adjustment x WHERE x.request_id=NEW.request_id) BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: c21_receivable_adjustment_replace');
END;

DROP TRIGGER guard_permission_insert;
DROP TRIGGER guard_role_permission_insert;

INSERT INTO permission(code) VALUES ('delivery.signedReturn.read'),('delivery.signedReturn.request'),('delivery.signedReturn.review'),('delivery.signedReturn.post');
INSERT INTO role_permission(role_code,permission_code) VALUES ('OWNER','delivery.signedReturn.read'),('FINANCE','delivery.signedReturn.read'),('WAREHOUSE','delivery.signedReturn.read'),('SALESPERSON','delivery.signedReturn.read'),('WAREHOUSE','delivery.signedReturn.request'),('FINANCE','delivery.signedReturn.request'),('OWNER','delivery.signedReturn.review'),('FINANCE','delivery.signedReturn.post');

CREATE TRIGGER guard_permission_insert BEFORE INSERT ON permission BEGIN SELECT RAISE(ABORT,'RBAC catalog is migration-owned'); END;
CREATE TRIGGER guard_role_permission_insert BEFORE INSERT ON role_permission BEGIN SELECT RAISE(ABORT,'RBAC catalog is migration-owned'); END;

UPDATE app_user SET auth_version=auth_version+1 WHERE EXISTS(SELECT 1 FROM user_role ur WHERE ur.org_id=app_user.org_id AND ur.user_id=app_user.id AND ur.role_code IN ('OWNER','FINANCE','WAREHOUSE','SALESPERSON'));

CREATE TRIGGER s21_req_origin BEFORE INSERT ON signed_return_request WHEN NOT EXISTS(SELECT 1 FROM delivery_signature_request s JOIN delivery_signature_posting p ON p.request_id=s.id JOIN posting_event e ON e.id=p.posting_id JOIN signed_return_guard g ON g.signature_id=p.request_id WHERE e.event_kind='DELIVERY_SIGNATURE_POSTED' AND s.id=NEW.signature_id AND e.id=NEW.original_posting_id AND s.org_id=NEW.org_id AND s.project_id=NEW.project_id AND s.warehouse_id=NEW.warehouse_id AND s.customer_id=NEW.customer_id AND s.sku_id=NEW.sku_id AND s.sale_line_id=NEW.sale_line_id AND NEW.actual_date>=s.actual_receipt_date AND NEW.actual_date<=strftime('%Y-%m-%d',(NEW.created_ms)/1000,'unixepoch','+8 hours') AND NEW.expected_version=g.generation AND NEW.created_ms>=g.last_ms) BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: s21_req_origin');
END;

CREATE TRIGGER s21_req_line BEFORE INSERT ON signed_return_request_line WHEN EXISTS(SELECT 1 FROM signed_return_event WHERE request_id=NEW.request_id) OR NOT EXISTS(SELECT 1 FROM signed_return_request r JOIN delivery_signature_post_line l ON l.request_id=r.signature_id WHERE r.id=NEW.request_id AND r.kind='PHYSICAL_RETURN' AND l.transit_line_id=NEW.transit_line_id AND l.lot_id=NEW.lot_id AND NEW.qty_e3<=l.qty_e3) BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: s21_req_line');
END;

CREATE TRIGGER s21_ev_flow BEFORE INSERT ON signed_return_event WHEN NOT EXISTS(SELECT 1 FROM signed_return_request r JOIN signed_return_guard g ON g.signature_id=r.signature_id LEFT JOIN signed_return_event last ON last.request_id=r.id AND last.version=NEW.version-1 WHERE r.id=NEW.request_id AND strftime('%Y-%m-%d',(NEW.occurred_ms)/1000,'unixepoch','+8 hours')=NEW.business_day AND NEW.occurred_ms>=g.last_ms AND NEW.occurred_ms>=COALESCE(last.occurred_ms,r.created_ms) AND ((NEW.version=1 AND NEW.operation='REQUESTED' AND NEW.actor_id=r.maker_id AND NEW.trace=r.trace AND NEW.reason IS NULL AND r.line_count=(SELECT COUNT(*) FROM signed_return_request_line l WHERE l.request_id=r.id)) OR (NEW.version=2 AND last.operation='REQUESTED' AND ((NEW.operation='CANCELLED' AND NEW.actor_id=r.maker_id AND NEW.reason IS NOT NULL) OR (NEW.operation IN ('APPROVED','REJECTED') AND NEW.actor_id<>r.maker_id AND ((NEW.operation='APPROVED' AND NEW.reason IS NULL AND r.expected_version=g.generation) OR (NEW.operation='REJECTED' AND NEW.reason IS NOT NULL))))) OR (NEW.version=3 AND last.operation='APPROVED' AND ((NEW.operation='VOIDED' AND NEW.reason IS NOT NULL AND NEW.actor_id<>r.maker_id) OR (NEW.operation='POSTED' AND NEW.reason IS NULL AND NEW.actor_id<>r.maker_id AND NEW.actor_id<>last.actor_id AND r.expected_version=g.generation))))) BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: s21_ev_flow');
END;

CREATE TRIGGER s21_line_source BEFORE INSERT ON signed_return_post_line WHEN NOT EXISTS(SELECT 1 FROM signed_return_posting h JOIN signed_return_request_line r ON r.request_id=h.request_id JOIN delivery_signature_post_line s ON s.request_id=h.signature_id AND s.transit_line_id=r.transit_line_id WHERE h.request_id=NEW.request_id AND h.kind='PHYSICAL_RETURN' AND h.signature_id=NEW.signature_id AND r.transit_line_id=NEW.transit_line_id AND r.qty_e3=NEW.qty_e3 AND NEW.lot_id=s.lot_id AND NEW.lot_id=r.lot_id AND NEW.after_qty<=s.qty_e3 AND NEW.after_cost<=s.cost_cents AND NEW.before_qty=COALESCE((SELECT MAX(x.after_qty) FROM signed_return_post_line x WHERE x.signature_id=h.signature_id AND x.transit_line_id=s.transit_line_id),0) AND NEW.before_cost=COALESCE((SELECT MAX(x.after_cost) FROM signed_return_post_line x WHERE x.signature_id=h.signature_id AND x.transit_line_id=s.transit_line_id),0)) OR EXISTS(SELECT 1 FROM signed_return_posting h JOIN posting_event e ON e.id=h.posting_id WHERE h.request_id=NEW.request_id) BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: s21_line_source');
END;

CREATE TRIGGER s21_adjustment BEFORE INSERT ON receivable_adjustment WHEN NOT EXISTS(SELECT 1 FROM signed_return_posting h JOIN receivable_open_item a ON a.signature_id=h.signature_id WHERE h.request_id=NEW.request_id AND h.gross_cents=NEW.credit_cents AND a.id=NEW.receivable_id AND a.org_id=NEW.org_id AND a.project_id=NEW.project_id AND a.customer_id=NEW.customer_id AND a.original_gross_cents-COALESCE((SELECT SUM(x.credit_cents) FROM receivable_adjustment x WHERE x.receivable_id=a.id),0)>=NEW.credit_cents AND NOT EXISTS(SELECT 1 FROM posting_event e WHERE e.id=h.posting_id)) BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: s21_adjustment');
END;

DROP TRIGGER seal_posting_event;

CREATE TRIGGER seal_posting_event BEFORE INSERT ON posting_event
WHEN NOT EXISTS (SELECT 1 FROM doc_line l JOIN doc_header h ON h.id=l.header_id AND h.org_id=l.org_id AND h.project_id=l.project_id WHERE l.id=NEW.source_line_id AND l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND h.status='APPROVED' AND h.maker_id<>NEW.actor_id AND h.approver_id<>NEW.actor_id) OR (NOT EXISTS (SELECT 1 FROM journal_event j WHERE j.posting_id=NEW.id AND j.org_id=NEW.org_id AND j.project_id=NEW.project_id) AND NOT (NEW.event_kind='STOCK_DISPATCH_POSTED' AND EXISTS(SELECT 1 FROM stock_dispatch d WHERE d.id=NEW.occurrence AND d.posting_id=NEW.id AND d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.qty_e3>0 AND d.cost_cents=0)) AND NOT (NEW.event_kind='DELIVERY_SIGNATURE_POSTED' AND EXISTS(SELECT 1 FROM delivery_signature_posting h WHERE h.request_id=NEW.occurrence AND h.posting_id=NEW.id AND h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.qty_e3>0 AND h.gross_cents=0 AND h.cost_cents=0)) AND NOT (NEW.event_kind='DELIVERY_REJECT_RETURN_POSTED' AND EXISTS(SELECT 1 FROM rejected_return_posting h WHERE h.request_id=NEW.occurrence AND h.posting_id=NEW.id AND h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.qty_e3>0 AND h.cost_cents=0)) AND NOT (NEW.event_kind='SIGNED_RETURN_POSTED' AND EXISTS(SELECT 1 FROM signed_return_posting h WHERE h.posting_id=NEW.id AND h.request_id=NEW.occurrence AND h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.qty_e3>0 AND h.gross_cents=0 AND h.cost_cents=0))) OR NOT EXISTS (SELECT 1 FROM idempotency i WHERE i.posting_id=NEW.id AND i.org_id=NEW.org_id AND i.project_id=NEW.project_id AND i.actor_id=NEW.actor_id AND i.operation=NEW.event_kind AND i.request_hash=NEW.request_hash) OR NOT EXISTS (SELECT 1 FROM outbox o WHERE o.posting_id=NEW.id AND o.org_id=NEW.org_id AND o.project_id=NEW.project_id)
BEGIN SELECT RAISE(ABORT,'posting requires approval, separate actor and complete children'); END;

CREATE TRIGGER s21_typed_seal BEFORE INSERT ON posting_event WHEN (NEW.event_kind IN ('SIGNED_RETURN_POSTED','SIGNED_VALUE_CORRECTION_POSTED') OR EXISTS(SELECT 1 FROM signed_return_posting WHERE posting_id=NEW.id) OR EXISTS(SELECT 1 FROM doc_line l JOIN doc_header d ON d.id=l.header_id WHERE l.id=NEW.source_line_id AND d.doc_type='SIGNED_RETURN')) AND NOT EXISTS(SELECT 1 FROM signed_return_posting h JOIN signed_return_request r ON r.id=h.request_id JOIN signed_return_guard g ON g.signature_id=h.signature_id JOIN signed_return_event e ON e.request_id=r.id AND e.version=3 AND e.operation='POSTED' JOIN signed_return_command c ON c.request_id=r.id AND c.version=3 JOIN doc_line dl ON dl.id=h.source_line_id JOIN doc_header dh ON dh.id=dl.header_id JOIN signed_return_event a ON a.request_id=r.id AND a.version=2 AND a.operation='APPROVED' JOIN delivery_signature_posting orig ON orig.request_id=h.signature_id WHERE NEW.id=h.posting_id AND NEW.source_line_id=h.source_line_id AND NEW.occurrence=h.request_id AND NEW.org_id=h.org_id AND r.org_id=h.org_id AND NEW.project_id=h.project_id AND r.project_id=h.project_id AND r.warehouse_id=h.warehouse_id AND NEW.actor_id=h.actor_id AND NEW.business_day=e.business_day AND NEW.posted_at=strftime('%Y-%m-%dT%H:%M:%S',(e.occurred_ms)/1000,'unixepoch')||printf('.%03dZ',(e.occurred_ms)%1000) AND NEW.request_hash=c.request_hash AND h.actor_id=e.actor_id AND h.trace=e.trace AND h.occurred_ms=e.occurred_ms AND c.trace=e.trace AND r.expected_version=g.generation AND h.version=g.generation+1 AND h.kind=r.kind AND h.proof_reference=r.proof_reference AND NEW.event_kind=CASE WHEN r.kind='PHYSICAL_RETURN' THEN 'SIGNED_RETURN_POSTED' ELSE 'SIGNED_VALUE_CORRECTION_POSTED' END AND dh.id=r.id AND dh.doc_type='SIGNED_RETURN' AND dh.maker_id=r.maker_id AND dh.approver_id=a.actor_id AND (SELECT COUNT(*) FROM signed_return_post_line l WHERE l.request_id=r.id)=r.line_count AND (SELECT COALESCE(SUM(l.qty_e3),0) FROM signed_return_post_line l WHERE l.request_id=r.id)=h.qty_e3 AND (SELECT COALESCE(SUM(l.cost_cents),0) FROM signed_return_post_line l WHERE l.request_id=r.id)=h.cost_cents AND (SELECT COUNT(*) FROM receivable_adjustment x WHERE x.request_id=r.id)=CASE WHEN h.gross_cents>0 THEN 1 ELSE 0 END AND h.gross_cents<=orig.gross_cents-COALESCE((SELECT SUM(x.gross_cents) FROM signed_return_posting x WHERE x.signature_id=h.signature_id AND x.version<h.version),0) AND NOT EXISTS(SELECT 1 FROM journal_line jl WHERE jl.posting_id=h.posting_id AND NOT ((jl.account_code='SALES_REVENUE' AND jl.debit_cents=h.net_cents AND jl.credit_cents=0) OR (jl.account_code='SALES_TAX_CLEARING' AND jl.debit_cents=h.tax_cents AND jl.credit_cents=0) OR (jl.account_code='ACCOUNTS_RECEIVABLE' AND jl.credit_cents=h.gross_cents AND jl.debit_cents=0) OR (jl.account_code='INVENTORY_ASSET' AND jl.debit_cents=h.cost_cents AND jl.credit_cents=0) OR (jl.account_code='COST_OF_GOODS_SOLD' AND jl.credit_cents=h.cost_cents AND jl.debit_cents=0))) AND (SELECT COUNT(DISTINCT jl.account_code) FROM journal_line jl WHERE jl.posting_id=h.posting_id)=((CASE WHEN h.net_cents>0 THEN 1 ELSE 0 END)+(CASE WHEN h.tax_cents>0 THEN 1 ELSE 0 END)+(CASE WHEN h.gross_cents>0 THEN 1 ELSE 0 END)+(CASE WHEN h.cost_cents>0 THEN 2 ELSE 0 END)) AND ((h.gross_cents=0 AND h.cost_cents=0 AND NOT EXISTS(SELECT 1 FROM journal_event j WHERE j.posting_id=h.posting_id)) OR EXISTS(SELECT 1 FROM journal_event j WHERE j.posting_id=h.posting_id AND j.total_cents=h.gross_cents+h.cost_cents))) BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: s21_typed_seal');
END;

CREATE TRIGGER s21_late_journal_event BEFORE INSERT ON journal_event WHEN EXISTS(SELECT 1 FROM posting_event p WHERE p.id=NEW.posting_id AND p.event_kind IN ('SIGNED_RETURN_POSTED','SIGNED_VALUE_CORRECTION_POSTED')) BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: s21_late_journal_event');
END;

CREATE TRIGGER s21_late_journal_line BEFORE INSERT ON journal_line WHEN EXISTS(SELECT 1 FROM posting_event p WHERE p.id=NEW.posting_id AND p.event_kind IN ('SIGNED_RETURN_POSTED','SIGNED_VALUE_CORRECTION_POSTED')) BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: s21_late_journal_line');
END;

INSERT INTO signed_return_guard(signature_id,generation,last_ms) SELECT h.request_id,0,h.occurred_ms FROM delivery_signature_posting h JOIN posting_event e ON e.id=h.posting_id;

CREATE TRIGGER s21_guard_delete BEFORE DELETE ON signed_return_guard WHEN TRUE BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: s21_guard_delete');
END;

CREATE TRIGGER s21_guard_start BEFORE INSERT ON signed_return_guard WHEN EXISTS(SELECT 1 FROM signed_return_guard x WHERE x.signature_id=NEW.signature_id) OR NOT EXISTS(SELECT 1 FROM delivery_signature_posting h JOIN posting_event e ON e.id=h.posting_id WHERE h.request_id=NEW.signature_id AND NEW.generation=0 AND NEW.last_ms=h.occurred_ms) BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: s21_guard_start');
END;

CREATE TRIGGER s21_guard_update BEFORE UPDATE ON signed_return_guard WHEN NEW.signature_id<>OLD.signature_id OR NEW.generation<>OLD.generation+1 OR NEW.last_ms<OLD.last_ms OR NOT EXISTS(SELECT 1 FROM signed_return_posting h JOIN posting_event e ON e.id=h.posting_id WHERE h.signature_id=NEW.signature_id AND h.version=NEW.generation AND h.occurred_ms=NEW.last_ms) BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: s21_guard_update');
END;

CREATE TRIGGER s21_sig_guard AFTER INSERT ON posting_event BEGIN
INSERT INTO signed_return_guard(signature_id,generation,last_ms) SELECT h.request_id,0,h.occurred_ms FROM delivery_signature_posting h WHERE h.posting_id=NEW.id;
END;

CREATE TRIGGER s21_red_guard AFTER INSERT ON posting_event BEGIN
UPDATE signed_return_guard SET generation=generation+1,last_ms=(SELECT h.occurred_ms FROM signed_return_posting h WHERE h.posting_id=NEW.id) WHERE signature_id=(SELECT h.signature_id FROM signed_return_posting h WHERE h.posting_id=NEW.id);
END;

CREATE TRIGGER s21_event_participants BEFORE INSERT ON signed_return_event WHEN NOT EXISTS(SELECT 1 FROM signed_return_request r LEFT JOIN signed_return_event prior ON prior.request_id=r.id AND prior.version=2 AND prior.operation='APPROVED' WHERE r.id=NEW.request_id AND ((NEW.operation IN ('REQUESTED','CANCELLED') AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='delivery.signedReturn.request' WHERE u.org_id=r.org_id AND u.id=r.maker_id AND u.enabled=1 AND ur.role_code=CASE WHEN r.kind='VALUE_CORRECTION' THEN 'FINANCE' ELSE 'WAREHOUSE' END AND (ur.role_code='OWNER' OR (EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code)))) AND NEW.actor_id=r.maker_id) OR (NEW.operation IN ('APPROVED','REJECTED','VOIDED') AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='delivery.signedReturn.review' WHERE u.org_id=r.org_id AND u.id=NEW.actor_id AND u.enabled=1 AND ur.role_code='OWNER' AND (ur.role_code='OWNER' OR (EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code)))) AND (NEW.operation<>'APPROVED' OR EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='delivery.signedReturn.request' WHERE u.org_id=r.org_id AND u.id=r.maker_id AND u.enabled=1 AND ur.role_code=CASE WHEN r.kind='VALUE_CORRECTION' THEN 'FINANCE' ELSE 'WAREHOUSE' END AND (ur.role_code='OWNER' OR (EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code)))))) OR (NEW.operation='POSTED' AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='delivery.signedReturn.post' WHERE u.org_id=r.org_id AND u.id=NEW.actor_id AND u.enabled=1 AND ur.role_code='FINANCE' AND (ur.role_code='OWNER' OR (EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code)))) AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='delivery.signedReturn.request' WHERE u.org_id=r.org_id AND u.id=r.maker_id AND u.enabled=1 AND ur.role_code=CASE WHEN r.kind='VALUE_CORRECTION' THEN 'FINANCE' ELSE 'WAREHOUSE' END AND (ur.role_code='OWNER' OR (EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code)))) AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='delivery.signedReturn.review' WHERE u.org_id=r.org_id AND u.id=prior.actor_id AND u.enabled=1 AND ur.role_code='OWNER' AND (ur.role_code='OWNER' OR (EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code))))))) BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: s21_event_participants');
END;

CREATE TRIGGER s21_command_scope BEFORE INSERT ON signed_return_command WHEN NOT EXISTS(SELECT 1 FROM signed_return_request r WHERE r.id=NEW.request_id AND r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.warehouse_id=NEW.warehouse_id) BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: s21_command_scope');
END;

CREATE TRIGGER s21_line_exact BEFORE INSERT ON signed_return_post_line WHEN NOT EXISTS(SELECT 1 FROM delivery_signature_post_line l WHERE l.request_id=NEW.signature_id AND l.transit_line_id=NEW.transit_line_id AND NOT EXISTS(WITH RECURSIVE inp(knd,c,x,d,expected) AS (VALUES(0,l.cost_cents,NEW.after_qty,l.qty_e3,NEW.after_cost)),
  calc(knd,c,x,d,expected,k,aq,ar,bq,br) AS (
  SELECT knd,c,x,d,expected,x,0,0,0,c%d FROM inp
  UNION ALL SELECT knd,c,x,d,expected,k/2,
    aq+CASE WHEN k%2=1 THEN bq+CASE WHEN ar>=d-br THEN 1 ELSE 0 END ELSE 0 END,
    CASE WHEN k%2=0 THEN ar WHEN ar>=d-br THEN ar-(d-br) ELSE ar+br END,
    CASE WHEN k>=2 THEN bq+bq+CASE WHEN br>=d-br THEN 1 ELSE 0 END ELSE bq END,
    CASE WHEN k>=2 THEN CASE WHEN br>=d-br THEN br-(d-br) ELSE br+br END ELSE br END
  FROM calc WHERE k>0)
  SELECT 1 FROM calc WHERE k=0 AND expected<>(c/d)*x+aq+CASE WHEN ar>=d/2+d%2 THEN 1 ELSE 0 END)) BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: s21_line_exact');
END;

CREATE VIEW s21_balance AS SELECT o.request_id AS signature_id,o.qty_e3 AS qty,o.gross_cents AS gross,o.net_cents AS net,o.tax_cents AS tax,
  COALESCE((SELECT SUM(h.qty_e3) FROM signed_return_posting h JOIN posting_event e ON e.id=h.posting_id WHERE h.signature_id=o.request_id),0) AS returned_qty,
  COALESCE((SELECT SUM(h.gross_cents) FROM signed_return_posting h JOIN posting_event e ON e.id=h.posting_id WHERE h.signature_id=o.request_id),0) AS credited_gross,
  COALESCE((SELECT SUM(h.net_cents) FROM signed_return_posting h JOIN posting_event e ON e.id=h.posting_id WHERE h.signature_id=o.request_id),0) AS credited_net,
  (SELECT h.request_id FROM signed_return_posting h JOIN posting_event e ON e.id=h.posting_id WHERE h.signature_id=o.request_id AND h.kind='VALUE_CORRECTION') AS correction FROM delivery_signature_posting o;

CREATE TRIGGER s21_value_exact BEFORE INSERT ON signed_return_posting WHEN NOT EXISTS(SELECT 1 FROM signed_return_request r JOIN s21_balance b ON b.signature_id=r.signature_id JOIN signed_return_guard g ON g.signature_id=r.signature_id WHERE r.id=NEW.request_id AND r.signature_id=NEW.signature_id AND r.kind=NEW.kind AND NEW.version=g.generation+1 AND r.expected_version=g.generation AND NEW.qty_e3<=b.qty-b.returned_qty AND NEW.gross_cents<=b.gross-b.credited_gross AND NEW.net_cents<=b.net-b.credited_net AND ((b.correction IS NOT NULL AND NEW.prior_correction_id=b.correction AND NEW.kind='PHYSICAL_RETURN' AND NEW.gross_cents=0 AND NEW.net_cents=0) OR (b.correction IS NULL AND NEW.prior_correction_id IS NULL AND ((NEW.kind='VALUE_CORRECTION' AND NEW.gross_cents=b.gross-b.credited_gross AND NEW.net_cents=b.net-b.credited_net) OR (NEW.kind='PHYSICAL_RETURN' AND NOT EXISTS(WITH RECURSIVE inp(knd,c,x,d,expected) AS (VALUES(0,b.gross,(b.returned_qty+NEW.qty_e3),b.qty,(b.credited_gross+NEW.gross_cents)),(1,b.net,(b.credited_gross+NEW.gross_cents),(CASE WHEN b.gross>0 THEN b.gross ELSE 1 END),(b.credited_net+NEW.net_cents))),
  calc(knd,c,x,d,expected,k,aq,ar,bq,br) AS (
  SELECT knd,c,x,d,expected,x,0,0,0,c%d FROM inp
  UNION ALL SELECT knd,c,x,d,expected,k/2,
    aq+CASE WHEN k%2=1 THEN bq+CASE WHEN ar>=d-br THEN 1 ELSE 0 END ELSE 0 END,
    CASE WHEN k%2=0 THEN ar WHEN ar>=d-br THEN ar-(d-br) ELSE ar+br END,
    CASE WHEN k>=2 THEN bq+bq+CASE WHEN br>=d-br THEN 1 ELSE 0 END ELSE bq END,
    CASE WHEN k>=2 THEN CASE WHEN br>=d-br THEN br-(d-br) ELSE br+br END ELSE br END
  FROM calc WHERE k>0)
  SELECT 1 FROM calc WHERE k=0 AND expected<>(c/d)*x+aq+CASE WHEN ar>=d/2+d%2 THEN 1 ELSE 0 END)))))) BEGIN
SELECT RAISE(ABORT,'C-B2 invariant: s21_value_exact');
END;

COMMIT;
