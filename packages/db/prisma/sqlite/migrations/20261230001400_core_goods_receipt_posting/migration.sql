-- OA-014-A: actual goods receipt, cost layer, stock IN and payable in a single existing posting seal.
PRAGMA recursive_triggers=ON;
BEGIN;
CREATE TABLE goods_receipt (
 id TEXT NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 warehouse_id TEXT NOT NULL,
 doc_type TEXT NOT NULL CHECK(doc_type IN ('GOODS_RECEIPT')),
 source_line_id TEXT NOT NULL,
 line_no INTEGER NOT NULL CHECK(typeof(line_no)='integer' AND line_no BETWEEN 1 AND 1),
 maker_id TEXT NOT NULL,
 approver_id TEXT NOT NULL,
 actor_id TEXT NOT NULL,
 disposition_id TEXT NOT NULL,
 approval_version BIGINT NOT NULL CHECK(typeof(approval_version)='integer' AND approval_version BETWEEN 1 AND 9223372036854775807),
 approval_operation TEXT NOT NULL CHECK(approval_operation IN ('APPROVED')),
 receipt_id TEXT NOT NULL,
 receipt_content_version INTEGER NOT NULL CHECK(typeof(receipt_content_version)='integer' AND receipt_content_version BETWEEN 1 AND 2147483647),
 split_id TEXT NOT NULL,
 po_id TEXT NOT NULL,
 po_content_version INTEGER NOT NULL CHECK(typeof(po_content_version)='integer' AND po_content_version BETWEEN 1 AND 2147483647),
 po_line_id TEXT NOT NULL,
 sku_id TEXT NOT NULL,
 lot_id TEXT NOT NULL,
 supplier_id TEXT NOT NULL,
 base_unit_id TEXT NOT NULL,
 base_unit_version BIGINT NOT NULL CHECK(typeof(base_unit_version)='integer' AND base_unit_version BETWEEN 1 AND 9223372036854775807),
 policy_version BIGINT NOT NULL CHECK(typeof(policy_version)='integer' AND policy_version BETWEEN 1 AND 9223372036854775807),
 bucket TEXT NOT NULL CHECK(bucket IN ('QUALIFIED','QUARANTINE')),
 cost_basis TEXT NOT NULL CHECK(cost_basis IN ('GROSS_CENTS','NET_CENTS')),
 capture_day TEXT NOT NULL CHECK(length(capture_day)=10 AND capture_day>='0001-01-01' AND capture_day<='9999-12-31' AND date(capture_day,'+0 days') IS NOT NULL AND date(capture_day,'+0 days')=capture_day),
 post_day TEXT NOT NULL CHECK(length(post_day)=10 AND post_day>='0001-01-01' AND post_day<='9999-12-31' AND date(post_day,'+0 days') IS NOT NULL AND date(post_day,'+0 days')=post_day),
 posted_ms BIGINT NOT NULL CHECK(typeof(posted_ms)='integer' AND posted_ms BETWEEN 0 AND 253402185599999),
 posted_at TEXT NOT NULL,
 approved_qty_e3 BIGINT NOT NULL CHECK(typeof(approved_qty_e3)='integer' AND approved_qty_e3 BETWEEN 1 AND 9223372036854775807),
 qty_e3 BIGINT NOT NULL CHECK(typeof(qty_e3)='integer' AND qty_e3 BETWEEN 1 AND 9223372036854775807),
 disposition_before_e3 BIGINT NOT NULL CHECK(typeof(disposition_before_e3)='integer' AND disposition_before_e3 BETWEEN 0 AND 9223372036854775807),
 po_qty_e3 BIGINT NOT NULL CHECK(typeof(po_qty_e3)='integer' AND po_qty_e3 BETWEEN 1 AND 9223372036854775807),
 source_before_e3 BIGINT NOT NULL CHECK(typeof(source_before_e3)='integer' AND source_before_e3 BETWEEN 0 AND 9223372036854775807),
 source_after_e3 BIGINT NOT NULL CHECK(typeof(source_after_e3)='integer' AND source_after_e3 BETWEEN 1 AND 9223372036854775807),
 po_gross_cents BIGINT NOT NULL CHECK(typeof(po_gross_cents)='integer' AND po_gross_cents BETWEEN 1 AND 9223372036854775807),
 po_net_cents BIGINT NOT NULL CHECK(typeof(po_net_cents)='integer' AND po_net_cents BETWEEN 1 AND 9223372036854775807),
 po_tax_cents BIGINT NOT NULL CHECK(typeof(po_tax_cents)='integer' AND po_tax_cents BETWEEN 0 AND 9223372036854775807),
 gross_before BIGINT NOT NULL CHECK(typeof(gross_before)='integer' AND gross_before BETWEEN 0 AND 9223372036854775807),
 gross_after BIGINT NOT NULL CHECK(typeof(gross_after)='integer' AND gross_after BETWEEN 0 AND 9223372036854775807),
 net_before BIGINT NOT NULL CHECK(typeof(net_before)='integer' AND net_before BETWEEN 0 AND 9223372036854775807),
 net_after BIGINT NOT NULL CHECK(typeof(net_after)='integer' AND net_after BETWEEN 0 AND 9223372036854775807),
 gross_cents BIGINT NOT NULL CHECK(typeof(gross_cents)='integer' AND gross_cents BETWEEN 1 AND 9223372036854775807),
 net_cents BIGINT NOT NULL CHECK(typeof(net_cents)='integer' AND net_cents BETWEEN 0 AND 9223372036854775807),
 tax_cents BIGINT NOT NULL CHECK(typeof(tax_cents)='integer' AND tax_cents BETWEEN 0 AND 9223372036854775807),
 cost_cents BIGINT NOT NULL CHECK(typeof(cost_cents)='integer' AND cost_cents BETWEEN 1 AND 9223372036854775807),
 posting_id TEXT NOT NULL CHECK(length(posting_id)=36 AND substr(posting_id,9,1)='-' AND substr(posting_id,14,1)='-' AND substr(posting_id,19,1)='-' AND substr(posting_id,24,1)='-' AND length(replace(posting_id,'-',''))=32 AND replace(posting_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 layer_id TEXT NOT NULL CHECK(length(layer_id)=36 AND substr(layer_id,9,1)='-' AND substr(layer_id,14,1)='-' AND substr(layer_id,19,1)='-' AND substr(layer_id,24,1)='-' AND length(replace(layer_id,'-',''))=32 AND replace(layer_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 move_id TEXT NOT NULL CHECK(length(move_id)=36 AND substr(move_id,9,1)='-' AND substr(move_id,14,1)='-' AND substr(move_id,19,1)='-' AND substr(move_id,24,1)='-' AND length(replace(move_id,'-',''))=32 AND replace(move_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 payable_id TEXT NOT NULL CHECK(length(payable_id)=36 AND substr(payable_id,9,1)='-' AND substr(payable_id,14,1)='-' AND substr(payable_id,19,1)='-' AND substr(payable_id,24,1)='-' AND length(replace(payable_id,'-',''))=32 AND replace(payable_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 request_id TEXT NOT NULL CHECK(length(request_id)=36 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 request_hash TEXT NOT NULL CHECK(length(request_hash)=64 AND request_hash NOT GLOB '*[^0-9a-f]*'),
 CONSTRAINT gr_goodsreceipt_pk PRIMARY KEY(id),
 CONSTRAINT gr_scope_uk UNIQUE(org_id,project_id,id),
 CONSTRAINT gr_post_uk UNIQUE(posting_id),
 CONSTRAINT gr_line_uk UNIQUE(source_line_id),
 CONSTRAINT gr_req_uk UNIQUE(request_id),
 CONSTRAINT gr_layer_uk UNIQUE(org_id,project_id,id,layer_id,posting_id),
 CONSTRAINT gr_move_uk UNIQUE(org_id,project_id,id,move_id,posting_id),
 CONSTRAINT gr_ap_uk UNIQUE(org_id,project_id,id,payable_id,posting_id),
 CHECK(maker_id<>approver_id AND actor_id<>maker_id AND actor_id<>approver_id),
 CHECK(qty_e3<=approved_qty_e3 AND disposition_before_e3<=approved_qty_e3-qty_e3),
 CHECK(source_before_e3<=po_qty_e3 AND qty_e3<=po_qty_e3-source_before_e3 AND source_after_e3-source_before_e3=qty_e3),
 CHECK(po_net_cents<=po_gross_cents AND po_tax_cents=po_gross_cents-po_net_cents),
 CHECK(gross_before<=gross_after AND gross_after<=po_gross_cents AND net_before<=net_after AND net_after<=po_net_cents AND net_before<=gross_before AND net_after<=gross_after),
 CHECK(gross_after-gross_before=gross_cents AND net_after-net_before=net_cents AND net_cents<=gross_cents AND tax_cents=gross_cents-net_cents AND cost_cents=CASE WHEN cost_basis='GROSS_CENTS' THEN gross_cents ELSE net_cents END),
 CHECK(post_day=strftime('%Y-%m-%d',posted_ms/1000,'unixepoch','+8 hours')),
 CHECK(capture_day<=post_day),
 CONSTRAINT gr_head_fk FOREIGN KEY(org_id,project_id,id) REFERENCES doc_header(org_id,project_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT gr_line_fk FOREIGN KEY(org_id,project_id,id,source_line_id,line_no) REFERENCES doc_line(org_id,project_id,header_id,id,line_no) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT gr_dispo_fk FOREIGN KEY(org_id,project_id,disposition_id) REFERENCES receipt_disposition(org_id,project_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT gr_approve_fk FOREIGN KEY(org_id,project_id,disposition_id,approval_version,approver_id,approval_operation) REFERENCES receipt_disposition_event(org_id,project_id,disposition_id,event_version,actor_id,operation) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT gr_d1_fk FOREIGN KEY(org_id,project_id,receipt_id,receipt_content_version,split_id,lot_id) REFERENCES receipt_arrival_fact(org_id,project_id,header_id,content_version,line_id,lot_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT gr_po_fk FOREIGN KEY(org_id,project_id,po_id,po_content_version,po_line_id) REFERENCES purchase_order_revision_line(org_id,project_id,header_id,content_version,line_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT gr_actor_fk FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT gr_maker_fk FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT gr_owner_fk FOREIGN KEY(org_id,approver_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT gr_post_fk FOREIGN KEY(org_id,project_id,posting_id) REFERENCES posting_event(org_id,project_id,id) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE goods_receipt_source_guard (
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 po_id TEXT NOT NULL,
 po_content_version INTEGER NOT NULL CHECK(typeof(po_content_version)='integer' AND po_content_version BETWEEN 1 AND 2147483647),
 po_line_id TEXT NOT NULL,
 generation BIGINT NOT NULL CHECK(typeof(generation)='integer' AND generation BETWEEN 1 AND 9223372036854775807),
 CONSTRAINT gr_goodsreceiptsourceguard_pk PRIMARY KEY(org_id,project_id,po_id,po_content_version,po_line_id),
 CONSTRAINT gr_guard_fk FOREIGN KEY(org_id,project_id,po_id,po_content_version,po_line_id) REFERENCES purchase_order_revision_line(org_id,project_id,header_id,content_version,line_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE TABLE cost_layer (
 id TEXT NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 receipt_id TEXT NOT NULL,
 posting_id TEXT NOT NULL,
 warehouse_id TEXT NOT NULL,
 stock_project_id TEXT NOT NULL,
 disposition_id TEXT NOT NULL,
 po_id TEXT NOT NULL,
 po_content_version INTEGER NOT NULL CHECK(typeof(po_content_version)='integer' AND po_content_version BETWEEN 1 AND 2147483647),
 po_line_id TEXT NOT NULL,
 lot_id TEXT NOT NULL,
 sku_id TEXT NOT NULL,
 base_unit_id TEXT NOT NULL,
 base_unit_version BIGINT NOT NULL CHECK(typeof(base_unit_version)='integer' AND base_unit_version BETWEEN 1 AND 9223372036854775807),
 capture_day TEXT NOT NULL CHECK(length(capture_day)=10 AND capture_day>='0001-01-01' AND capture_day<='9999-12-31' AND date(capture_day,'+0 days') IS NOT NULL AND date(capture_day,'+0 days')=capture_day),
 post_day TEXT NOT NULL CHECK(length(post_day)=10 AND post_day>='0001-01-01' AND post_day<='9999-12-31' AND date(post_day,'+0 days') IS NOT NULL AND date(post_day,'+0 days')=post_day),
 qty_e3 BIGINT NOT NULL CHECK(typeof(qty_e3)='integer' AND qty_e3 BETWEEN 1 AND 9223372036854775807),
 bucket TEXT NOT NULL CHECK(bucket IN ('QUALIFIED','QUARANTINE')),
 cost_basis TEXT NOT NULL CHECK(cost_basis IN ('GROSS_CENTS','NET_CENTS')),
 gross_cents BIGINT NOT NULL CHECK(typeof(gross_cents)='integer' AND gross_cents BETWEEN 1 AND 9223372036854775807),
 net_cents BIGINT NOT NULL CHECK(typeof(net_cents)='integer' AND net_cents BETWEEN 0 AND 9223372036854775807),
 tax_cents BIGINT NOT NULL CHECK(typeof(tax_cents)='integer' AND tax_cents BETWEEN 0 AND 9223372036854775807),
 cost_cents BIGINT NOT NULL CHECK(typeof(cost_cents)='integer' AND cost_cents BETWEEN 1 AND 9223372036854775807),
 CONSTRAINT gr_costlayer_pk PRIMARY KEY(id),
 CONSTRAINT gr_cl_post_uk UNIQUE(posting_id),
 CONSTRAINT gr_cl_scope_uk UNIQUE(org_id,project_id,receipt_id,id,posting_id),
 CHECK(stock_project_id=project_id),
 CHECK(net_cents<=gross_cents AND tax_cents=gross_cents-net_cents AND cost_cents=CASE WHEN cost_basis='GROSS_CENTS' THEN gross_cents ELSE net_cents END),
 CONSTRAINT gr_cl_receipt_fk FOREIGN KEY(org_id,project_id,receipt_id,id,posting_id) REFERENCES goods_receipt(org_id,project_id,id,layer_id,posting_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT gr_cl_post_fk FOREIGN KEY(org_id,project_id,posting_id) REFERENCES posting_event(org_id,project_id,id) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE stock_move (
 id TEXT NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 receipt_id TEXT NOT NULL,
 posting_id TEXT NOT NULL,
 layer_id TEXT NOT NULL,
 warehouse_id TEXT NOT NULL,
 stock_project_id TEXT NOT NULL,
 direction TEXT NOT NULL CHECK(direction IN ('IN')),
 bucket TEXT NOT NULL CHECK(bucket IN ('QUALIFIED','QUARANTINE')),
 qty_e3 BIGINT NOT NULL CHECK(typeof(qty_e3)='integer' AND qty_e3 BETWEEN 1 AND 9223372036854775807),
 cost_cents BIGINT NOT NULL CHECK(typeof(cost_cents)='integer' AND cost_cents BETWEEN 1 AND 9223372036854775807),
 CONSTRAINT gr_stockmove_pk PRIMARY KEY(id),
 CONSTRAINT gr_sm_post_uk UNIQUE(posting_id),
 CONSTRAINT gr_sm_layer_uk UNIQUE(layer_id),
 CHECK(stock_project_id=project_id),
 CONSTRAINT gr_sm_receipt_fk FOREIGN KEY(org_id,project_id,receipt_id,id,posting_id) REFERENCES goods_receipt(org_id,project_id,id,move_id,posting_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT gr_sm_layer_fk FOREIGN KEY(org_id,project_id,receipt_id,layer_id,posting_id) REFERENCES cost_layer(org_id,project_id,receipt_id,id,posting_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT gr_sm_post_fk FOREIGN KEY(org_id,project_id,posting_id) REFERENCES posting_event(org_id,project_id,id) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE open_item (
 id TEXT NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 receipt_id TEXT NOT NULL,
 posting_id TEXT NOT NULL,
 supplier_id TEXT NOT NULL,
 direction TEXT NOT NULL CHECK(direction IN ('AP')),
 currency TEXT NOT NULL CHECK(currency IN ('CNY')),
 original_gross_cents BIGINT NOT NULL CHECK(typeof(original_gross_cents)='integer' AND original_gross_cents BETWEEN 1 AND 9223372036854775807),
 due_date TEXT CHECK(due_date IS NULL OR (length(due_date)=10 AND due_date>='0001-01-01' AND due_date<='9999-12-31' AND date(due_date,'+0 days') IS NOT NULL AND date(due_date,'+0 days')=due_date)),
 due_date_state TEXT NOT NULL CHECK(due_date_state IN ('UNCONFIRMED')),
 CONSTRAINT gr_openitem_pk PRIMARY KEY(id),
 CONSTRAINT gr_ap_post_uk UNIQUE(posting_id),
 CHECK(due_date IS NULL),
 CONSTRAINT gr_ap_receipt_fk FOREIGN KEY(org_id,project_id,receipt_id,id,posting_id) REFERENCES goods_receipt(org_id,project_id,id,payable_id,posting_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT gr_ap_post_fk FOREIGN KEY(org_id,project_id,posting_id) REFERENCES posting_event(org_id,project_id,id) DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX gr_scope_idx ON goods_receipt(org_id,project_id,warehouse_id,id);
CREATE INDEX gr_d2_idx ON goods_receipt(org_id,project_id,disposition_id);
CREATE INDEX gr_source_idx ON goods_receipt(org_id,project_id,po_id,po_content_version,po_line_id);
CREATE INDEX gr_layer_scope_idx ON cost_layer(org_id,project_id,warehouse_id,id);
CREATE INDEX gr_ap_scope_idx ON open_item(org_id,project_id,id);
CREATE TRIGGER gr_0_immutable_u BEFORE UPDATE ON goods_receipt WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid goods receipt invariant'); END;

CREATE TRIGGER gr_0_immutable_d BEFORE DELETE ON goods_receipt WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid goods receipt invariant'); END;

CREATE TRIGGER gr_0_no_replace BEFORE INSERT ON goods_receipt WHEN EXISTS(SELECT 1 FROM goods_receipt x WHERE (x.id=NEW.id) OR (x.org_id=NEW.org_id AND x.project_id=NEW.project_id AND x.id=NEW.id) OR (x.posting_id=NEW.posting_id) OR (x.source_line_id=NEW.source_line_id) OR (x.request_id=NEW.request_id) OR (x.org_id=NEW.org_id AND x.project_id=NEW.project_id AND x.id=NEW.id AND x.layer_id=NEW.layer_id AND x.posting_id=NEW.posting_id) OR (x.org_id=NEW.org_id AND x.project_id=NEW.project_id AND x.id=NEW.id AND x.move_id=NEW.move_id AND x.posting_id=NEW.posting_id) OR (x.org_id=NEW.org_id AND x.project_id=NEW.project_id AND x.id=NEW.id AND x.payable_id=NEW.payable_id AND x.posting_id=NEW.posting_id)) BEGIN SELECT RAISE(ABORT,'Invalid goods receipt invariant'); END;

CREATE TRIGGER gr_1_immutable_d BEFORE DELETE ON goods_receipt_source_guard WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid goods receipt invariant'); END;

CREATE TRIGGER gr_1_no_replace BEFORE INSERT ON goods_receipt_source_guard WHEN EXISTS(SELECT 1 FROM goods_receipt_source_guard x WHERE (x.org_id=NEW.org_id AND x.project_id=NEW.project_id AND x.po_id=NEW.po_id AND x.po_content_version=NEW.po_content_version AND x.po_line_id=NEW.po_line_id)) BEGIN SELECT RAISE(ABORT,'Invalid goods receipt invariant'); END;

CREATE TRIGGER gr_2_immutable_u BEFORE UPDATE ON cost_layer WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid goods receipt invariant'); END;

CREATE TRIGGER gr_2_immutable_d BEFORE DELETE ON cost_layer WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid goods receipt invariant'); END;

CREATE TRIGGER gr_2_no_replace BEFORE INSERT ON cost_layer WHEN EXISTS(SELECT 1 FROM cost_layer x WHERE (x.id=NEW.id) OR (x.posting_id=NEW.posting_id) OR (x.org_id=NEW.org_id AND x.project_id=NEW.project_id AND x.receipt_id=NEW.receipt_id AND x.id=NEW.id AND x.posting_id=NEW.posting_id)) BEGIN SELECT RAISE(ABORT,'Invalid goods receipt invariant'); END;

CREATE TRIGGER gr_3_immutable_u BEFORE UPDATE ON stock_move WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid goods receipt invariant'); END;

CREATE TRIGGER gr_3_immutable_d BEFORE DELETE ON stock_move WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid goods receipt invariant'); END;

CREATE TRIGGER gr_3_no_replace BEFORE INSERT ON stock_move WHEN EXISTS(SELECT 1 FROM stock_move x WHERE (x.id=NEW.id) OR (x.posting_id=NEW.posting_id) OR (x.layer_id=NEW.layer_id)) BEGIN SELECT RAISE(ABORT,'Invalid goods receipt invariant'); END;

CREATE TRIGGER gr_4_immutable_u BEFORE UPDATE ON open_item WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid goods receipt invariant'); END;

CREATE TRIGGER gr_4_immutable_d BEFORE DELETE ON open_item WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid goods receipt invariant'); END;

CREATE TRIGGER gr_4_no_replace BEFORE INSERT ON open_item WHEN EXISTS(SELECT 1 FROM open_item x WHERE (x.id=NEW.id) OR (x.posting_id=NEW.posting_id)) BEGIN SELECT RAISE(ABORT,'Invalid goods receipt invariant'); END;

CREATE TRIGGER gr_obj_insert BEFORE INSERT ON goods_receipt WHEN NEW.posted_at<>(strftime('%Y-%m-%dT%H:%M:%S',NEW.posted_ms/1000,'unixepoch')||printf('.%03dZ',NEW.posted_ms%1000)) OR NOT EXISTS(SELECT 1 FROM doc_header h JOIN doc_line l ON l.org_id=h.org_id AND l.project_id=h.project_id AND l.header_id=h.id
 WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.id=NEW.id AND h.doc_type='GOODS_RECEIPT' AND h.doc_no='GR-'||NEW.id AND h.status='APPROVED' AND h.version=1 AND h.maker_id=NEW.maker_id AND h.approver_id=NEW.approver_id
 AND l.id=NEW.source_line_id AND l.line_no=1 AND (SELECT COUNT(*) FROM doc_line z WHERE z.org_id=h.org_id AND z.project_id=h.project_id AND z.header_id=h.id)=1) OR NOT EXISTS(SELECT 1 FROM receipt_disposition d JOIN receipt_arrival a ON a.org_id=d.org_id AND a.project_id=d.project_id AND a.id=d.receipt_id AND a.warehouse_id=d.warehouse_id
 JOIN receipt_arrival_revision_line l ON l.org_id=d.org_id AND l.project_id=d.project_id AND l.header_id=d.receipt_id AND l.content_version=d.receipt_content_version AND l.line_id=d.split_id AND l.sku_id=d.sku_id
 JOIN receipt_arrival_fact f ON f.org_id=l.org_id AND f.project_id=l.project_id AND f.header_id=l.header_id AND f.content_version=l.content_version AND f.line_id=l.line_id JOIN receipt_arrival_event ae ON ae.org_id=f.org_id AND ae.project_id=f.project_id AND ae.header_id=f.header_id AND ae.content_version=f.content_version AND ae.header_version=f.approval_header_version AND ae.operation=f.approval_operation AND ae.operation='APPROVE'
 JOIN receipt_disposition_event fin ON fin.org_id=d.org_id AND fin.project_id=d.project_id AND fin.disposition_id=d.id AND fin.operation='APPROVED'
 JOIN receipt_disposition_event qe ON qe.org_id=d.org_id AND qe.project_id=d.project_id AND qe.disposition_id=d.id AND qe.operation='QUALITY_REVIEWED'
 JOIN receipt_disposition_event fe ON fe.org_id=d.org_id AND fe.project_id=d.project_id AND fe.disposition_id=d.id AND fe.operation='FINANCE_REVIEWED'
 JOIN purchase_order_revision_line pl ON pl.org_id=l.org_id AND pl.project_id=l.project_id AND pl.header_id=l.po_id AND pl.content_version=l.po_content_version AND pl.line_id=l.source_line_id
 JOIN doc_header ph ON ph.org_id=pl.org_id AND ph.project_id=pl.project_id AND ph.id=pl.header_id AND ph.status='APPROVED'
 JOIN purchase_order_event pe ON pe.org_id=ph.org_id AND pe.project_id=ph.project_id AND pe.header_id=ph.id AND pe.header_version=ph.version AND pe.content_version=pl.content_version AND pe.operation='APPROVE'
 JOIN compliance_rule_revision v ON v.org_id=d.org_id AND v.project_id=d.project_id AND v.sku_id=d.sku_id AND v.version=d.policy_version JOIN compliance_rule_request p ON p.org_id=v.org_id AND p.project_id=v.project_id AND p.sku_id=v.sku_id AND p.id=v.request_id WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id AND d.warehouse_id=NEW.warehouse_id AND d.receipt_id=NEW.receipt_id AND d.receipt_content_version=NEW.receipt_content_version AND d.split_id=NEW.split_id
 AND d.sku_id=NEW.sku_id AND d.maker_id=NEW.maker_id AND d.qty_e3=NEW.approved_qty_e3 AND d.policy_version=NEW.policy_version AND (d.target='READY_OWNED_'||NEW.bucket)
 AND fin.event_version=NEW.approval_version AND fin.actor_id=NEW.approver_id AND fin.event_version=(SELECT MAX(ev.event_version) FROM receipt_disposition_event ev WHERE ev.org_id=d.org_id AND ev.project_id=d.project_id AND ev.disposition_id=d.id)
 AND l.po_id=NEW.po_id AND l.po_content_version=NEW.po_content_version AND l.source_line_id=NEW.po_line_id AND l.supplier_id=NEW.supplier_id AND l.base_unit_id=NEW.base_unit_id AND l.base_unit_version=NEW.base_unit_version AND f.lot_id=NEW.lot_id
 AND a.capture_day=NEW.capture_day AND pl.base_qty_e3=NEW.po_qty_e3 AND pl.gross_cents=NEW.po_gross_cents AND pl.net_cents=NEW.po_net_cents AND pl.tax_cents=NEW.po_tax_cents AND p.cost_basis=NEW.cost_basis AND pe.occurred_ms<=NEW.posted_ms AND strftime('%Y-%m-%d',pe.occurred_ms/1000,'unixepoch','+8 hours')<=NEW.post_day AND ae.occurred_ms<=NEW.posted_ms AND strftime('%Y-%m-%d',ae.occurred_ms/1000,'unixepoch','+8 hours')<=NEW.post_day AND NOT EXISTS(SELECT 1 FROM receipt_disposition_event ev WHERE ev.org_id=d.org_id AND ev.project_id=d.project_id AND ev.disposition_id=d.id AND NOT (ev.occurred_ms<=NEW.posted_ms AND strftime('%Y-%m-%d',ev.occurred_ms/1000,'unixepoch','+8 hours')<=NEW.post_day)) AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='WAREHOUSE'
 JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='receipt.record'
 JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=d.project_id
 JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=d.warehouse_id
 WHERE u.org_id=d.org_id AND u.id=d.maker_id AND u.enabled=1) AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='ADMIN'
 JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='receipt.disposition.quality.review'
 JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=d.project_id
 JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=d.warehouse_id
 WHERE u.org_id=d.org_id AND u.id=qe.actor_id AND u.enabled=1)
 AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='FINANCE'
 JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='receipt.disposition.finance.review'
 JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=d.project_id
 JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=d.warehouse_id
 WHERE u.org_id=d.org_id AND u.id=fe.actor_id AND u.enabled=1) AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='OWNER' JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='receipt.approve' WHERE u.org_id=d.org_id AND u.id=fin.actor_id AND u.enabled=1) AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='WAREHOUSE'
 JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='stock.receive'
 JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id
 JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=NEW.warehouse_id
 WHERE u.org_id=NEW.org_id AND u.id=NEW.actor_id AND u.enabled=1)
 AND d.maker_id<>qe.actor_id AND d.maker_id<>fe.actor_id AND d.maker_id<>fin.actor_id AND qe.actor_id<>fe.actor_id AND qe.actor_id<>fin.actor_id AND fe.actor_id<>fin.actor_id
 AND NEW.actor_id<>d.maker_id AND NEW.actor_id<>fin.actor_id AND EXISTS(SELECT 1 FROM compliance_rule h JOIN compliance_rule_revision v ON v.org_id=h.org_id AND v.project_id=h.project_id AND v.sku_id=h.sku_id AND v.version=h.version JOIN compliance_rule_request p ON p.org_id=v.org_id AND p.project_id=v.project_id AND p.sku_id=v.sku_id AND p.id=v.request_id JOIN compliance_rule_decision dc ON dc.org_id=v.org_id AND dc.project_id=v.project_id AND dc.sku_id=v.sku_id AND dc.request_id=v.request_id AND dc.id=v.decision_id AND dc.result_version=v.version AND dc.operation='APPROVED'
 WHERE h.org_id=d.org_id AND h.project_id=d.project_id AND h.sku_id=d.sku_id AND h.version=d.policy_version AND p.state='ACTIVE' AND p.valid_until_exclusive>NEW.post_day AND dc.occurred_ms<=NEW.posted_ms AND strftime('%Y-%m-%d',dc.occurred_ms/1000,'unixepoch','+8 hours')<=NEW.post_day) AND f.lot_identity_state='IDENTIFIED' AND f.lot_id IS NOT NULL AND l.actual_manufacturer_id IS NOT NULL AND l.expiry_exclusive>NEW.post_day AND EXISTS(
 SELECT 1 FROM project_profile pr JOIN project_sku ps ON ps.org_id=pr.org_id AND ps.project_id=pr.project_id AND ps.sku_id=l.sku_id
 JOIN sku sk ON sk.org_id=ps.org_id AND sk.id=ps.sku_id
 JOIN project_warehouse pw ON pw.org_id=pr.org_id AND pw.project_id=pr.project_id AND pw.warehouse_id=a.warehouse_id
 JOIN warehouse_profile w ON w.org_id=pw.org_id AND w.warehouse_id=pw.warehouse_id
 JOIN project_supplier sp ON sp.org_id=pr.org_id AND sp.project_id=pr.project_id AND sp.supplier_id=l.supplier_id
 JOIN supplier su ON su.org_id=sp.org_id AND su.id=sp.supplier_id
 JOIN supplier_manufacturer ch ON ch.org_id=sp.org_id AND ch.supplier_id=sp.supplier_id AND ch.manufacturer_id=l.actual_manufacturer_id
 JOIN manufacturer mf ON mf.org_id=ch.org_id AND mf.id=ch.manufacturer_id
 JOIN production_lot lt ON lt.org_id=l.org_id AND lt.id=f.lot_id AND lt.manufacturer_id=mf.id AND lt.sku_id=sk.id AND lt.batch_no=l.batch_no AND lt.production_date=l.production_date AND lt.expiry_exclusive=l.expiry_exclusive
 WHERE pr.org_id=d.org_id AND pr.project_id=d.project_id AND pr.kind IN ('BUSINESS','COMMON_POOL') AND pr.status='ACTIVE' AND pr.valid_from<=NEW.post_day AND (pr.valid_until_exclusive IS NULL OR pr.valid_until_exclusive>NEW.post_day) AND ps.status='ACTIVE' AND ps.valid_from<=NEW.post_day AND (ps.valid_until_exclusive IS NULL OR ps.valid_until_exclusive>NEW.post_day) AND sk.status='ACTIVE' AND pw.status='ACTIVE' AND pw.valid_from<=NEW.post_day AND (pw.valid_until_exclusive IS NULL OR pw.valid_until_exclusive>NEW.post_day) AND w.status='ACTIVE' AND w.valid_from<=NEW.post_day AND (w.valid_until_exclusive IS NULL OR w.valid_until_exclusive>NEW.post_day) AND sp.status='ACTIVE' AND sp.valid_from<=NEW.post_day AND (sp.valid_until_exclusive IS NULL OR sp.valid_until_exclusive>NEW.post_day) AND su.status='ACTIVE' AND ch.status='ACTIVE' AND ch.valid_from<=NEW.post_day AND (ch.valid_until_exclusive IS NULL OR ch.valid_until_exclusive>NEW.post_day) AND mf.status='ACTIVE') AND (SELECT COUNT(*) FROM receipt_disposition_evidence_check c WHERE c.org_id=d.org_id AND c.project_id=d.project_id AND c.disposition_id=d.id AND c.event_version=fin.event_version)=(p.require_supplier_license+p.require_manufacturer_license+p.require_manufacturer_sc+p.require_batch_inspection+p.require_batch_conformity)
 AND NOT EXISTS(SELECT 1 FROM receipt_disposition_evidence_check c WHERE c.org_id=d.org_id AND c.project_id=d.project_id AND c.disposition_id=d.id AND c.event_version=fin.event_version AND(
 NOT ((c.slot='SUPPLIER_BUSINESS_LICENSE' AND p.require_supplier_license=1) OR (c.slot='MANUFACTURER_BUSINESS_LICENSE' AND p.require_manufacturer_license=1) OR (c.slot='MANUFACTURER_SC_LICENSE' AND p.require_manufacturer_sc=1) OR (c.slot='BATCH_INSPECTION_REPORT' AND p.require_batch_inspection=1) OR (c.slot='BATCH_CONFORMITY_CERTIFICATE' AND p.require_batch_conformity=1)) OR c.actor_id<>fin.actor_id OR c.operation<>'APPROVED'
 OR NOT EXISTS(SELECT 1 FROM receipt_disposition_evidence_check prior WHERE prior.org_id=c.org_id AND prior.project_id=c.project_id AND prior.disposition_id=c.disposition_id AND prior.slot=c.slot AND prior.event_version=qe.event_version AND prior.outcome=c.outcome AND (c.record_id=prior.record_id OR (c.record_id IS NULL AND prior.record_id IS NULL)) AND (c.evidence_version=prior.evidence_version OR (c.evidence_version IS NULL AND prior.evidence_version IS NULL)) AND (c.evidence_revision=prior.evidence_revision OR (c.evidence_revision IS NULL AND prior.evidence_revision IS NULL)) AND (c.attachment_id=prior.attachment_id OR (c.attachment_id IS NULL AND prior.attachment_id IS NULL)) AND (c.uploader_id=prior.uploader_id OR (c.uploader_id IS NULL AND prior.uploader_id IS NULL)))
 OR (c.outcome='CURRENT_APPROVED_VERIFIED' AND NOT EXISTS(SELECT 1 FROM receipt_disposition_report_ref rf WHERE rf.org_id=c.org_id AND rf.project_id=c.project_id AND rf.disposition_id=c.disposition_id AND rf.slot=c.slot AND EXISTS(SELECT 1 FROM evidence_version v JOIN evidence_event e ON e.org_id=v.org_id AND e.project_id=v.project_id AND e.record_id=v.record_id AND e.version=v.version
 WHERE v.org_id=rf.org_id AND v.project_id=rf.project_id AND v.record_id=rf.record_id AND v.version=rf.evidence_version AND v.version=(SELECT MAX(x.version) FROM evidence_version x WHERE x.org_id=v.org_id AND x.project_id=v.project_id AND x.record_id=v.record_id)
 AND e.revision=(SELECT MAX(x.revision) FROM evidence_event x WHERE x.org_id=v.org_id AND x.project_id=v.project_id AND x.record_id=v.record_id AND x.version=v.version) AND e.after_state='APPROVED'
 AND v.issued_on IS NOT NULL AND v.issued_on<=NEW.post_day AND v.valid_from IS NOT NULL AND v.valid_from<=NEW.post_day AND v.end_exclusive IS NOT NULL AND v.end_exclusive>NEW.post_day AND e.revision=c.evidence_revision AND v.attachment_id=c.attachment_id AND v.maker_id=c.uploader_id AND rf.record_id=c.record_id AND rf.evidence_version=c.evidence_version AND e.occurred_ms<=NEW.posted_ms AND strftime('%Y-%m-%d',e.occurred_ms/1000,'unixepoch','+8 hours')<=NEW.post_day AND EXISTS(SELECT 1 FROM attachment mdoc WHERE mdoc.org_id=v.org_id AND mdoc.project_id=v.project_id AND mdoc.id=v.attachment_id AND mdoc.uploader_id=v.maker_id AND mdoc.created_ms<=NEW.posted_ms AND strftime('%Y-%m-%d',mdoc.created_ms/1000,'unixepoch','+8 hours')<=NEW.post_day))))
 OR (c.outcome='BATCH_REPORT_MISSING_OR_NOT_CURRENT_APPROVED' AND EXISTS(SELECT 1 FROM receipt_disposition_report_ref rf WHERE rf.org_id=c.org_id AND rf.project_id=c.project_id AND rf.disposition_id=c.disposition_id AND rf.slot=c.slot AND EXISTS(SELECT 1 FROM evidence_version v JOIN evidence_event e ON e.org_id=v.org_id AND e.project_id=v.project_id AND e.record_id=v.record_id AND e.version=v.version
 WHERE v.org_id=rf.org_id AND v.project_id=rf.project_id AND v.record_id=rf.record_id AND v.version=rf.evidence_version AND v.version=(SELECT MAX(x.version) FROM evidence_version x WHERE x.org_id=v.org_id AND x.project_id=v.project_id AND x.record_id=v.record_id)
 AND e.revision=(SELECT MAX(x.revision) FROM evidence_event x WHERE x.org_id=v.org_id AND x.project_id=v.project_id AND x.record_id=v.record_id AND x.version=v.version) AND e.after_state='APPROVED'
 AND v.issued_on IS NOT NULL AND v.issued_on<=NEW.post_day AND v.valid_from IS NOT NULL AND v.valid_from<=NEW.post_day AND v.end_exclusive IS NOT NULL AND v.end_exclusive>NEW.post_day AND e.occurred_ms<=NEW.posted_ms AND strftime('%Y-%m-%d',e.occurred_ms/1000,'unixepoch','+8 hours')<=NEW.post_day AND EXISTS(SELECT 1 FROM attachment mdoc WHERE mdoc.org_id=v.org_id AND mdoc.project_id=v.project_id AND mdoc.id=v.attachment_id AND mdoc.uploader_id=v.maker_id AND mdoc.created_ms<=NEW.posted_ms AND strftime('%Y-%m-%d',mdoc.created_ms/1000,'unixepoch','+8 hours')<=NEW.post_day)))))) AND NOT EXISTS(SELECT 1 FROM receipt_disposition_report_ref rf JOIN evidence_event lev ON lev.org_id=rf.org_id AND lev.project_id=rf.project_id AND lev.record_id=rf.record_id AND lev.version=rf.evidence_version
 JOIN evidence_version mv ON mv.org_id=rf.org_id AND mv.project_id=rf.project_id AND mv.record_id=rf.record_id AND mv.version=rf.evidence_version
 JOIN attachment ma ON ma.org_id=mv.org_id AND ma.project_id=mv.project_id AND ma.id=mv.attachment_id AND ma.uploader_id=mv.maker_id
 WHERE rf.org_id=d.org_id AND rf.project_id=d.project_id AND rf.disposition_id=d.id AND lev.revision=(SELECT MAX(x.revision) FROM evidence_event x WHERE x.org_id=lev.org_id AND x.project_id=lev.project_id AND x.record_id=lev.record_id AND x.version=lev.version) AND (NOT (lev.occurred_ms<=NEW.posted_ms AND strftime('%Y-%m-%d',lev.occurred_ms/1000,'unixepoch','+8 hours')<=NEW.post_day) OR NOT (ma.created_ms<=NEW.posted_ms AND strftime('%Y-%m-%d',ma.created_ms/1000,'unixepoch','+8 hours')<=NEW.post_day))) AND qe.physical_check='CHECKED_NO_BLOCKING_PHYSICAL_DEFECT' AND qe.hold_batch=fin.hold_batch AND qe.hold_days=fin.hold_days AND fin.hold_batch IS NOT NULL AND fin.hold_days IS NOT NULL
 AND fin.hold_batch=(CASE WHEN EXISTS(SELECT 1 FROM receipt_disposition_evidence_check c WHERE c.org_id=d.org_id AND c.project_id=d.project_id AND c.disposition_id=d.id AND c.event_version=fin.event_version AND c.outcome='BATCH_REPORT_MISSING_OR_NOT_CURRENT_APPROVED') THEN 1 ELSE 0 END)
 AND fin.hold_days=(CASE WHEN (julianday(l.expiry_exclusive)-julianday(NEW.post_day))<p.minimum_remaining_days THEN 1 ELSE 0 END)
 AND ((d.target='READY_OWNED_QUALIFIED' AND fin.hold_batch=0 AND fin.hold_days=0) OR (d.target='READY_OWNED_QUARANTINE' AND p.allow_owned_quarantine=1 AND fin.hold_batch+fin.hold_days>=1)) AND EXISTS(SELECT 1 FROM receipt_disposition_title_proof tp JOIN attachment td ON td.org_id=tp.org_id AND td.project_id=tp.project_id AND td.id=tp.attachment_id AND td.uploader_id=tp.uploader_id
 WHERE tp.org_id=d.org_id AND tp.project_id=d.project_id AND tp.disposition_id=d.id AND tp.event_version=fe.event_version AND tp.actor_id=fe.actor_id AND tp.operation='FINANCE_REVIEWED' AND tp.confirmed=1 AND tp.cost_basis=p.cost_basis AND td.created_ms<=NEW.posted_ms AND strftime('%Y-%m-%d',td.created_ms/1000,'unixepoch','+8 hours')<=NEW.post_day
 AND NOT EXISTS(SELECT 1 FROM evidence_version ev WHERE ev.org_id=tp.org_id AND ev.project_id=tp.project_id AND ev.attachment_id=tp.attachment_id))) OR EXISTS(SELECT 1 FROM posting_event ep WHERE ep.id=NEW.posting_id OR ep.source_line_id=NEW.source_line_id) BEGIN SELECT RAISE(ABORT,'Invalid goods receipt invariant'); END;

CREATE TRIGGER gr_guard_insert BEFORE INSERT ON goods_receipt_source_guard WHEN NEW.generation<>1 BEGIN SELECT RAISE(ABORT,'Invalid goods receipt invariant'); END;

CREATE TRIGGER gr_guard_update BEFORE UPDATE ON goods_receipt_source_guard WHEN NOT (OLD.org_id=NEW.org_id AND OLD.project_id=NEW.project_id AND OLD.po_id=NEW.po_id AND OLD.po_content_version=NEW.po_content_version AND OLD.po_line_id=NEW.po_line_id AND NEW.generation=OLD.generation+1) BEGIN SELECT RAISE(ABORT,'Invalid goods receipt invariant'); END;

CREATE TRIGGER gr_post_event_scope BEFORE INSERT ON posting_event WHEN (NEW.event_kind<>'GOODS_RECEIPT_POSTED' AND EXISTS(SELECT 1 FROM doc_line l JOIN doc_header h ON h.org_id=l.org_id AND h.project_id=l.project_id AND h.id=l.header_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.id=NEW.source_line_id AND h.doc_type='GOODS_RECEIPT')) OR (NEW.event_kind='GOODS_RECEIPT_POSTED' AND NOT EXISTS(SELECT 1 FROM goods_receipt g WHERE g.posting_id=NEW.id AND g.org_id=NEW.org_id AND g.project_id=NEW.project_id AND g.source_line_id=NEW.source_line_id AND g.actor_id=NEW.actor_id AND g.request_hash=NEW.request_hash AND g.posted_at=NEW.posted_at AND g.id=NEW.occurrence AND g.post_day=NEW.business_day
 AND EXISTS(SELECT 1 FROM doc_header h JOIN doc_line l ON l.org_id=h.org_id AND l.project_id=h.project_id AND l.header_id=h.id
 WHERE h.org_id=g.org_id AND h.project_id=g.project_id AND h.id=g.id AND h.doc_type='GOODS_RECEIPT' AND h.doc_no='GR-'||g.id AND h.status='APPROVED' AND h.version=1 AND h.maker_id=g.maker_id AND h.approver_id=g.approver_id
 AND l.id=g.source_line_id AND l.line_no=1 AND (SELECT COUNT(*) FROM doc_line z WHERE z.org_id=h.org_id AND z.project_id=h.project_id AND z.header_id=h.id)=1) AND EXISTS(SELECT 1 FROM receipt_disposition d JOIN receipt_arrival a ON a.org_id=d.org_id AND a.project_id=d.project_id AND a.id=d.receipt_id AND a.warehouse_id=d.warehouse_id
 JOIN receipt_arrival_revision_line l ON l.org_id=d.org_id AND l.project_id=d.project_id AND l.header_id=d.receipt_id AND l.content_version=d.receipt_content_version AND l.line_id=d.split_id AND l.sku_id=d.sku_id
 JOIN receipt_arrival_fact f ON f.org_id=l.org_id AND f.project_id=l.project_id AND f.header_id=l.header_id AND f.content_version=l.content_version AND f.line_id=l.line_id JOIN receipt_arrival_event ae ON ae.org_id=f.org_id AND ae.project_id=f.project_id AND ae.header_id=f.header_id AND ae.content_version=f.content_version AND ae.header_version=f.approval_header_version AND ae.operation=f.approval_operation AND ae.operation='APPROVE'
 JOIN receipt_disposition_event fin ON fin.org_id=d.org_id AND fin.project_id=d.project_id AND fin.disposition_id=d.id AND fin.operation='APPROVED'
 JOIN receipt_disposition_event qe ON qe.org_id=d.org_id AND qe.project_id=d.project_id AND qe.disposition_id=d.id AND qe.operation='QUALITY_REVIEWED'
 JOIN receipt_disposition_event fe ON fe.org_id=d.org_id AND fe.project_id=d.project_id AND fe.disposition_id=d.id AND fe.operation='FINANCE_REVIEWED'
 JOIN purchase_order_revision_line pl ON pl.org_id=l.org_id AND pl.project_id=l.project_id AND pl.header_id=l.po_id AND pl.content_version=l.po_content_version AND pl.line_id=l.source_line_id
 JOIN doc_header ph ON ph.org_id=pl.org_id AND ph.project_id=pl.project_id AND ph.id=pl.header_id AND ph.status='APPROVED'
 JOIN purchase_order_event pe ON pe.org_id=ph.org_id AND pe.project_id=ph.project_id AND pe.header_id=ph.id AND pe.header_version=ph.version AND pe.content_version=pl.content_version AND pe.operation='APPROVE'
 JOIN compliance_rule_revision v ON v.org_id=d.org_id AND v.project_id=d.project_id AND v.sku_id=d.sku_id AND v.version=d.policy_version JOIN compliance_rule_request p ON p.org_id=v.org_id AND p.project_id=v.project_id AND p.sku_id=v.sku_id AND p.id=v.request_id WHERE d.org_id=g.org_id AND d.project_id=g.project_id AND d.id=g.disposition_id AND d.warehouse_id=g.warehouse_id AND d.receipt_id=g.receipt_id AND d.receipt_content_version=g.receipt_content_version AND d.split_id=g.split_id
 AND d.sku_id=g.sku_id AND d.maker_id=g.maker_id AND d.qty_e3=g.approved_qty_e3 AND d.policy_version=g.policy_version AND (d.target='READY_OWNED_'||g.bucket)
 AND fin.event_version=g.approval_version AND fin.actor_id=g.approver_id AND fin.event_version=(SELECT MAX(ev.event_version) FROM receipt_disposition_event ev WHERE ev.org_id=d.org_id AND ev.project_id=d.project_id AND ev.disposition_id=d.id)
 AND l.po_id=g.po_id AND l.po_content_version=g.po_content_version AND l.source_line_id=g.po_line_id AND l.supplier_id=g.supplier_id AND l.base_unit_id=g.base_unit_id AND l.base_unit_version=g.base_unit_version AND f.lot_id=g.lot_id
 AND a.capture_day=g.capture_day AND pl.base_qty_e3=g.po_qty_e3 AND pl.gross_cents=g.po_gross_cents AND pl.net_cents=g.po_net_cents AND pl.tax_cents=g.po_tax_cents AND p.cost_basis=g.cost_basis AND pe.occurred_ms<=g.posted_ms AND strftime('%Y-%m-%d',pe.occurred_ms/1000,'unixepoch','+8 hours')<=g.post_day AND ae.occurred_ms<=g.posted_ms AND strftime('%Y-%m-%d',ae.occurred_ms/1000,'unixepoch','+8 hours')<=g.post_day AND NOT EXISTS(SELECT 1 FROM receipt_disposition_event ev WHERE ev.org_id=d.org_id AND ev.project_id=d.project_id AND ev.disposition_id=d.id AND NOT (ev.occurred_ms<=g.posted_ms AND strftime('%Y-%m-%d',ev.occurred_ms/1000,'unixepoch','+8 hours')<=g.post_day)) AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='WAREHOUSE'
 JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='receipt.record'
 JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=d.project_id
 JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=d.warehouse_id
 WHERE u.org_id=d.org_id AND u.id=d.maker_id AND u.enabled=1) AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='ADMIN'
 JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='receipt.disposition.quality.review'
 JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=d.project_id
 JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=d.warehouse_id
 WHERE u.org_id=d.org_id AND u.id=qe.actor_id AND u.enabled=1)
 AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='FINANCE'
 JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='receipt.disposition.finance.review'
 JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=d.project_id
 JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=d.warehouse_id
 WHERE u.org_id=d.org_id AND u.id=fe.actor_id AND u.enabled=1) AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='OWNER' JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='receipt.approve' WHERE u.org_id=d.org_id AND u.id=fin.actor_id AND u.enabled=1) AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='WAREHOUSE'
 JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='stock.receive'
 JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=g.project_id
 JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=g.warehouse_id
 WHERE u.org_id=g.org_id AND u.id=g.actor_id AND u.enabled=1)
 AND d.maker_id<>qe.actor_id AND d.maker_id<>fe.actor_id AND d.maker_id<>fin.actor_id AND qe.actor_id<>fe.actor_id AND qe.actor_id<>fin.actor_id AND fe.actor_id<>fin.actor_id
 AND g.actor_id<>d.maker_id AND g.actor_id<>fin.actor_id AND EXISTS(SELECT 1 FROM compliance_rule h JOIN compliance_rule_revision v ON v.org_id=h.org_id AND v.project_id=h.project_id AND v.sku_id=h.sku_id AND v.version=h.version JOIN compliance_rule_request p ON p.org_id=v.org_id AND p.project_id=v.project_id AND p.sku_id=v.sku_id AND p.id=v.request_id JOIN compliance_rule_decision dc ON dc.org_id=v.org_id AND dc.project_id=v.project_id AND dc.sku_id=v.sku_id AND dc.request_id=v.request_id AND dc.id=v.decision_id AND dc.result_version=v.version AND dc.operation='APPROVED'
 WHERE h.org_id=d.org_id AND h.project_id=d.project_id AND h.sku_id=d.sku_id AND h.version=d.policy_version AND p.state='ACTIVE' AND p.valid_until_exclusive>g.post_day AND dc.occurred_ms<=g.posted_ms AND strftime('%Y-%m-%d',dc.occurred_ms/1000,'unixepoch','+8 hours')<=g.post_day) AND f.lot_identity_state='IDENTIFIED' AND f.lot_id IS NOT NULL AND l.actual_manufacturer_id IS NOT NULL AND l.expiry_exclusive>g.post_day AND EXISTS(
 SELECT 1 FROM project_profile pr JOIN project_sku ps ON ps.org_id=pr.org_id AND ps.project_id=pr.project_id AND ps.sku_id=l.sku_id
 JOIN sku sk ON sk.org_id=ps.org_id AND sk.id=ps.sku_id
 JOIN project_warehouse pw ON pw.org_id=pr.org_id AND pw.project_id=pr.project_id AND pw.warehouse_id=a.warehouse_id
 JOIN warehouse_profile w ON w.org_id=pw.org_id AND w.warehouse_id=pw.warehouse_id
 JOIN project_supplier sp ON sp.org_id=pr.org_id AND sp.project_id=pr.project_id AND sp.supplier_id=l.supplier_id
 JOIN supplier su ON su.org_id=sp.org_id AND su.id=sp.supplier_id
 JOIN supplier_manufacturer ch ON ch.org_id=sp.org_id AND ch.supplier_id=sp.supplier_id AND ch.manufacturer_id=l.actual_manufacturer_id
 JOIN manufacturer mf ON mf.org_id=ch.org_id AND mf.id=ch.manufacturer_id
 JOIN production_lot lt ON lt.org_id=l.org_id AND lt.id=f.lot_id AND lt.manufacturer_id=mf.id AND lt.sku_id=sk.id AND lt.batch_no=l.batch_no AND lt.production_date=l.production_date AND lt.expiry_exclusive=l.expiry_exclusive
 WHERE pr.org_id=d.org_id AND pr.project_id=d.project_id AND pr.kind IN ('BUSINESS','COMMON_POOL') AND pr.status='ACTIVE' AND pr.valid_from<=g.post_day AND (pr.valid_until_exclusive IS NULL OR pr.valid_until_exclusive>g.post_day) AND ps.status='ACTIVE' AND ps.valid_from<=g.post_day AND (ps.valid_until_exclusive IS NULL OR ps.valid_until_exclusive>g.post_day) AND sk.status='ACTIVE' AND pw.status='ACTIVE' AND pw.valid_from<=g.post_day AND (pw.valid_until_exclusive IS NULL OR pw.valid_until_exclusive>g.post_day) AND w.status='ACTIVE' AND w.valid_from<=g.post_day AND (w.valid_until_exclusive IS NULL OR w.valid_until_exclusive>g.post_day) AND sp.status='ACTIVE' AND sp.valid_from<=g.post_day AND (sp.valid_until_exclusive IS NULL OR sp.valid_until_exclusive>g.post_day) AND su.status='ACTIVE' AND ch.status='ACTIVE' AND ch.valid_from<=g.post_day AND (ch.valid_until_exclusive IS NULL OR ch.valid_until_exclusive>g.post_day) AND mf.status='ACTIVE') AND (SELECT COUNT(*) FROM receipt_disposition_evidence_check c WHERE c.org_id=d.org_id AND c.project_id=d.project_id AND c.disposition_id=d.id AND c.event_version=fin.event_version)=(p.require_supplier_license+p.require_manufacturer_license+p.require_manufacturer_sc+p.require_batch_inspection+p.require_batch_conformity)
 AND NOT EXISTS(SELECT 1 FROM receipt_disposition_evidence_check c WHERE c.org_id=d.org_id AND c.project_id=d.project_id AND c.disposition_id=d.id AND c.event_version=fin.event_version AND(
 NOT ((c.slot='SUPPLIER_BUSINESS_LICENSE' AND p.require_supplier_license=1) OR (c.slot='MANUFACTURER_BUSINESS_LICENSE' AND p.require_manufacturer_license=1) OR (c.slot='MANUFACTURER_SC_LICENSE' AND p.require_manufacturer_sc=1) OR (c.slot='BATCH_INSPECTION_REPORT' AND p.require_batch_inspection=1) OR (c.slot='BATCH_CONFORMITY_CERTIFICATE' AND p.require_batch_conformity=1)) OR c.actor_id<>fin.actor_id OR c.operation<>'APPROVED'
 OR NOT EXISTS(SELECT 1 FROM receipt_disposition_evidence_check prior WHERE prior.org_id=c.org_id AND prior.project_id=c.project_id AND prior.disposition_id=c.disposition_id AND prior.slot=c.slot AND prior.event_version=qe.event_version AND prior.outcome=c.outcome AND (c.record_id=prior.record_id OR (c.record_id IS NULL AND prior.record_id IS NULL)) AND (c.evidence_version=prior.evidence_version OR (c.evidence_version IS NULL AND prior.evidence_version IS NULL)) AND (c.evidence_revision=prior.evidence_revision OR (c.evidence_revision IS NULL AND prior.evidence_revision IS NULL)) AND (c.attachment_id=prior.attachment_id OR (c.attachment_id IS NULL AND prior.attachment_id IS NULL)) AND (c.uploader_id=prior.uploader_id OR (c.uploader_id IS NULL AND prior.uploader_id IS NULL)))
 OR (c.outcome='CURRENT_APPROVED_VERIFIED' AND NOT EXISTS(SELECT 1 FROM receipt_disposition_report_ref rf WHERE rf.org_id=c.org_id AND rf.project_id=c.project_id AND rf.disposition_id=c.disposition_id AND rf.slot=c.slot AND EXISTS(SELECT 1 FROM evidence_version v JOIN evidence_event e ON e.org_id=v.org_id AND e.project_id=v.project_id AND e.record_id=v.record_id AND e.version=v.version
 WHERE v.org_id=rf.org_id AND v.project_id=rf.project_id AND v.record_id=rf.record_id AND v.version=rf.evidence_version AND v.version=(SELECT MAX(x.version) FROM evidence_version x WHERE x.org_id=v.org_id AND x.project_id=v.project_id AND x.record_id=v.record_id)
 AND e.revision=(SELECT MAX(x.revision) FROM evidence_event x WHERE x.org_id=v.org_id AND x.project_id=v.project_id AND x.record_id=v.record_id AND x.version=v.version) AND e.after_state='APPROVED'
 AND v.issued_on IS NOT NULL AND v.issued_on<=g.post_day AND v.valid_from IS NOT NULL AND v.valid_from<=g.post_day AND v.end_exclusive IS NOT NULL AND v.end_exclusive>g.post_day AND e.revision=c.evidence_revision AND v.attachment_id=c.attachment_id AND v.maker_id=c.uploader_id AND rf.record_id=c.record_id AND rf.evidence_version=c.evidence_version AND e.occurred_ms<=g.posted_ms AND strftime('%Y-%m-%d',e.occurred_ms/1000,'unixepoch','+8 hours')<=g.post_day AND EXISTS(SELECT 1 FROM attachment mdoc WHERE mdoc.org_id=v.org_id AND mdoc.project_id=v.project_id AND mdoc.id=v.attachment_id AND mdoc.uploader_id=v.maker_id AND mdoc.created_ms<=g.posted_ms AND strftime('%Y-%m-%d',mdoc.created_ms/1000,'unixepoch','+8 hours')<=g.post_day))))
 OR (c.outcome='BATCH_REPORT_MISSING_OR_NOT_CURRENT_APPROVED' AND EXISTS(SELECT 1 FROM receipt_disposition_report_ref rf WHERE rf.org_id=c.org_id AND rf.project_id=c.project_id AND rf.disposition_id=c.disposition_id AND rf.slot=c.slot AND EXISTS(SELECT 1 FROM evidence_version v JOIN evidence_event e ON e.org_id=v.org_id AND e.project_id=v.project_id AND e.record_id=v.record_id AND e.version=v.version
 WHERE v.org_id=rf.org_id AND v.project_id=rf.project_id AND v.record_id=rf.record_id AND v.version=rf.evidence_version AND v.version=(SELECT MAX(x.version) FROM evidence_version x WHERE x.org_id=v.org_id AND x.project_id=v.project_id AND x.record_id=v.record_id)
 AND e.revision=(SELECT MAX(x.revision) FROM evidence_event x WHERE x.org_id=v.org_id AND x.project_id=v.project_id AND x.record_id=v.record_id AND x.version=v.version) AND e.after_state='APPROVED'
 AND v.issued_on IS NOT NULL AND v.issued_on<=g.post_day AND v.valid_from IS NOT NULL AND v.valid_from<=g.post_day AND v.end_exclusive IS NOT NULL AND v.end_exclusive>g.post_day AND e.occurred_ms<=g.posted_ms AND strftime('%Y-%m-%d',e.occurred_ms/1000,'unixepoch','+8 hours')<=g.post_day AND EXISTS(SELECT 1 FROM attachment mdoc WHERE mdoc.org_id=v.org_id AND mdoc.project_id=v.project_id AND mdoc.id=v.attachment_id AND mdoc.uploader_id=v.maker_id AND mdoc.created_ms<=g.posted_ms AND strftime('%Y-%m-%d',mdoc.created_ms/1000,'unixepoch','+8 hours')<=g.post_day)))))) AND NOT EXISTS(SELECT 1 FROM receipt_disposition_report_ref rf JOIN evidence_event lev ON lev.org_id=rf.org_id AND lev.project_id=rf.project_id AND lev.record_id=rf.record_id AND lev.version=rf.evidence_version
 JOIN evidence_version mv ON mv.org_id=rf.org_id AND mv.project_id=rf.project_id AND mv.record_id=rf.record_id AND mv.version=rf.evidence_version
 JOIN attachment ma ON ma.org_id=mv.org_id AND ma.project_id=mv.project_id AND ma.id=mv.attachment_id AND ma.uploader_id=mv.maker_id
 WHERE rf.org_id=d.org_id AND rf.project_id=d.project_id AND rf.disposition_id=d.id AND lev.revision=(SELECT MAX(x.revision) FROM evidence_event x WHERE x.org_id=lev.org_id AND x.project_id=lev.project_id AND x.record_id=lev.record_id AND x.version=lev.version) AND (NOT (lev.occurred_ms<=g.posted_ms AND strftime('%Y-%m-%d',lev.occurred_ms/1000,'unixepoch','+8 hours')<=g.post_day) OR NOT (ma.created_ms<=g.posted_ms AND strftime('%Y-%m-%d',ma.created_ms/1000,'unixepoch','+8 hours')<=g.post_day))) AND qe.physical_check='CHECKED_NO_BLOCKING_PHYSICAL_DEFECT' AND qe.hold_batch=fin.hold_batch AND qe.hold_days=fin.hold_days AND fin.hold_batch IS NOT NULL AND fin.hold_days IS NOT NULL
 AND fin.hold_batch=(CASE WHEN EXISTS(SELECT 1 FROM receipt_disposition_evidence_check c WHERE c.org_id=d.org_id AND c.project_id=d.project_id AND c.disposition_id=d.id AND c.event_version=fin.event_version AND c.outcome='BATCH_REPORT_MISSING_OR_NOT_CURRENT_APPROVED') THEN 1 ELSE 0 END)
 AND fin.hold_days=(CASE WHEN (julianday(l.expiry_exclusive)-julianday(g.post_day))<p.minimum_remaining_days THEN 1 ELSE 0 END)
 AND ((d.target='READY_OWNED_QUALIFIED' AND fin.hold_batch=0 AND fin.hold_days=0) OR (d.target='READY_OWNED_QUARANTINE' AND p.allow_owned_quarantine=1 AND fin.hold_batch+fin.hold_days>=1)) AND EXISTS(SELECT 1 FROM receipt_disposition_title_proof tp JOIN attachment td ON td.org_id=tp.org_id AND td.project_id=tp.project_id AND td.id=tp.attachment_id AND td.uploader_id=tp.uploader_id
 WHERE tp.org_id=d.org_id AND tp.project_id=d.project_id AND tp.disposition_id=d.id AND tp.event_version=fe.event_version AND tp.actor_id=fe.actor_id AND tp.operation='FINANCE_REVIEWED' AND tp.confirmed=1 AND tp.cost_basis=p.cost_basis AND td.created_ms<=g.posted_ms AND strftime('%Y-%m-%d',td.created_ms/1000,'unixepoch','+8 hours')<=g.post_day
 AND NOT EXISTS(SELECT 1 FROM evidence_version ev WHERE ev.org_id=tp.org_id AND ev.project_id=tp.project_id AND ev.attachment_id=tp.attachment_id))) AND EXISTS(SELECT 1 FROM cost_layer cl WHERE cl.org_id=g.org_id AND cl.project_id=g.project_id AND cl.posting_id=g.posting_id AND cl.warehouse_id=g.warehouse_id AND cl.disposition_id=g.disposition_id AND cl.po_id=g.po_id AND cl.po_content_version=g.po_content_version AND cl.po_line_id=g.po_line_id AND cl.lot_id=g.lot_id AND cl.sku_id=g.sku_id AND cl.base_unit_id=g.base_unit_id AND cl.base_unit_version=g.base_unit_version AND cl.capture_day=g.capture_day AND cl.post_day=g.post_day AND cl.qty_e3=g.qty_e3 AND cl.bucket=g.bucket AND cl.cost_basis=g.cost_basis AND cl.gross_cents=g.gross_cents AND cl.net_cents=g.net_cents AND cl.tax_cents=g.tax_cents AND cl.cost_cents=g.cost_cents AND cl.receipt_id=g.id AND cl.id=g.layer_id AND cl.stock_project_id=g.project_id)
 AND EXISTS(SELECT 1 FROM stock_move sm WHERE sm.org_id=g.org_id AND sm.project_id=g.project_id AND sm.posting_id=g.posting_id AND sm.warehouse_id=g.warehouse_id AND sm.qty_e3=g.qty_e3 AND sm.bucket=g.bucket AND sm.cost_cents=g.cost_cents AND sm.receipt_id=g.id AND sm.id=g.move_id AND sm.layer_id=g.layer_id AND sm.stock_project_id=g.project_id AND sm.direction='IN')
 AND EXISTS(SELECT 1 FROM open_item ap WHERE ap.org_id=g.org_id AND ap.project_id=g.project_id AND ap.posting_id=g.posting_id AND ap.supplier_id=g.supplier_id AND ap.receipt_id=g.id AND ap.id=g.payable_id AND ap.original_gross_cents=g.gross_cents AND ap.direction='AP' AND ap.currency='CNY' AND ap.due_date IS NULL AND ap.due_date_state='UNCONFIRMED') AND EXISTS(SELECT 1 FROM journal_event j WHERE j.org_id=g.org_id AND j.project_id=g.project_id AND j.posting_id=g.posting_id AND j.total_cents=g.gross_cents AND j.line_count=(CASE WHEN (g.cost_basis='NET_CENTS' AND g.tax_cents>0) THEN 3 ELSE 2 END))
 AND (SELECT COUNT(*) FROM journal_line j WHERE j.org_id=g.org_id AND j.project_id=g.project_id AND j.posting_id=g.posting_id)=(CASE WHEN (g.cost_basis='NET_CENTS' AND g.tax_cents>0) THEN 3 ELSE 2 END)
 AND EXISTS(SELECT 1 FROM journal_line j WHERE j.org_id=g.org_id AND j.project_id=g.project_id AND j.posting_id=g.posting_id AND j.line_no=1 AND j.account_code='INVENTORY_ASSET' AND j.currency='CNY' AND j.debit_cents=g.cost_cents AND j.credit_cents=0)
 AND (NOT (g.cost_basis='NET_CENTS' AND g.tax_cents>0) OR EXISTS(SELECT 1 FROM journal_line j WHERE j.org_id=g.org_id AND j.project_id=g.project_id AND j.posting_id=g.posting_id AND j.line_no=2 AND j.account_code='PURCHASE_TAX_CLEARING' AND j.currency='CNY' AND j.debit_cents=g.tax_cents AND j.credit_cents=0))
 AND EXISTS(SELECT 1 FROM journal_line j WHERE j.org_id=g.org_id AND j.project_id=g.project_id AND j.posting_id=g.posting_id AND j.line_no=(CASE WHEN (g.cost_basis='NET_CENTS' AND g.tax_cents>0) THEN 3 ELSE 2 END) AND j.account_code='ACCOUNTS_PAYABLE' AND j.currency='CNY' AND j.debit_cents=0 AND j.credit_cents=g.gross_cents)
 AND EXISTS(SELECT 1 FROM idempotency i WHERE i.org_id=g.org_id AND i.project_id=g.project_id AND i.posting_id=g.posting_id AND i.actor_id=g.actor_id AND i.request_hash=g.request_hash AND i.operation='GOODS_RECEIPT_POSTED')
 AND EXISTS(SELECT 1 FROM outbox o WHERE o.org_id=g.org_id AND o.project_id=g.project_id AND o.posting_id=g.posting_id AND o.topic='POSTING_RECORDED'))) BEGIN SELECT RAISE(ABORT,'Invalid goods receipt invariant'); END;

CREATE TRIGGER gr_post_quota BEFORE INSERT ON posting_event WHEN NEW.event_kind='GOODS_RECEIPT_POSTED' BEGIN
 UPDATE goods_receipt_source_guard SET generation=generation+1 WHERE EXISTS(SELECT 1 FROM goods_receipt g WHERE g.posting_id=NEW.id AND goods_receipt_source_guard.org_id=g.org_id AND goods_receipt_source_guard.project_id=g.project_id AND goods_receipt_source_guard.po_id=g.po_id AND goods_receipt_source_guard.po_content_version=g.po_content_version AND goods_receipt_source_guard.po_line_id=g.po_line_id);
 INSERT INTO goods_receipt_source_guard(org_id,project_id,po_id,po_content_version,po_line_id,generation) SELECT g.org_id,g.project_id,g.po_id,g.po_content_version,g.po_line_id,1 FROM goods_receipt g WHERE g.posting_id=NEW.id AND NOT EXISTS(SELECT 1 FROM goods_receipt_source_guard WHERE goods_receipt_source_guard.org_id=g.org_id AND goods_receipt_source_guard.project_id=g.project_id AND goods_receipt_source_guard.po_id=g.po_id AND goods_receipt_source_guard.po_content_version=g.po_content_version AND goods_receipt_source_guard.po_line_id=g.po_line_id);
 SELECT RAISE(ABORT,'Invalid goods receipt allowance or exact allocation') WHERE NOT EXISTS(SELECT 1 FROM goods_receipt g WHERE g.posting_id=NEW.id AND g.disposition_before_e3=(SELECT COALESCE(SUM(x.qty_e3),0) FROM goods_receipt x JOIN posting_event ep ON ep.org_id=x.org_id AND ep.project_id=x.project_id AND ep.id=x.posting_id AND ep.event_kind='GOODS_RECEIPT_POSTED' AND ep.posted_at=x.posted_at AND ep.business_day=x.post_day WHERE x.org_id=g.org_id AND x.project_id=g.project_id AND x.disposition_id=g.disposition_id) AND g.source_before_e3=(SELECT COALESCE(SUM(x.qty_e3),0) FROM goods_receipt x JOIN posting_event ep ON ep.org_id=x.org_id AND ep.project_id=x.project_id AND ep.id=x.posting_id AND ep.event_kind='GOODS_RECEIPT_POSTED' AND ep.posted_at=x.posted_at AND ep.business_day=x.post_day WHERE x.org_id=g.org_id AND x.project_id=g.project_id AND x.org_id=g.org_id AND x.project_id=g.project_id AND x.po_id=g.po_id AND x.po_content_version=g.po_content_version AND x.po_line_id=g.po_line_id) AND NOT EXISTS(SELECT 1 FROM goods_receipt precedent JOIN posting_event sealed ON sealed.org_id=precedent.org_id AND sealed.project_id=precedent.project_id AND sealed.id=precedent.posting_id AND sealed.event_kind='GOODS_RECEIPT_POSTED' AND sealed.posted_at=precedent.posted_at AND sealed.business_day=precedent.post_day
 WHERE precedent.org_id=g.org_id AND precedent.project_id=g.project_id AND precedent.po_id=g.po_id AND precedent.po_content_version=g.po_content_version AND precedent.po_line_id=g.po_line_id AND (precedent.posted_ms>g.posted_ms OR precedent.post_day>g.post_day)) AND EXISTS(WITH RECURSIVE gin(knd,c,x,d) AS (VALUES(0,g.po_gross_cents,g.source_before_e3,g.po_qty_e3),(1,g.po_gross_cents,g.source_after_e3,g.po_qty_e3)),
 gc(knd,c,x,d,k,aq,ar,bq,br) AS (
 SELECT knd,c,x,d,x,0,0,0,c%d FROM gin
 UNION ALL SELECT knd,c,x,d,k/2,
  aq+CASE WHEN k%2=1 THEN bq+CASE WHEN ar>=d-br THEN 1 ELSE 0 END ELSE 0 END,
  CASE WHEN k%2=0 THEN ar WHEN ar>=d-br THEN ar-(d-br) ELSE ar+br END,
  CASE WHEN k>=2 THEN bq+bq+CASE WHEN br>=d-br THEN 1 ELSE 0 END ELSE bq END,
  CASE WHEN k>=2 THEN CASE WHEN br>=d-br THEN br-(d-br) ELSE br+br END ELSE br END
 FROM gc WHERE k>0),
 gc_end(knd,value) AS (SELECT knd,(c/d)*x+aq+CASE WHEN ar>=d/2+d%2 THEN 1 ELSE 0 END FROM gc WHERE k=0), nin(knd,c,x,d) AS (SELECT knd,g.po_net_cents,value,g.po_gross_cents FROM gc_end),
 nc(knd,c,x,d,k,aq,ar,bq,br) AS (
 SELECT knd,c,x,d,x,0,0,0,c%d FROM nin
 UNION ALL SELECT knd,c,x,d,k/2,
  aq+CASE WHEN k%2=1 THEN bq+CASE WHEN ar>=d-br THEN 1 ELSE 0 END ELSE 0 END,
  CASE WHEN k%2=0 THEN ar WHEN ar>=d-br THEN ar-(d-br) ELSE ar+br END,
  CASE WHEN k>=2 THEN bq+bq+CASE WHEN br>=d-br THEN 1 ELSE 0 END ELSE bq END,
  CASE WHEN k>=2 THEN CASE WHEN br>=d-br THEN br-(d-br) ELSE br+br END ELSE br END
 FROM nc WHERE k>0),
 nc_end(knd,value) AS (SELECT knd,(c/d)*x+aq+CASE WHEN ar>=d/2+d%2 THEN 1 ELSE 0 END FROM nc WHERE k=0)
 SELECT 1 FROM gc_end gb JOIN gc_end ga ON ga.knd=1 JOIN nc_end nb ON nb.knd=0 JOIN nc_end na ON na.knd=1
 WHERE gb.knd=0 AND NOT EXISTS(SELECT 1 FROM gc WHERE typeof(k)<>'integer' OR typeof(aq)<>'integer' OR typeof(ar)<>'integer' OR typeof(bq)<>'integer' OR typeof(br)<>'integer') AND NOT EXISTS(SELECT 1 FROM nc WHERE typeof(k)<>'integer' OR typeof(aq)<>'integer' OR typeof(ar)<>'integer' OR typeof(bq)<>'integer' OR typeof(br)<>'integer') AND typeof(gb.value)='integer' AND typeof(ga.value)='integer' AND typeof(nb.value)='integer' AND typeof(na.value)='integer'
 AND g.gross_before=gb.value AND g.gross_after=ga.value AND g.net_before=nb.value AND g.net_after=na.value));
 END;
COMMIT;
