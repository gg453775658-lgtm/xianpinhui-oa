-- OA S4A: exact positive receipt facts, immutable source and project AR.
PRAGMA recursive_triggers=ON;
BEGIN;
CREATE TABLE delivery_signature_request (
 id TEXT NOT NULL CHECK(length(id)=36 AND instr(id,char(0))=0 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*') PRIMARY KEY,
 org_id TEXT NOT NULL CHECK(length(org_id)=36 AND instr(org_id,char(0))=0 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 project_id TEXT NOT NULL CHECK(length(project_id)=36 AND instr(project_id,char(0))=0 AND substr(project_id,9,1)='-' AND substr(project_id,14,1)='-' AND substr(project_id,19,1)='-' AND substr(project_id,24,1)='-' AND length(replace(project_id,'-',''))=32 AND replace(project_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 warehouse_id TEXT NOT NULL CHECK(length(warehouse_id)=36 AND instr(warehouse_id,char(0))=0 AND substr(warehouse_id,9,1)='-' AND substr(warehouse_id,14,1)='-' AND substr(warehouse_id,19,1)='-' AND substr(warehouse_id,24,1)='-' AND length(replace(warehouse_id,'-',''))=32 AND replace(warehouse_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 dispatch_id TEXT NOT NULL CHECK(length(dispatch_id)=36 AND instr(dispatch_id,char(0))=0 AND substr(dispatch_id,9,1)='-' AND substr(dispatch_id,14,1)='-' AND substr(dispatch_id,19,1)='-' AND substr(dispatch_id,24,1)='-' AND length(replace(dispatch_id,'-',''))=32 AND replace(dispatch_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 reservation_id TEXT NOT NULL CHECK(length(reservation_id)=36 AND instr(reservation_id,char(0))=0 AND substr(reservation_id,9,1)='-' AND substr(reservation_id,14,1)='-' AND substr(reservation_id,19,1)='-' AND substr(reservation_id,24,1)='-' AND length(replace(reservation_id,'-',''))=32 AND replace(reservation_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 sale_id TEXT NOT NULL CHECK(length(sale_id)=36 AND instr(sale_id,char(0))=0 AND substr(sale_id,9,1)='-' AND substr(sale_id,14,1)='-' AND substr(sale_id,19,1)='-' AND substr(sale_id,24,1)='-' AND length(replace(sale_id,'-',''))=32 AND replace(sale_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 sale_line_id TEXT NOT NULL CHECK(length(sale_line_id)=36 AND instr(sale_line_id,char(0))=0 AND substr(sale_line_id,9,1)='-' AND substr(sale_line_id,14,1)='-' AND substr(sale_line_id,19,1)='-' AND substr(sale_line_id,24,1)='-' AND length(replace(sale_line_id,'-',''))=32 AND replace(sale_line_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 customer_id TEXT NOT NULL CHECK(length(customer_id)=36 AND instr(customer_id,char(0))=0 AND substr(customer_id,9,1)='-' AND substr(customer_id,14,1)='-' AND substr(customer_id,19,1)='-' AND substr(customer_id,24,1)='-' AND length(replace(customer_id,'-',''))=32 AND replace(customer_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 sku_id TEXT NOT NULL CHECK(length(sku_id)=36 AND instr(sku_id,char(0))=0 AND substr(sku_id,9,1)='-' AND substr(sku_id,14,1)='-' AND substr(sku_id,19,1)='-' AND substr(sku_id,24,1)='-' AND length(replace(sku_id,'-',''))=32 AND replace(sku_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 base_unit_id TEXT NOT NULL CHECK(length(base_unit_id)=36 AND instr(base_unit_id,char(0))=0 AND substr(base_unit_id,9,1)='-' AND substr(base_unit_id,14,1)='-' AND substr(base_unit_id,19,1)='-' AND substr(base_unit_id,24,1)='-' AND length(replace(base_unit_id,'-',''))=32 AND replace(base_unit_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 maker_id TEXT NOT NULL CHECK(length(maker_id)=36 AND instr(maker_id,char(0))=0 AND substr(maker_id,9,1)='-' AND substr(maker_id,14,1)='-' AND substr(maker_id,19,1)='-' AND substr(maker_id,24,1)='-' AND length(replace(maker_id,'-',''))=32 AND replace(maker_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 sale_approval_version BIGINT NOT NULL CHECK(typeof(sale_approval_version)='integer' AND sale_approval_version>=1),
 sale_content_version BIGINT NOT NULL CHECK(typeof(sale_content_version)='integer' AND sale_content_version>=1),
 expected_settlement_version BIGINT NOT NULL CHECK(typeof(expected_settlement_version)='integer' AND expected_settlement_version>=0),
 actual_receipt_date TEXT NOT NULL CHECK(length(actual_receipt_date)=10 AND date(actual_receipt_date,'+0 days') IS NOT NULL AND actual_receipt_date=date(actual_receipt_date,'+0 days')),
 proof_kind TEXT NOT NULL CHECK(proof_kind='MANUAL_CUSTOMER_ACK'),
 proof_reference TEXT NOT NULL CHECK(length(proof_reference)=19 AND instr(proof_reference,char(0))=0 AND proof_reference GLOB 'POD-MAN-20[0-9][0-9]-[0-9][0-9][0-9][0-9][0-9][0-9]' AND substr(proof_reference,-6)<>'000000'),
 line_count BIGINT NOT NULL CHECK(typeof(line_count)='integer' AND line_count>=1 AND line_count<=200),
 qty_e3 BIGINT NOT NULL CHECK(typeof(qty_e3)='integer' AND qty_e3>=1),
 created_ms BIGINT NOT NULL CHECK(typeof(created_ms)='integer' AND created_ms>=946656000000 AND created_ms<=253402185599999),
 trace TEXT NOT NULL CHECK(length(trace)=36 AND instr(trace,char(0))=0 AND substr(trace,9,1)='-' AND substr(trace,14,1)='-' AND substr(trace,19,1)='-' AND substr(trace,24,1)='-' AND length(replace(trace,'-',''))=32 AND replace(trace,'-','') NOT GLOB '*[^0-9a-f]*') UNIQUE,
 request_version BIGINT NOT NULL DEFAULT 1 CHECK(request_version=1),
 UNIQUE(org_id,project_id,warehouse_id,id),
 FOREIGN KEY(dispatch_id) REFERENCES stock_dispatch(id), FOREIGN KEY(reservation_id) REFERENCES stock_reservation_request(id),
 FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id),
 FOREIGN KEY(org_id,project_id,warehouse_id) REFERENCES project_warehouse(org_id,project_id,warehouse_id),
 FOREIGN KEY(org_id,project_id,customer_id) REFERENCES project_customer(org_id,project_id,customer_id),
 FOREIGN KEY(org_id,project_id,sale_id,sale_content_version,sale_line_id) REFERENCES sales_order_revision_line(org_id,project_id,header_id,content_version,line_id),
 FOREIGN KEY(org_id,project_id,sku_id) REFERENCES project_sku(org_id,project_id,sku_id)
 ,
 FOREIGN KEY(id,request_version) REFERENCES delivery_signature_event(signature_id,version) DEFERRABLE INITIALLY DEFERRED
 );
CREATE TABLE delivery_signature_request_line (
 signature_id TEXT NOT NULL REFERENCES delivery_signature_request(id), transit_line_id TEXT NOT NULL REFERENCES transit_line(id), position BIGINT NOT NULL CHECK(typeof(position)='integer' AND position>=1 AND position<=200), qty_e3 BIGINT NOT NULL CHECK(typeof(qty_e3)='integer' AND qty_e3>=1),
 PRIMARY KEY(signature_id,transit_line_id), UNIQUE(signature_id,position), UNIQUE(signature_id,transit_line_id,qty_e3)
 );
CREATE TABLE delivery_signature_event (
 signature_id TEXT NOT NULL REFERENCES delivery_signature_request(id), version BIGINT NOT NULL CHECK(typeof(version)='integer' AND version>=1 AND version<=3), actor_id TEXT NOT NULL CHECK(length(actor_id)=36 AND instr(actor_id,char(0))=0 AND substr(actor_id,9,1)='-' AND substr(actor_id,14,1)='-' AND substr(actor_id,19,1)='-' AND substr(actor_id,24,1)='-' AND length(replace(actor_id,'-',''))=32 AND replace(actor_id,'-','') NOT GLOB '*[^0-9a-f]*'), operation TEXT NOT NULL, reason TEXT,
 manual_reviewed BIGINT NOT NULL CHECK(typeof(manual_reviewed)='integer' AND manual_reviewed>=0 AND manual_reviewed<=1), occurred_ms BIGINT NOT NULL CHECK(typeof(occurred_ms)='integer' AND occurred_ms>=946656000000 AND occurred_ms<=253402185599999), business_day TEXT NOT NULL CHECK(length(business_day)=10 AND date(business_day,'+0 days') IS NOT NULL AND business_day=date(business_day,'+0 days')), trace TEXT NOT NULL CHECK(length(trace)=36 AND instr(trace,char(0))=0 AND substr(trace,9,1)='-' AND substr(trace,14,1)='-' AND substr(trace,19,1)='-' AND substr(trace,24,1)='-' AND length(replace(trace,'-',''))=32 AND replace(trace,'-','') NOT GLOB '*[^0-9a-f]*') UNIQUE,
 PRIMARY KEY(signature_id,version), UNIQUE(signature_id,version,actor_id,operation,trace),
 CHECK((version=1 AND operation='REQUESTED' AND manual_reviewed=0 AND reason IS NULL) OR
 (version=2 AND operation='APPROVED' AND manual_reviewed=1 AND reason IS NULL) OR
 (version=2 AND operation IN ('REJECTED','CANCELLED') AND manual_reviewed=0 AND reason IS NOT NULL AND reason IN ('PROOF_NOT_CONFIRMED','QUANTITY_DISAGREEMENT','QUALITY_EXCEPTION','STALE_SOURCE','OTHER_REVIEW')) OR
 (version=3 AND operation='VOIDED' AND manual_reviewed=0 AND reason IS NOT NULL AND reason IN ('PROOF_NOT_CONFIRMED','QUANTITY_DISAGREEMENT','QUALITY_EXCEPTION','STALE_SOURCE','OTHER_REVIEW')) OR
 (version=3 AND operation='POSTED' AND manual_reviewed=1 AND reason IS NULL)),
 CHECK(business_day=strftime('%Y-%m-%d',(occurred_ms)/1000,'unixepoch','+8 hours'))
 ,
 FOREIGN KEY(signature_id,version,actor_id,operation,trace) REFERENCES delivery_signature_command(signature_id,version,actor_id,operation,trace) DEFERRABLE INITIALLY DEFERRED
 );
CREATE TABLE delivery_signature_command (
 org_id TEXT NOT NULL CHECK(length(org_id)=36 AND instr(org_id,char(0))=0 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*'),project_id TEXT NOT NULL CHECK(length(project_id)=36 AND instr(project_id,char(0))=0 AND substr(project_id,9,1)='-' AND substr(project_id,14,1)='-' AND substr(project_id,19,1)='-' AND substr(project_id,24,1)='-' AND length(replace(project_id,'-',''))=32 AND replace(project_id,'-','') NOT GLOB '*[^0-9a-f]*'),warehouse_id TEXT NOT NULL CHECK(length(warehouse_id)=36 AND instr(warehouse_id,char(0))=0 AND substr(warehouse_id,9,1)='-' AND substr(warehouse_id,14,1)='-' AND substr(warehouse_id,19,1)='-' AND substr(warehouse_id,24,1)='-' AND length(replace(warehouse_id,'-',''))=32 AND replace(warehouse_id,'-','') NOT GLOB '*[^0-9a-f]*'), signature_id TEXT NOT NULL,version BIGINT NOT NULL CHECK(typeof(version)='integer' AND version>=1 AND version<=3),actor_id TEXT NOT NULL CHECK(length(actor_id)=36 AND instr(actor_id,char(0))=0 AND substr(actor_id,9,1)='-' AND substr(actor_id,14,1)='-' AND substr(actor_id,19,1)='-' AND substr(actor_id,24,1)='-' AND length(replace(actor_id,'-',''))=32 AND replace(actor_id,'-','') NOT GLOB '*[^0-9a-f]*'),operation TEXT NOT NULL,idem_key TEXT NOT NULL CHECK(length(idem_key) BETWEEN 1 AND 128 AND instr(idem_key,char(0))=0 AND substr(idem_key,1,1) GLOB '[A-Za-z0-9]' AND idem_key NOT GLOB '*[^A-Za-z0-9_.:-]*'),request_hash TEXT NOT NULL CHECK(length(request_hash)=64 AND instr(request_hash,char(0))=0 AND request_hash NOT GLOB '*[^0-9a-f]*'),trace TEXT NOT NULL CHECK(length(trace)=36 AND instr(trace,char(0))=0 AND substr(trace,9,1)='-' AND substr(trace,14,1)='-' AND substr(trace,19,1)='-' AND substr(trace,24,1)='-' AND length(replace(trace,'-',''))=32 AND replace(trace,'-','') NOT GLOB '*[^0-9a-f]*'),
 PRIMARY KEY(org_id,project_id,warehouse_id,actor_id,operation,idem_key), UNIQUE(signature_id,version), UNIQUE(signature_id,version,actor_id,operation,trace), UNIQUE(trace),
 FOREIGN KEY(org_id,project_id,warehouse_id,signature_id) REFERENCES delivery_signature_request(org_id,project_id,warehouse_id,id),
 FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id),
 FOREIGN KEY(signature_id,version,actor_id,operation,trace) REFERENCES delivery_signature_event(signature_id,version,actor_id,operation,trace) DEFERRABLE INITIALLY DEFERRED
 );
CREATE TABLE delivery_signature_posting (
 request_id TEXT PRIMARY KEY REFERENCES delivery_signature_request(id), org_id TEXT NOT NULL CHECK(length(org_id)=36 AND instr(org_id,char(0))=0 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*'),project_id TEXT NOT NULL CHECK(length(project_id)=36 AND instr(project_id,char(0))=0 AND substr(project_id,9,1)='-' AND substr(project_id,14,1)='-' AND substr(project_id,19,1)='-' AND substr(project_id,24,1)='-' AND length(replace(project_id,'-',''))=32 AND replace(project_id,'-','') NOT GLOB '*[^0-9a-f]*'),warehouse_id TEXT NOT NULL CHECK(length(warehouse_id)=36 AND instr(warehouse_id,char(0))=0 AND substr(warehouse_id,9,1)='-' AND substr(warehouse_id,14,1)='-' AND substr(warehouse_id,19,1)='-' AND substr(warehouse_id,24,1)='-' AND length(replace(warehouse_id,'-',''))=32 AND replace(warehouse_id,'-','') NOT GLOB '*[^0-9a-f]*'),dispatch_id TEXT NOT NULL REFERENCES stock_dispatch(id),sale_line_id TEXT NOT NULL REFERENCES doc_line(id), proof_reference TEXT NOT NULL,
 posting_id TEXT NOT NULL CHECK(length(posting_id)=36 AND instr(posting_id,char(0))=0 AND substr(posting_id,9,1)='-' AND substr(posting_id,14,1)='-' AND substr(posting_id,19,1)='-' AND substr(posting_id,24,1)='-' AND length(replace(posting_id,'-',''))=32 AND replace(posting_id,'-','') NOT GLOB '*[^0-9a-f]*') UNIQUE,source_line_id TEXT NOT NULL CHECK(length(source_line_id)=36 AND instr(source_line_id,char(0))=0 AND substr(source_line_id,9,1)='-' AND substr(source_line_id,14,1)='-' AND substr(source_line_id,19,1)='-' AND substr(source_line_id,24,1)='-' AND length(replace(source_line_id,'-',''))=32 AND replace(source_line_id,'-','') NOT GLOB '*[^0-9a-f]*') UNIQUE,actor_id TEXT NOT NULL CHECK(length(actor_id)=36 AND instr(actor_id,char(0))=0 AND substr(actor_id,9,1)='-' AND substr(actor_id,14,1)='-' AND substr(actor_id,19,1)='-' AND substr(actor_id,24,1)='-' AND length(replace(actor_id,'-',''))=32 AND replace(actor_id,'-','') NOT GLOB '*[^0-9a-f]*'),settlement_version BIGINT NOT NULL CHECK(typeof(settlement_version)='integer' AND settlement_version>=1),recognition_version BIGINT NOT NULL CHECK(typeof(recognition_version)='integer' AND recognition_version>=1),
 qty_e3 BIGINT NOT NULL CHECK(typeof(qty_e3)='integer' AND qty_e3>=1),
 before_qty BIGINT NOT NULL CHECK(typeof(before_qty)='integer' AND before_qty>=0),
 after_qty BIGINT NOT NULL CHECK(typeof(after_qty)='integer' AND after_qty>=0),
 gross_before BIGINT NOT NULL CHECK(typeof(gross_before)='integer' AND gross_before>=0),
 gross_after BIGINT NOT NULL CHECK(typeof(gross_after)='integer' AND gross_after>=0),
 net_before BIGINT NOT NULL CHECK(typeof(net_before)='integer' AND net_before>=0),
 net_after BIGINT NOT NULL CHECK(typeof(net_after)='integer' AND net_after>=0),
 gross_cents BIGINT NOT NULL CHECK(typeof(gross_cents)='integer' AND gross_cents>=0),
 net_cents BIGINT NOT NULL CHECK(typeof(net_cents)='integer' AND net_cents>=0),
 tax_cents BIGINT NOT NULL CHECK(typeof(tax_cents)='integer' AND tax_cents>=0),
 cost_cents BIGINT NOT NULL CHECK(typeof(cost_cents)='integer' AND cost_cents>=0),
 business_day TEXT NOT NULL CHECK(length(business_day)=10 AND date(business_day,'+0 days') IS NOT NULL AND business_day=date(business_day,'+0 days')),occurred_ms BIGINT NOT NULL CHECK(typeof(occurred_ms)='integer' AND occurred_ms>=946656000000 AND occurred_ms<=253402185599999),trace TEXT NOT NULL CHECK(length(trace)=36 AND instr(trace,char(0))=0 AND substr(trace,9,1)='-' AND substr(trace,14,1)='-' AND substr(trace,19,1)='-' AND substr(trace,24,1)='-' AND length(replace(trace,'-',''))=32 AND replace(trace,'-','') NOT GLOB '*[^0-9a-f]*') UNIQUE,request_hash TEXT NOT NULL CHECK(length(request_hash)=64 AND instr(request_hash,char(0))=0 AND request_hash NOT GLOB '*[^0-9a-f]*'),event_version BIGINT NOT NULL DEFAULT 3 CHECK(event_version=3),
 UNIQUE(org_id,project_id,posting_id),UNIQUE(dispatch_id,settlement_version),UNIQUE(org_id,project_id,sale_line_id,recognition_version),UNIQUE(org_id,project_id,dispatch_id,proof_reference),
 CHECK(after_qty>=before_qty AND after_qty-before_qty=qty_e3 AND gross_after>=gross_before AND gross_after-gross_before=gross_cents AND net_after>=net_before AND net_after-net_before=net_cents AND gross_cents>=net_cents AND gross_cents-net_cents=tax_cents AND cost_cents<=9223372036854775807-gross_cents),
 CHECK(business_day=strftime('%Y-%m-%d',(occurred_ms)/1000,'unixepoch','+8 hours')),
 FOREIGN KEY(org_id,project_id,warehouse_id,request_id) REFERENCES delivery_signature_request(org_id,project_id,warehouse_id,id),
 FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id),
 FOREIGN KEY(org_id,project_id,source_line_id) REFERENCES doc_line(org_id,project_id,id),
 FOREIGN KEY(org_id,project_id,posting_id) REFERENCES posting_event(org_id,project_id,id) DEFERRABLE INITIALLY DEFERRED,
 FOREIGN KEY(request_id,event_version) REFERENCES delivery_signature_event(signature_id,version) DEFERRABLE INITIALLY DEFERRED
 );
CREATE TABLE delivery_signature_post_line (
 request_id TEXT NOT NULL REFERENCES delivery_signature_posting(request_id), transit_line_id TEXT NOT NULL REFERENCES transit_line(id), out_move_id TEXT NOT NULL REFERENCES stock_out_move(id),lot_id TEXT NOT NULL REFERENCES production_lot(id),
 qty_e3 BIGINT NOT NULL CHECK(typeof(qty_e3)='integer' AND qty_e3>=1),
 before_qty BIGINT NOT NULL CHECK(typeof(before_qty)='integer' AND before_qty>=0),
 after_qty BIGINT NOT NULL CHECK(typeof(after_qty)='integer' AND after_qty>=0),
 before_cost BIGINT NOT NULL CHECK(typeof(before_cost)='integer' AND before_cost>=0),
 after_cost BIGINT NOT NULL CHECK(typeof(after_cost)='integer' AND after_cost>=0),
 cost_cents BIGINT NOT NULL CHECK(typeof(cost_cents)='integer' AND cost_cents>=0),
 PRIMARY KEY(request_id,transit_line_id), UNIQUE(transit_line_id,before_qty),
 FOREIGN KEY(request_id,transit_line_id,qty_e3) REFERENCES delivery_signature_request_line(signature_id,transit_line_id,qty_e3),
 CHECK(after_qty>=before_qty AND after_qty-before_qty=qty_e3 AND after_cost>=before_cost AND after_cost-before_cost=cost_cents)
 );
CREATE TABLE receivable_open_item (
 id TEXT NOT NULL CHECK(length(id)=36 AND instr(id,char(0))=0 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*') PRIMARY KEY,org_id TEXT NOT NULL CHECK(length(org_id)=36 AND instr(org_id,char(0))=0 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*'),project_id TEXT NOT NULL CHECK(length(project_id)=36 AND instr(project_id,char(0))=0 AND substr(project_id,9,1)='-' AND substr(project_id,14,1)='-' AND substr(project_id,19,1)='-' AND substr(project_id,24,1)='-' AND length(replace(project_id,'-',''))=32 AND replace(project_id,'-','') NOT GLOB '*[^0-9a-f]*'),customer_id TEXT NOT NULL CHECK(length(customer_id)=36 AND instr(customer_id,char(0))=0 AND substr(customer_id,9,1)='-' AND substr(customer_id,14,1)='-' AND substr(customer_id,19,1)='-' AND substr(customer_id,24,1)='-' AND length(replace(customer_id,'-',''))=32 AND replace(customer_id,'-','') NOT GLOB '*[^0-9a-f]*'),signature_id TEXT NOT NULL UNIQUE REFERENCES delivery_signature_posting(request_id),
 posting_id TEXT NOT NULL UNIQUE,original_gross_cents BIGINT NOT NULL CHECK(typeof(original_gross_cents)='integer' AND original_gross_cents>=1),direction TEXT NOT NULL CHECK(direction='AR'),currency TEXT NOT NULL CHECK(currency='CNY'),due_date TEXT CHECK(due_date IS NULL),due_date_state TEXT NOT NULL CHECK(due_date_state='UNCONFIRMED'),
 FOREIGN KEY(org_id,project_id,customer_id) REFERENCES project_customer(org_id,project_id,customer_id),
 FOREIGN KEY(org_id,project_id,posting_id) REFERENCES delivery_signature_posting(org_id,project_id,posting_id)
 );
CREATE TABLE signature_guard (
 org_id TEXT NOT NULL CHECK(length(org_id)=36 AND instr(org_id,char(0))=0 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*'),project_id TEXT NOT NULL CHECK(length(project_id)=36 AND instr(project_id,char(0))=0 AND substr(project_id,9,1)='-' AND substr(project_id,14,1)='-' AND substr(project_id,19,1)='-' AND substr(project_id,24,1)='-' AND length(replace(project_id,'-',''))=32 AND replace(project_id,'-','') NOT GLOB '*[^0-9a-f]*'),sale_line_id TEXT NOT NULL CHECK(length(sale_line_id)=36 AND instr(sale_line_id,char(0))=0 AND substr(sale_line_id,9,1)='-' AND substr(sale_line_id,14,1)='-' AND substr(sale_line_id,19,1)='-' AND substr(sale_line_id,24,1)='-' AND length(replace(sale_line_id,'-',''))=32 AND replace(sale_line_id,'-','') NOT GLOB '*[^0-9a-f]*'),generation BIGINT NOT NULL CHECK(typeof(generation)='integer' AND generation>=1),last_event_ms BIGINT NOT NULL CHECK(typeof(last_event_ms)='integer' AND last_event_ms>=946656000000 AND last_event_ms<=253402185599999),last_trace TEXT NOT NULL CHECK(length(last_trace)=36 AND instr(last_trace,char(0))=0 AND substr(last_trace,9,1)='-' AND substr(last_trace,14,1)='-' AND substr(last_trace,19,1)='-' AND substr(last_trace,24,1)='-' AND length(replace(last_trace,'-',''))=32 AND replace(last_trace,'-','') NOT GLOB '*[^0-9a-f]*') UNIQUE,
 PRIMARY KEY(org_id,project_id,sale_line_id), FOREIGN KEY(org_id,project_id,sale_line_id) REFERENCES doc_line(org_id,project_id,id)
 );
CREATE INDEX s19_requests_scope ON delivery_signature_request(org_id,project_id,warehouse_id,sku_id,id);
 CREATE INDEX s19_requests_dispatch ON delivery_signature_request(dispatch_id,id);
 CREATE INDEX s19_ar_scope ON receivable_open_item(org_id,project_id,id);
 CREATE INDEX s19_post_sales ON delivery_signature_posting(org_id,project_id,sale_line_id,recognition_version);
 CREATE VIEW s19_dispatch_source AS
 SELECT d.id AS dispatch_id,d.org_id,d.project_id,d.warehouse_id,d.reservation_id,d.sku_id,d.qty_e3 AS dispatched_qty,d.occurred_ms AS dispatched_ms,d.business_day AS dispatch_day,d.planned_day,
 r.sale_id,r.sale_line_id,r.sale_content_version,r.sale_approval_version,r.customer_id,r.base_unit_id,r.requester_id,r.policy_decision_id,r.policy_version,
 sl.base_qty_e3 AS approved_qty,sl.gross_cents AS approved_gross,sl.net_cents AS approved_net,sl.tax_cents AS approved_tax,pr.minimum_remaining_days
 FROM stock_dispatch d JOIN posting_event p ON p.id=d.posting_id AND p.org_id=d.org_id AND p.project_id=d.project_id AND p.event_kind='STOCK_DISPATCH_POSTED' AND p.occurrence=d.id
 JOIN stock_reservation_request r ON r.id=d.reservation_id AND r.org_id=d.org_id AND r.project_id=d.project_id AND r.warehouse_id=d.warehouse_id AND r.sku_id=d.sku_id
 JOIN sales_order_revision_line sl ON sl.header_id=r.sale_id AND sl.content_version=r.sale_content_version AND sl.line_id=r.sale_line_id AND sl.org_id=r.org_id AND sl.project_id=r.project_id AND sl.customer_id=r.customer_id AND sl.sku_id=r.sku_id AND sl.base_unit_id=r.base_unit_id
 JOIN sales_order_event se ON se.header_id=r.sale_id AND se.header_version=r.sale_approval_version AND se.content_version=r.sale_content_version AND se.org_id=r.org_id AND se.project_id=r.project_id AND se.operation='APPROVE'
 JOIN project_profile pp ON pp.org_id=r.org_id AND pp.project_id=r.project_id AND pp.kind='BUSINESS'
 JOIN project_warehouse pw ON pw.org_id=r.org_id AND pw.project_id=r.project_id AND pw.warehouse_id=r.warehouse_id
 JOIN project_customer pc ON pc.org_id=r.org_id AND pc.project_id=r.project_id AND pc.customer_id=r.customer_id
 JOIN stock_reservation_policy_decision pd ON pd.id=r.policy_decision_id AND pd.org_id=r.org_id AND pd.project_id=r.project_id AND pd.customer_id=r.customer_id AND pd.sku_id=r.sku_id AND pd.result_version=r.policy_version AND pd.operation='APPROVED'
 JOIN stock_reservation_policy_request pr ON pr.id=pd.request_id AND pr.state='ACTIVE';
 CREATE VIEW s19_transit_source AS
 SELECT ds.dispatch_id,ds.org_id,ds.project_id,ds.warehouse_id,ds.sale_line_id,m.id AS out_move_id,t.id AS transit_line_id,m.position,m.lot_id,m.qty_e3,m.cost_cents,l.expiry_exclusive,ds.minimum_remaining_days
 FROM s19_dispatch_source ds JOIN stock_out_move m ON m.dispatch_id=ds.dispatch_id JOIN transit_line t ON t.move_id=m.id JOIN production_lot l ON l.id=m.lot_id AND l.org_id=ds.org_id AND l.sku_id=ds.sku_id;
 CREATE VIEW s19_expected_journal AS
 SELECT request_id,posting_id,org_id,project_id,account_code,debit_cents,credit_cents,ROW_NUMBER() OVER(PARTITION BY request_id ORDER BY ordinal) AS line_no FROM (
 SELECT request_id,posting_id,org_id,project_id,'ACCOUNTS_RECEIVABLE' AS account_code,gross_cents AS debit_cents,0 AS credit_cents,1 AS ordinal FROM delivery_signature_posting WHERE gross_cents>0
 UNION ALL SELECT request_id,posting_id,org_id,project_id,'SALES_REVENUE',0,net_cents,2 FROM delivery_signature_posting WHERE net_cents>0
 UNION ALL SELECT request_id,posting_id,org_id,project_id,'SALES_TAX_CLEARING',0,tax_cents,3 FROM delivery_signature_posting WHERE tax_cents>0
 UNION ALL SELECT request_id,posting_id,org_id,project_id,'COST_OF_GOODS_SOLD',cost_cents,0,4 FROM delivery_signature_posting WHERE cost_cents>0
 UNION ALL SELECT request_id,posting_id,org_id,project_id,'INVENTORY_IN_TRANSIT',0,cost_cents,5 FROM delivery_signature_posting WHERE cost_cents>0) AS j;
DROP TRIGGER guard_permission_insert;
DROP TRIGGER guard_role_permission_insert;

INSERT INTO permission(code) VALUES ('delivery.signature.read'),('delivery.signature.review'),('delivery.signature.post');
INSERT INTO role_permission(role_code,permission_code) VALUES ('OWNER','delivery.signature.read'),('FINANCE','delivery.signature.read'),('WAREHOUSE','delivery.signature.read'),('SALESPERSON','delivery.signature.read'),('OWNER','delivery.signature.review'),('FINANCE','delivery.signature.post');

CREATE TRIGGER guard_permission_insert BEFORE INSERT ON permission BEGIN SELECT RAISE(ABORT,'RBAC catalog is migration-owned'); END;
CREATE TRIGGER guard_role_permission_insert BEFORE INSERT ON role_permission BEGIN SELECT RAISE(ABORT,'RBAC catalog is migration-owned'); END;
UPDATE app_user SET auth_version=auth_version+1 WHERE EXISTS(SELECT 1 FROM user_role ur WHERE ur.org_id=app_user.org_id AND ur.user_id=app_user.id AND ur.role_code IN ('OWNER','FINANCE','WAREHOUSE','SALESPERSON'));
CREATE TRIGGER s19_request_update BEFORE UPDATE ON delivery_signature_request WHEN TRUE BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_request_update');
END;
CREATE TRIGGER s19_request_delete BEFORE DELETE ON delivery_signature_request WHEN TRUE BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_request_delete');
END;
CREATE TRIGGER s19_request_replace BEFORE INSERT ON delivery_signature_request WHEN EXISTS(SELECT 1 FROM delivery_signature_request WHERE (id=NEW.id) OR (trace=NEW.trace)) BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_request_replace');
END;
CREATE TRIGGER s19_request_line_update BEFORE UPDATE ON delivery_signature_request_line WHEN TRUE BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_request_line_update');
END;
CREATE TRIGGER s19_request_line_delete BEFORE DELETE ON delivery_signature_request_line WHEN TRUE BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_request_line_delete');
END;
CREATE TRIGGER s19_request_line_replace BEFORE INSERT ON delivery_signature_request_line WHEN EXISTS(SELECT 1 FROM delivery_signature_request_line WHERE (signature_id=NEW.signature_id AND transit_line_id=NEW.transit_line_id) OR (signature_id=NEW.signature_id AND position=NEW.position)) BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_request_line_replace');
END;
CREATE TRIGGER s19_event_update BEFORE UPDATE ON delivery_signature_event WHEN TRUE BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_event_update');
END;
CREATE TRIGGER s19_event_delete BEFORE DELETE ON delivery_signature_event WHEN TRUE BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_event_delete');
END;
CREATE TRIGGER s19_event_replace BEFORE INSERT ON delivery_signature_event WHEN EXISTS(SELECT 1 FROM delivery_signature_event WHERE (signature_id=NEW.signature_id AND version=NEW.version) OR (trace=NEW.trace)) BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_event_replace');
END;
CREATE TRIGGER s19_command_update BEFORE UPDATE ON delivery_signature_command WHEN TRUE BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_command_update');
END;
CREATE TRIGGER s19_command_delete BEFORE DELETE ON delivery_signature_command WHEN TRUE BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_command_delete');
END;
CREATE TRIGGER s19_command_replace BEFORE INSERT ON delivery_signature_command WHEN EXISTS(SELECT 1 FROM delivery_signature_command WHERE (org_id=NEW.org_id AND project_id=NEW.project_id AND warehouse_id=NEW.warehouse_id AND actor_id=NEW.actor_id AND operation=NEW.operation AND idem_key=NEW.idem_key) OR (signature_id=NEW.signature_id AND version=NEW.version) OR (trace=NEW.trace)) BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_command_replace');
END;
CREATE TRIGGER s19_posting_update BEFORE UPDATE ON delivery_signature_posting WHEN TRUE BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_posting_update');
END;
CREATE TRIGGER s19_posting_delete BEFORE DELETE ON delivery_signature_posting WHEN TRUE BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_posting_delete');
END;
CREATE TRIGGER s19_posting_replace BEFORE INSERT ON delivery_signature_posting WHEN EXISTS(SELECT 1 FROM delivery_signature_posting WHERE (request_id=NEW.request_id) OR (posting_id=NEW.posting_id) OR (source_line_id=NEW.source_line_id) OR (trace=NEW.trace) OR (dispatch_id=NEW.dispatch_id AND settlement_version=NEW.settlement_version) OR (org_id=NEW.org_id AND project_id=NEW.project_id AND sale_line_id=NEW.sale_line_id AND recognition_version=NEW.recognition_version) OR (org_id=NEW.org_id AND project_id=NEW.project_id AND dispatch_id=NEW.dispatch_id AND proof_reference=NEW.proof_reference)) BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_posting_replace');
END;
CREATE TRIGGER s19_post_line_update BEFORE UPDATE ON delivery_signature_post_line WHEN TRUE BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_post_line_update');
END;
CREATE TRIGGER s19_post_line_delete BEFORE DELETE ON delivery_signature_post_line WHEN TRUE BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_post_line_delete');
END;
CREATE TRIGGER s19_post_line_replace BEFORE INSERT ON delivery_signature_post_line WHEN EXISTS(SELECT 1 FROM delivery_signature_post_line WHERE (request_id=NEW.request_id AND transit_line_id=NEW.transit_line_id) OR (transit_line_id=NEW.transit_line_id AND before_qty=NEW.before_qty)) BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_post_line_replace');
END;
CREATE TRIGGER s19_receivable_open_item_update BEFORE UPDATE ON receivable_open_item WHEN TRUE BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_receivable_open_item_update');
END;
CREATE TRIGGER s19_receivable_open_item_delete BEFORE DELETE ON receivable_open_item WHEN TRUE BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_receivable_open_item_delete');
END;
CREATE TRIGGER s19_receivable_open_item_replace BEFORE INSERT ON receivable_open_item WHEN EXISTS(SELECT 1 FROM receivable_open_item WHERE (id=NEW.id) OR (signature_id=NEW.signature_id) OR (posting_id=NEW.posting_id)) BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_receivable_open_item_replace');
END;
CREATE TRIGGER s19_request_source BEFORE INSERT ON delivery_signature_request WHEN NOT EXISTS(SELECT 1 FROM s19_dispatch_source s WHERE s.dispatch_id=NEW.dispatch_id AND s.org_id=NEW.org_id AND s.project_id=NEW.project_id AND s.warehouse_id=NEW.warehouse_id AND s.reservation_id=NEW.reservation_id AND s.sale_id=NEW.sale_id AND s.sale_line_id=NEW.sale_line_id AND s.sale_content_version=NEW.sale_content_version AND s.sale_approval_version=NEW.sale_approval_version AND s.customer_id=NEW.customer_id AND s.sku_id=NEW.sku_id AND s.base_unit_id=NEW.base_unit_id AND s.dispatched_ms<=NEW.created_ms AND s.dispatch_day<=NEW.actual_receipt_date AND NEW.actual_receipt_date<=strftime('%Y-%m-%d',(NEW.created_ms)/1000,'unixepoch','+8 hours')) BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_request_source');
END;
CREATE TRIGGER s19_request_line_source BEFORE INSERT ON delivery_signature_request_line WHEN EXISTS(SELECT 1 FROM delivery_signature_event WHERE signature_id=NEW.signature_id AND version=1) OR NOT EXISTS(SELECT 1 FROM delivery_signature_request r JOIN s19_transit_source t ON t.dispatch_id=r.dispatch_id WHERE r.id=NEW.signature_id AND t.transit_line_id=NEW.transit_line_id AND t.position=NEW.position AND NEW.qty_e3<=t.qty_e3 AND t.expiry_exclusive>r.actual_receipt_date AND (julianday(t.expiry_exclusive)-julianday(r.actual_receipt_date))>=t.minimum_remaining_days) BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_request_line_source');
END;
CREATE TRIGGER s19_event_seal BEFORE INSERT ON delivery_signature_event WHEN NOT EXISTS(SELECT 1 FROM delivery_signature_request r JOIN s19_dispatch_source s ON s.dispatch_id=r.dispatch_id
 LEFT JOIN delivery_signature_event prior ON prior.signature_id=r.id AND prior.version=NEW.version-1
 LEFT JOIN delivery_signature_event a ON a.signature_id=r.id AND a.version=2 AND a.operation='APPROVED'
 WHERE r.id=NEW.signature_id AND NEW.occurred_ms>=r.created_ms AND NEW.occurred_ms>=s.dispatched_ms AND NEW.occurred_ms>=COALESCE((SELECT MAX(last_event_ms) FROM signature_guard g WHERE g.org_id=r.org_id AND g.project_id=r.project_id AND g.sale_line_id=r.sale_line_id),s.dispatched_ms)
 AND ((NEW.version=1 AND NEW.actor_id=r.maker_id AND NEW.trace=r.trace AND NEW.occurred_ms=r.created_ms AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='delivery.sign'
  WHERE u.org_id=r.org_id AND u.id=NEW.actor_id AND u.enabled=1 AND ur.role_code IN ('WAREHOUSE','SALESPERSON') AND (ur.role_code='OWNER' OR EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code)) AND (ur.role_code<>'SALESPERSON' OR u.id=s.requester_id))
 AND r.expected_settlement_version=(SELECT COUNT(*) FROM delivery_signature_posting x JOIN posting_event p ON p.id=x.posting_id WHERE x.dispatch_id=r.dispatch_id) AND NOT EXISTS(SELECT 1 FROM delivery_signature_posting x WHERE x.dispatch_id=r.dispatch_id AND x.proof_reference=r.proof_reference AND x.request_id<>r.id) AND NOT EXISTS(SELECT 1 FROM delivery_signature_request_line q JOIN s19_transit_source t ON t.transit_line_id=q.transit_line_id WHERE q.signature_id=r.id AND q.qty_e3>t.qty_e3-COALESCE((SELECT SUM(l.qty_e3) FROM delivery_signature_post_line l JOIN delivery_signature_posting x ON x.request_id=l.request_id JOIN posting_event pp ON pp.id=x.posting_id WHERE l.transit_line_id=q.transit_line_id),0))
 AND r.line_count=(SELECT COUNT(*) FROM delivery_signature_request_line l WHERE l.signature_id=r.id) AND r.qty_e3=(SELECT SUM(qty_e3) FROM delivery_signature_request_line l WHERE l.signature_id=r.id))
 OR (NEW.version=2 AND prior.operation='REQUESTED' AND NEW.occurred_ms>=prior.occurred_ms AND
 ((NEW.operation='CANCELLED' AND NEW.actor_id=r.maker_id AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='delivery.sign'
  WHERE u.org_id=r.org_id AND u.id=NEW.actor_id AND u.enabled=1 AND ur.role_code IN ('WAREHOUSE','SALESPERSON') AND (ur.role_code='OWNER' OR EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code)) AND (ur.role_code<>'SALESPERSON' OR u.id=s.requester_id))) OR (NEW.operation IN ('APPROVED','REJECTED') AND NEW.actor_id<>r.maker_id AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='delivery.signature.review'
  WHERE u.org_id=r.org_id AND u.id=NEW.actor_id AND u.enabled=1 AND ur.role_code IN ('OWNER') AND (ur.role_code='OWNER' OR EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code)))
 AND (NEW.operation='REJECTED' OR (EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='delivery.sign'
  WHERE u.org_id=r.org_id AND u.id=r.maker_id AND u.enabled=1 AND ur.role_code IN ('WAREHOUSE','SALESPERSON') AND (ur.role_code='OWNER' OR EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code)) AND (ur.role_code<>'SALESPERSON' OR u.id=s.requester_id)) AND r.expected_settlement_version=(SELECT COUNT(*) FROM delivery_signature_posting x JOIN posting_event p ON p.id=x.posting_id WHERE x.dispatch_id=r.dispatch_id) AND NOT EXISTS(SELECT 1 FROM delivery_signature_request_line q JOIN s19_transit_source t ON t.transit_line_id=q.transit_line_id WHERE q.signature_id=r.id AND q.qty_e3>t.qty_e3-COALESCE((SELECT SUM(l.qty_e3) FROM delivery_signature_post_line l JOIN delivery_signature_posting x ON x.request_id=l.request_id JOIN posting_event pp ON pp.id=x.posting_id WHERE l.transit_line_id=q.transit_line_id),0)) AND NOT EXISTS(SELECT 1 FROM delivery_signature_posting x WHERE x.dispatch_id=r.dispatch_id AND x.proof_reference=r.proof_reference AND x.request_id<>r.id))))))
 OR (NEW.version=3 AND prior.operation='APPROVED' AND NEW.occurred_ms>=prior.occurred_ms AND NEW.actor_id<>r.maker_id AND
 ((NEW.operation='VOIDED' AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='delivery.signature.review'
  WHERE u.org_id=r.org_id AND u.id=NEW.actor_id AND u.enabled=1 AND ur.role_code IN ('OWNER') AND (ur.role_code='OWNER' OR EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code)))) OR (NEW.operation='POSTED' AND NEW.actor_id<>a.actor_id AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='delivery.signature.post'
  WHERE u.org_id=r.org_id AND u.id=NEW.actor_id AND u.enabled=1 AND ur.role_code IN ('FINANCE') AND (ur.role_code='OWNER' OR EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code))) AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='delivery.sign'
  WHERE u.org_id=r.org_id AND u.id=r.maker_id AND u.enabled=1 AND ur.role_code IN ('WAREHOUSE','SALESPERSON') AND (ur.role_code='OWNER' OR EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code)) AND (ur.role_code<>'SALESPERSON' OR u.id=s.requester_id)) AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='delivery.signature.review'
  WHERE u.org_id=r.org_id AND u.id=a.actor_id AND u.enabled=1 AND ur.role_code IN ('OWNER') AND (ur.role_code='OWNER' OR EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code)))
 AND EXISTS(SELECT 1 FROM delivery_signature_posting x WHERE x.request_id=r.id AND x.actor_id=NEW.actor_id AND x.occurred_ms=NEW.occurred_ms AND x.business_day=NEW.business_day AND x.trace=NEW.trace)))))) BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_event_seal');
END;
CREATE TRIGGER s19_post_prepare BEFORE INSERT ON delivery_signature_posting WHEN EXISTS(SELECT 1 FROM posting_event p WHERE p.id=NEW.posting_id OR p.source_line_id=NEW.source_line_id) OR NOT EXISTS(
 SELECT 1 FROM delivery_signature_request r JOIN delivery_signature_event e ON e.signature_id=r.id AND e.version=2 AND e.operation='APPROVED'
 JOIN s19_dispatch_source s ON s.dispatch_id=r.dispatch_id JOIN doc_header h ON h.id=r.id JOIN doc_line l ON l.id=NEW.source_line_id AND l.header_id=h.id
 WHERE r.id=NEW.request_id AND NEW.org_id=r.org_id AND NEW.project_id=r.project_id AND NEW.warehouse_id=r.warehouse_id AND NEW.dispatch_id=r.dispatch_id AND NEW.sale_line_id=r.sale_line_id AND NEW.proof_reference=r.proof_reference AND NEW.qty_e3=r.qty_e3
 AND h.org_id=r.org_id AND h.project_id=r.project_id AND h.doc_type='DELIVERY_SIGNATURE' AND h.doc_no='SIGN-'||r.id AND h.status='APPROVED' AND h.maker_id=r.maker_id AND h.approver_id=e.actor_id
 AND l.org_id=r.org_id AND l.project_id=r.project_id AND NEW.occurred_ms>=e.occurred_ms AND NEW.occurred_ms>=COALESCE((SELECT MAX(last_event_ms) FROM signature_guard g WHERE g.org_id=r.org_id AND g.project_id=r.project_id AND g.sale_line_id=r.sale_line_id),s.dispatched_ms)
 AND NEW.settlement_version=r.expected_settlement_version+1 AND NEW.settlement_version=1+(SELECT COUNT(*) FROM delivery_signature_posting x JOIN posting_event p ON p.id=x.posting_id WHERE x.dispatch_id=r.dispatch_id) AND NOT EXISTS(SELECT 1 FROM delivery_signature_posting x WHERE x.dispatch_id=r.dispatch_id AND x.proof_reference=r.proof_reference AND x.request_id<>r.id) AND NOT EXISTS(SELECT 1 FROM delivery_signature_request_line q JOIN s19_transit_source t ON t.transit_line_id=q.transit_line_id WHERE q.signature_id=r.id AND q.qty_e3>t.qty_e3-COALESCE((SELECT SUM(l.qty_e3) FROM delivery_signature_post_line l JOIN delivery_signature_posting x ON x.request_id=l.request_id JOIN posting_event pp ON pp.id=x.posting_id WHERE l.transit_line_id=q.transit_line_id),0))
 AND NOT EXISTS(SELECT 1 FROM delivery_signature_event term WHERE term.signature_id=r.id AND term.version=3)) BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_post_prepare');
END;
CREATE TRIGGER s19_post_line_source BEFORE INSERT ON delivery_signature_post_line WHEN EXISTS(SELECT 1 FROM delivery_signature_posting h JOIN posting_event p ON p.id=h.posting_id WHERE h.request_id=NEW.request_id) OR NOT EXISTS(SELECT 1 FROM delivery_signature_posting h JOIN s19_transit_source t ON t.dispatch_id=h.dispatch_id AND t.transit_line_id=NEW.transit_line_id
 WHERE h.request_id=NEW.request_id AND t.out_move_id=NEW.out_move_id AND t.lot_id=NEW.lot_id AND NEW.after_qty<=t.qty_e3 AND NEW.after_cost<=t.cost_cents
 AND NEW.before_qty=COALESCE((SELECT MAX(x.after_qty) FROM delivery_signature_post_line x WHERE x.transit_line_id=NEW.transit_line_id),0)
 AND NEW.before_cost=COALESCE((SELECT MAX(x.after_cost) FROM delivery_signature_post_line x WHERE x.transit_line_id=NEW.transit_line_id),0)
 AND NOT EXISTS(WITH RECURSIVE inp(knd,c,x,d,expected) AS (VALUES(0,t.cost_cents,NEW.before_qty,t.qty_e3,NEW.before_cost),(1,t.cost_cents,NEW.after_qty,t.qty_e3,NEW.after_cost)),
  calc(knd,c,x,d,expected,k,aq,ar,bq,br) AS (
  SELECT knd,c,x,d,expected,x,0,0,0,c%d FROM inp
  UNION ALL SELECT knd,c,x,d,expected,k/2,
    aq+CASE WHEN k%2=1 THEN bq+CASE WHEN ar>=d-br THEN 1 ELSE 0 END ELSE 0 END,
    CASE WHEN k%2=0 THEN ar WHEN ar>=d-br THEN ar-(d-br) ELSE ar+br END,
    CASE WHEN k>=2 THEN bq+bq+CASE WHEN br>=d-br THEN 1 ELSE 0 END ELSE bq END,
    CASE WHEN k>=2 THEN CASE WHEN br>=d-br THEN br-(d-br) ELSE br+br END ELSE br END
  FROM calc WHERE k>0)
  SELECT 1 FROM calc WHERE k=0 AND expected<>(c/d)*x+aq+CASE WHEN ar>=d/2+d%2 THEN 1 ELSE 0 END)) BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_post_line_source');
END;
CREATE TRIGGER s19_ar_source BEFORE INSERT ON receivable_open_item WHEN NOT EXISTS(SELECT 1 FROM delivery_signature_posting h JOIN delivery_signature_request r ON r.id=h.request_id WHERE h.request_id=NEW.signature_id AND h.posting_id=NEW.posting_id AND h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND r.customer_id=NEW.customer_id AND h.gross_cents=NEW.original_gross_cents AND NOT EXISTS(SELECT 1 FROM posting_event p WHERE p.id=h.posting_id)) BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_ar_source');
END;
DROP TRIGGER seal_posting_event;

CREATE TRIGGER seal_posting_event BEFORE INSERT ON posting_event
WHEN NOT EXISTS (SELECT 1 FROM doc_line l JOIN doc_header h ON h.id=l.header_id AND h.org_id=l.org_id AND h.project_id=l.project_id WHERE l.id=NEW.source_line_id AND l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND h.status='APPROVED' AND h.maker_id<>NEW.actor_id AND h.approver_id<>NEW.actor_id) OR (NOT EXISTS (SELECT 1 FROM journal_event j WHERE j.posting_id=NEW.id AND j.org_id=NEW.org_id AND j.project_id=NEW.project_id) AND NOT (NEW.event_kind='STOCK_DISPATCH_POSTED' AND EXISTS(SELECT 1 FROM stock_dispatch d WHERE d.id=NEW.occurrence AND d.posting_id=NEW.id AND d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.qty_e3>0 AND d.cost_cents=0)) AND NOT (NEW.event_kind='DELIVERY_SIGNATURE_POSTED' AND EXISTS(SELECT 1 FROM delivery_signature_posting h WHERE h.request_id=NEW.occurrence AND h.posting_id=NEW.id AND h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.qty_e3>0 AND h.gross_cents=0 AND h.cost_cents=0))) OR NOT EXISTS (SELECT 1 FROM idempotency i WHERE i.posting_id=NEW.id AND i.org_id=NEW.org_id AND i.project_id=NEW.project_id AND i.actor_id=NEW.actor_id AND i.operation=NEW.event_kind AND i.request_hash=NEW.request_hash) OR NOT EXISTS (SELECT 1 FROM outbox o WHERE o.posting_id=NEW.id AND o.org_id=NEW.org_id AND o.project_id=NEW.project_id)
BEGIN SELECT RAISE(ABORT,'posting requires approval, separate actor and complete children'); END;
CREATE TRIGGER s19_typed_seal BEFORE INSERT ON posting_event WHEN (NEW.event_kind='DELIVERY_SIGNATURE_POSTED' OR EXISTS(SELECT 1 FROM delivery_signature_posting WHERE posting_id=NEW.id) OR EXISTS(SELECT 1 FROM doc_line l JOIN doc_header h ON h.id=l.header_id WHERE l.id=NEW.source_line_id AND h.doc_type='DELIVERY_SIGNATURE')) AND NOT EXISTS(SELECT 1 FROM delivery_signature_posting h JOIN delivery_signature_request r ON r.id=h.request_id JOIN s19_dispatch_source s ON s.dispatch_id=r.dispatch_id
 JOIN delivery_signature_event a ON a.signature_id=r.id AND a.version=2 AND a.operation='APPROVED'
 JOIN delivery_signature_event e ON e.signature_id=r.id AND e.version=3 AND e.operation='POSTED'
 JOIN delivery_signature_command c ON c.signature_id=r.id AND c.version=3
 JOIN doc_header d ON d.id=r.id JOIN doc_line l ON l.id=h.source_line_id AND l.header_id=d.id
 JOIN idempotency i ON i.posting_id=h.posting_id AND i.org_id=h.org_id AND i.project_id=h.project_id
 WHERE NEW.event_kind='DELIVERY_SIGNATURE_POSTED' AND h.request_id=NEW.occurrence AND h.posting_id=NEW.id AND h.source_line_id=NEW.source_line_id AND h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.actor_id=NEW.actor_id AND h.business_day=NEW.business_day AND h.request_hash=NEW.request_hash AND NEW.posted_at=strftime('%Y-%m-%dT%H:%M:%S',(h.occurred_ms)/1000,'unixepoch')||printf('.%03dZ',(h.occurred_ms)%1000)
 AND h.org_id=r.org_id AND h.project_id=r.project_id AND h.warehouse_id=r.warehouse_id AND h.dispatch_id=r.dispatch_id AND h.sale_line_id=r.sale_line_id AND h.proof_reference=r.proof_reference AND h.qty_e3=r.qty_e3
 AND d.org_id=r.org_id AND d.project_id=r.project_id AND d.doc_type='DELIVERY_SIGNATURE' AND d.doc_no='SIGN-'||r.id AND d.status='APPROVED' AND d.maker_id=r.maker_id AND d.approver_id=a.actor_id AND l.org_id=r.org_id AND l.project_id=r.project_id
 AND h.actor_id=e.actor_id AND h.occurred_ms=e.occurred_ms AND h.trace=e.trace AND h.request_hash=c.request_hash AND c.actor_id=e.actor_id AND c.operation=e.operation AND c.trace=e.trace AND c.idem_key=i.idem_key AND i.operation=NEW.event_kind AND i.actor_id=h.actor_id AND i.request_hash=h.request_hash
 AND h.settlement_version=r.expected_settlement_version+1 AND h.settlement_version=1+(SELECT COUNT(*) FROM delivery_signature_posting x JOIN posting_event p ON p.id=x.posting_id WHERE x.dispatch_id=r.dispatch_id)
 AND h.recognition_version=1+COALESCE((SELECT generation FROM signature_guard g WHERE g.org_id=r.org_id AND g.project_id=r.project_id AND g.sale_line_id=r.sale_line_id),0)
 AND h.occurred_ms>=COALESCE((SELECT MAX(last_event_ms) FROM signature_guard g WHERE g.org_id=r.org_id AND g.project_id=r.project_id AND g.sale_line_id=r.sale_line_id),s.dispatched_ms)
 AND h.before_qty=COALESCE((SELECT x.after_qty FROM delivery_signature_posting x JOIN posting_event p ON p.id=x.posting_id WHERE x.org_id=r.org_id AND x.project_id=r.project_id AND x.sale_line_id=r.sale_line_id ORDER BY x.recognition_version DESC LIMIT 1),0)
 AND h.after_qty<=s.approved_qty AND h.gross_after<=s.approved_gross AND h.net_after<=s.approved_net AND NOT EXISTS(WITH RECURSIVE inp(knd,c,x,d,expected) AS (VALUES(0,s.approved_gross,h.before_qty,s.approved_qty,h.gross_before),(1,s.approved_gross,h.after_qty,s.approved_qty,h.gross_after),(2,s.approved_net,h.gross_before,s.approved_gross,h.net_before),(3,s.approved_net,h.gross_after,s.approved_gross,h.net_after)),
  calc(knd,c,x,d,expected,k,aq,ar,bq,br) AS (
  SELECT knd,c,x,d,expected,x,0,0,0,c%d FROM inp
  UNION ALL SELECT knd,c,x,d,expected,k/2,
    aq+CASE WHEN k%2=1 THEN bq+CASE WHEN ar>=d-br THEN 1 ELSE 0 END ELSE 0 END,
    CASE WHEN k%2=0 THEN ar WHEN ar>=d-br THEN ar-(d-br) ELSE ar+br END,
    CASE WHEN k>=2 THEN bq+bq+CASE WHEN br>=d-br THEN 1 ELSE 0 END ELSE bq END,
    CASE WHEN k>=2 THEN CASE WHEN br>=d-br THEN br-(d-br) ELSE br+br END ELSE br END
  FROM calc WHERE k>0)
  SELECT 1 FROM calc WHERE k=0 AND expected<>(c/d)*x+aq+CASE WHEN ar>=d/2+d%2 THEN 1 ELSE 0 END)
 AND (SELECT COUNT(*) FROM delivery_signature_post_line q WHERE q.request_id=r.id)=r.line_count AND h.qty_e3=(SELECT SUM(q.qty_e3) FROM delivery_signature_post_line q WHERE q.request_id=r.id) AND h.cost_cents=(SELECT SUM(q.cost_cents) FROM delivery_signature_post_line q WHERE q.request_id=r.id)
 AND ((h.gross_cents=0 AND NOT EXISTS(SELECT 1 FROM receivable_open_item WHERE signature_id=r.id)) OR (h.gross_cents>0 AND EXISTS(SELECT 1 FROM receivable_open_item z WHERE z.signature_id=r.id AND z.posting_id=h.posting_id AND z.original_gross_cents=h.gross_cents AND z.org_id=r.org_id AND z.project_id=r.project_id AND z.customer_id=r.customer_id)))
 AND ((h.gross_cents+h.cost_cents=0 AND NOT EXISTS(SELECT 1 FROM journal_event j WHERE j.posting_id=h.posting_id) AND NOT EXISTS(SELECT 1 FROM journal_line j WHERE j.posting_id=h.posting_id)) OR
 (h.gross_cents+h.cost_cents>0 AND EXISTS(SELECT 1 FROM journal_event j WHERE j.posting_id=h.posting_id AND j.total_cents=h.gross_cents+h.cost_cents AND j.line_count=(SELECT COUNT(*) FROM s19_expected_journal z WHERE z.request_id=r.id))
 AND (SELECT COUNT(*) FROM journal_line j WHERE j.posting_id=h.posting_id)=(SELECT COUNT(*) FROM s19_expected_journal z WHERE z.request_id=r.id)
 AND NOT EXISTS(SELECT 1 FROM s19_expected_journal z WHERE z.request_id=r.id AND NOT EXISTS(SELECT 1 FROM journal_line j WHERE j.posting_id=z.posting_id AND j.org_id=z.org_id AND j.project_id=z.project_id AND j.line_no=z.line_no AND j.account_code=z.account_code AND j.debit_cents=z.debit_cents AND j.credit_cents=z.credit_cents AND j.currency='CNY'))))) BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_typed_seal');
END;
CREATE TRIGGER s19_late_journal_event BEFORE INSERT ON journal_event WHEN EXISTS(SELECT 1 FROM posting_event WHERE id=NEW.posting_id AND event_kind='DELIVERY_SIGNATURE_POSTED') BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_late_journal_event');
END;
CREATE TRIGGER s19_late_journal_line BEFORE INSERT ON journal_line WHEN EXISTS(SELECT 1 FROM posting_event WHERE id=NEW.posting_id AND event_kind='DELIVERY_SIGNATURE_POSTED') BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_late_journal_line');
END;
CREATE TRIGGER s19_guard_insert BEFORE INSERT ON signature_guard WHEN EXISTS(SELECT 1 FROM signature_guard g WHERE g.org_id=NEW.org_id AND g.project_id=NEW.project_id AND g.sale_line_id=NEW.sale_line_id) OR NOT EXISTS(SELECT 1 FROM delivery_signature_posting h JOIN posting_event p ON p.id=h.posting_id WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.sale_line_id=NEW.sale_line_id AND h.recognition_version=NEW.generation AND h.trace=NEW.last_trace AND h.occurred_ms=NEW.last_event_ms AND NOT EXISTS(SELECT 1 FROM delivery_signature_posting z JOIN posting_event p2 ON p2.id=z.posting_id WHERE z.org_id=h.org_id AND z.project_id=h.project_id AND z.sale_line_id=h.sale_line_id AND z.recognition_version>h.recognition_version)) BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_guard_insert');
END;
CREATE TRIGGER s19_guard_update BEFORE UPDATE ON signature_guard WHEN NEW.org_id<>OLD.org_id OR NEW.project_id<>OLD.project_id OR NEW.sale_line_id<>OLD.sale_line_id OR NEW.generation<>OLD.generation+1 OR NEW.last_event_ms<OLD.last_event_ms OR NOT EXISTS(SELECT 1 FROM delivery_signature_posting h JOIN posting_event p ON p.id=h.posting_id WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.sale_line_id=NEW.sale_line_id AND h.recognition_version=NEW.generation AND h.trace=NEW.last_trace AND h.occurred_ms=NEW.last_event_ms AND NOT EXISTS(SELECT 1 FROM delivery_signature_posting z JOIN posting_event p2 ON p2.id=z.posting_id WHERE z.org_id=h.org_id AND z.project_id=h.project_id AND z.sale_line_id=h.sale_line_id AND z.recognition_version>h.recognition_version)) BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_guard_update');
END;
CREATE TRIGGER s19_guard_delete BEFORE DELETE ON signature_guard WHEN TRUE BEGIN
SELECT RAISE(ABORT,'Invalid signature: s19_guard_delete');
END;
CREATE TRIGGER s19_advance AFTER INSERT ON posting_event WHEN NEW.event_kind='DELIVERY_SIGNATURE_POSTED' BEGIN UPDATE signature_guard SET generation=h.recognition_version,last_event_ms=h.occurred_ms,last_trace=h.trace FROM delivery_signature_posting h WHERE h.posting_id=NEW.id AND signature_guard.org_id=h.org_id AND signature_guard.project_id=h.project_id AND signature_guard.sale_line_id=h.sale_line_id;
 INSERT INTO signature_guard(org_id,project_id,sale_line_id,generation,last_event_ms,last_trace) SELECT h.org_id,h.project_id,h.sale_line_id,h.recognition_version,h.occurred_ms,h.trace FROM delivery_signature_posting h WHERE h.posting_id=NEW.id AND NOT EXISTS(SELECT 1 FROM signature_guard g WHERE g.org_id=h.org_id AND g.project_id=h.project_id AND g.sale_line_id=h.sale_line_id); END;
COMMIT;
