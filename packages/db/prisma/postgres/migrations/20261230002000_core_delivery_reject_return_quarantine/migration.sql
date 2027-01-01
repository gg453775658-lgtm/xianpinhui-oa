-- C-B1: actual refusal and independently posted quarantine return.
BEGIN;

ALTER TABLE delivery_signature_request ADD COLUMN expected_resolution_version BIGINT NOT NULL DEFAULT 0 CHECK(expected_resolution_version>=0);

CREATE TABLE delivery_refusal_request (
 id TEXT NOT NULL CHECK(id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 org_id TEXT NOT NULL CHECK(org_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 project_id TEXT NOT NULL CHECK(project_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 warehouse_id TEXT NOT NULL CHECK(warehouse_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 dispatch_id TEXT NOT NULL CHECK(dispatch_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 reservation_id TEXT NOT NULL CHECK(reservation_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 sale_id TEXT NOT NULL CHECK(sale_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 sale_line_id TEXT NOT NULL CHECK(sale_line_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 customer_id TEXT NOT NULL CHECK(customer_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 sku_id TEXT NOT NULL CHECK(sku_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 base_unit_id TEXT NOT NULL CHECK(base_unit_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 maker_id TEXT NOT NULL CHECK(maker_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 expected_settlement_version BIGINT NOT NULL CHECK(expected_settlement_version>=0),
 expected_resolution_version BIGINT NOT NULL CHECK(expected_resolution_version>=0),
 actual_date TEXT NOT NULL CHECK(length(actual_date)=10 AND actual_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND actual_date=to_char(actual_date::date,'YYYY-MM-DD')),
 proof_kind TEXT NOT NULL CHECK(proof_kind='MANUAL_CUSTOMER_REFUSAL'),
 proof_reference TEXT NOT NULL CHECK(proof_reference ~ '^POD-MAN-20[0-9]{2}-[0-9]{6}$' AND right(proof_reference,6)<>'000000'),
 line_count BIGINT NOT NULL CHECK(line_count BETWEEN 1 AND 200),
 qty_e3 BIGINT NOT NULL CHECK(qty_e3>0),
 created_ms BIGINT NOT NULL CHECK(created_ms>=946656000000 AND created_ms<=253402185599999),
 trace TEXT NOT NULL CHECK(trace ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 request_version BIGINT NOT NULL DEFAULT 1 CHECK(request_version=1),
 PRIMARY KEY(id),
 UNIQUE(trace),
 UNIQUE(org_id,project_id,warehouse_id,id),
 FOREIGN KEY(dispatch_id) REFERENCES stock_dispatch(id),
 FOREIGN KEY(reservation_id) REFERENCES stock_reservation_request(id),
 FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id),
 FOREIGN KEY(org_id,project_id,warehouse_id) REFERENCES project_warehouse(org_id,project_id,warehouse_id)
);

CREATE TABLE delivery_refusal_request_line (
 id TEXT NOT NULL CHECK(id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 request_id TEXT NOT NULL REFERENCES delivery_refusal_request(id),
 transit_line_id TEXT NOT NULL REFERENCES transit_line(id),
 position BIGINT NOT NULL CHECK(position BETWEEN 1 AND 200),
 qty_e3 BIGINT NOT NULL CHECK(qty_e3>0),
 reason TEXT NOT NULL CHECK(reason IN ('QUANTITY_DISAGREEMENT','PACKAGE_DAMAGE','QUALITY_EXCEPTION','EXPIRY_EXCEEDED','CUSTOMER_REFUSES','OTHER_REVIEW')),
 PRIMARY KEY(id),
 UNIQUE(request_id,transit_line_id),
 UNIQUE(request_id,position)
);

CREATE TABLE delivery_refusal_event (
 request_id TEXT NOT NULL REFERENCES delivery_refusal_request(id),
 version BIGINT NOT NULL CHECK(version BETWEEN 1 AND 2),
 actor_id TEXT NOT NULL CHECK(actor_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 operation TEXT NOT NULL,
 reason TEXT,
 manual_reviewed BIGINT NOT NULL CHECK(manual_reviewed BETWEEN 0 AND 1),
 occurred_ms BIGINT NOT NULL CHECK(occurred_ms>=946656000000 AND occurred_ms<=253402185599999),
 business_day TEXT NOT NULL CHECK(length(business_day)=10 AND business_day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND business_day=to_char(business_day::date,'YYYY-MM-DD')),
 trace TEXT NOT NULL CHECK(trace ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 PRIMARY KEY(request_id,version),
 UNIQUE(trace),
 UNIQUE(request_id,version,actor_id,operation,trace),
 CHECK((operation='REQUESTED' AND version=1 AND manual_reviewed=0 AND reason IS NULL) OR (operation='CONFIRMED' AND version=2 AND manual_reviewed=1 AND reason IS NULL) OR (operation='CANCELLED' AND version=2 AND manual_reviewed=0 AND reason IS NOT NULL AND reason IN ('PROOF_NOT_CONFIRMED','QUANTITY_DISAGREEMENT','QUALITY_EXCEPTION','STALE_SOURCE','OTHER_REVIEW')) OR (operation='REJECTED' AND version=2 AND manual_reviewed=0 AND reason IS NOT NULL AND reason IN ('PROOF_NOT_CONFIRMED','QUANTITY_DISAGREEMENT','QUALITY_EXCEPTION','STALE_SOURCE','OTHER_REVIEW'))),
 CHECK(business_day=to_char(to_timestamp((occurred_ms)::double precision/1000) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD'))
);

CREATE TABLE delivery_refusal_command (
 org_id TEXT NOT NULL CHECK(org_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 project_id TEXT NOT NULL CHECK(project_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 warehouse_id TEXT NOT NULL CHECK(warehouse_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 version BIGINT NOT NULL CHECK(version BETWEEN 1 AND 2),
 actor_id TEXT NOT NULL CHECK(actor_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 operation TEXT NOT NULL,
 idem_key TEXT NOT NULL CHECK(idem_key ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$'),
 request_hash TEXT NOT NULL CHECK(request_hash ~ '^[a-f0-9]{64}$'),
 trace TEXT NOT NULL CHECK(trace ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 PRIMARY KEY(org_id,project_id,warehouse_id,actor_id,operation,idem_key),
 UNIQUE(request_id,version),
 UNIQUE(request_id,version,actor_id,operation,trace),
 UNIQUE(trace),
 FOREIGN KEY(org_id,project_id,warehouse_id,request_id) REFERENCES delivery_refusal_request(org_id,project_id,warehouse_id,id),
 FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id),
 FOREIGN KEY(request_id,version,actor_id,operation,trace) REFERENCES delivery_refusal_event(request_id,version,actor_id,operation,trace) DEFERRABLE INITIALLY DEFERRED
);

ALTER TABLE delivery_refusal_request ADD FOREIGN KEY(id,request_version) REFERENCES delivery_refusal_event(request_id,version) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE delivery_refusal_event ADD FOREIGN KEY(request_id,version,actor_id,operation,trace) REFERENCES delivery_refusal_command(request_id,version,actor_id,operation,trace) DEFERRABLE INITIALLY DEFERRED;

CREATE INDEX s20_delivery_refusal_scope ON delivery_refusal_request(org_id,project_id,warehouse_id,sku_id,id);
CREATE INDEX s20_delivery_refusal_dispatch ON delivery_refusal_request(dispatch_id,id);
CREATE INDEX s20_delivery_refusal_transit ON delivery_refusal_request_line(transit_line_id,request_id);

CREATE TRIGGER s20_delivery_refusal_req_immutable BEFORE UPDATE OR DELETE ON delivery_refusal_request FOR EACH ROW EXECUTE FUNCTION s19_immutable();
CREATE TRIGGER s20_delivery_refusal_req_truncate BEFORE TRUNCATE ON delivery_refusal_request FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();

CREATE TRIGGER s20_delivery_refusal_line_immutable BEFORE UPDATE OR DELETE ON delivery_refusal_request_line FOR EACH ROW EXECUTE FUNCTION s19_immutable();
CREATE TRIGGER s20_delivery_refusal_line_truncate BEFORE TRUNCATE ON delivery_refusal_request_line FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();

CREATE TRIGGER s20_delivery_refusal_ev_immutable BEFORE UPDATE OR DELETE ON delivery_refusal_event FOR EACH ROW EXECUTE FUNCTION s19_immutable();
CREATE TRIGGER s20_delivery_refusal_ev_truncate BEFORE TRUNCATE ON delivery_refusal_event FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();

CREATE TRIGGER s20_delivery_refusal_cmd_immutable BEFORE UPDATE OR DELETE ON delivery_refusal_command FOR EACH ROW EXECUTE FUNCTION s19_immutable();
CREATE TRIGGER s20_delivery_refusal_cmd_truncate BEFORE TRUNCATE ON delivery_refusal_command FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();

CREATE TABLE rejected_return_request (
 id TEXT NOT NULL CHECK(id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 org_id TEXT NOT NULL CHECK(org_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 project_id TEXT NOT NULL CHECK(project_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 warehouse_id TEXT NOT NULL CHECK(warehouse_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 dispatch_id TEXT NOT NULL CHECK(dispatch_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 reservation_id TEXT NOT NULL CHECK(reservation_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 sale_id TEXT NOT NULL CHECK(sale_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 sale_line_id TEXT NOT NULL CHECK(sale_line_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 customer_id TEXT NOT NULL CHECK(customer_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 sku_id TEXT NOT NULL CHECK(sku_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 base_unit_id TEXT NOT NULL CHECK(base_unit_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 maker_id TEXT NOT NULL CHECK(maker_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 refusal_id TEXT NOT NULL CHECK(refusal_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 expected_settlement_version BIGINT NOT NULL CHECK(expected_settlement_version>=0),
 expected_resolution_version BIGINT NOT NULL CHECK(expected_resolution_version>=0),
 actual_date TEXT NOT NULL CHECK(length(actual_date)=10 AND actual_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND actual_date=to_char(actual_date::date,'YYYY-MM-DD')),
 proof_kind TEXT NOT NULL CHECK(proof_kind='MANUAL_WAREHOUSE_RETURN'),
 proof_reference TEXT NOT NULL CHECK(proof_reference ~ '^RTR-MAN-20[0-9]{2}-[0-9]{6}$' AND right(proof_reference,6)<>'000000'),
 line_count BIGINT NOT NULL CHECK(line_count BETWEEN 1 AND 200),
 qty_e3 BIGINT NOT NULL CHECK(qty_e3>0),
 created_ms BIGINT NOT NULL CHECK(created_ms>=946656000000 AND created_ms<=253402185599999),
 trace TEXT NOT NULL CHECK(trace ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 request_version BIGINT NOT NULL DEFAULT 1 CHECK(request_version=1),
 PRIMARY KEY(id),
 UNIQUE(trace),
 UNIQUE(org_id,project_id,warehouse_id,id),
 FOREIGN KEY(dispatch_id) REFERENCES stock_dispatch(id),
 FOREIGN KEY(reservation_id) REFERENCES stock_reservation_request(id),
 FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id),
 FOREIGN KEY(org_id,project_id,warehouse_id) REFERENCES project_warehouse(org_id,project_id,warehouse_id),
 FOREIGN KEY(org_id,project_id,warehouse_id,refusal_id) REFERENCES delivery_refusal_request(org_id,project_id,warehouse_id,id)
);

CREATE TABLE rejected_return_request_line (
 id TEXT NOT NULL CHECK(id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 request_id TEXT NOT NULL REFERENCES rejected_return_request(id),
 transit_line_id TEXT NOT NULL REFERENCES transit_line(id),
 position BIGINT NOT NULL CHECK(position BETWEEN 1 AND 200),
 qty_e3 BIGINT NOT NULL CHECK(qty_e3>0),
 refusal_line_id TEXT NOT NULL REFERENCES delivery_refusal_request_line(id),
 lot_id TEXT NOT NULL REFERENCES production_lot(id),
 PRIMARY KEY(id),
 UNIQUE(request_id,transit_line_id),
 UNIQUE(request_id,position),
 UNIQUE(request_id,refusal_line_id),
 UNIQUE(request_id,refusal_line_id,qty_e3)
);

CREATE TABLE rejected_return_event (
 request_id TEXT NOT NULL REFERENCES rejected_return_request(id),
 version BIGINT NOT NULL CHECK(version BETWEEN 1 AND 3),
 actor_id TEXT NOT NULL CHECK(actor_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 operation TEXT NOT NULL,
 reason TEXT,
 manual_reviewed BIGINT NOT NULL CHECK(manual_reviewed BETWEEN 0 AND 1),
 occurred_ms BIGINT NOT NULL CHECK(occurred_ms>=946656000000 AND occurred_ms<=253402185599999),
 business_day TEXT NOT NULL CHECK(length(business_day)=10 AND business_day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND business_day=to_char(business_day::date,'YYYY-MM-DD')),
 trace TEXT NOT NULL CHECK(trace ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 PRIMARY KEY(request_id,version),
 UNIQUE(trace),
 UNIQUE(request_id,version,actor_id,operation,trace),
 CHECK((operation='REQUESTED' AND version=1 AND manual_reviewed=0 AND reason IS NULL) OR (operation='APPROVED' AND version=2 AND manual_reviewed=1 AND reason IS NULL) OR (operation='CANCELLED' AND version=2 AND manual_reviewed=0 AND reason IS NOT NULL AND reason IN ('PROOF_NOT_CONFIRMED','QUANTITY_DISAGREEMENT','QUALITY_EXCEPTION','STALE_SOURCE','OTHER_REVIEW')) OR (operation='REJECTED' AND version=2 AND manual_reviewed=0 AND reason IS NOT NULL AND reason IN ('PROOF_NOT_CONFIRMED','QUANTITY_DISAGREEMENT','QUALITY_EXCEPTION','STALE_SOURCE','OTHER_REVIEW')) OR (operation='VOIDED' AND version=3 AND manual_reviewed=0 AND reason IS NOT NULL AND reason IN ('PROOF_NOT_CONFIRMED','QUANTITY_DISAGREEMENT','QUALITY_EXCEPTION','STALE_SOURCE','OTHER_REVIEW')) OR (operation='POSTED' AND version=3 AND manual_reviewed=1 AND reason IS NULL)),
 CHECK(business_day=to_char(to_timestamp((occurred_ms)::double precision/1000) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD'))
);

CREATE TABLE rejected_return_command (
 org_id TEXT NOT NULL CHECK(org_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 project_id TEXT NOT NULL CHECK(project_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 warehouse_id TEXT NOT NULL CHECK(warehouse_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 version BIGINT NOT NULL CHECK(version BETWEEN 1 AND 3),
 actor_id TEXT NOT NULL CHECK(actor_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 operation TEXT NOT NULL,
 idem_key TEXT NOT NULL CHECK(idem_key ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$'),
 request_hash TEXT NOT NULL CHECK(request_hash ~ '^[a-f0-9]{64}$'),
 trace TEXT NOT NULL CHECK(trace ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 PRIMARY KEY(org_id,project_id,warehouse_id,actor_id,operation,idem_key),
 UNIQUE(request_id,version),
 UNIQUE(request_id,version,actor_id,operation,trace),
 UNIQUE(trace),
 FOREIGN KEY(org_id,project_id,warehouse_id,request_id) REFERENCES rejected_return_request(org_id,project_id,warehouse_id,id),
 FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id),
 FOREIGN KEY(request_id,version,actor_id,operation,trace) REFERENCES rejected_return_event(request_id,version,actor_id,operation,trace) DEFERRABLE INITIALLY DEFERRED
);

ALTER TABLE rejected_return_request ADD FOREIGN KEY(id,request_version) REFERENCES rejected_return_event(request_id,version) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE rejected_return_event ADD FOREIGN KEY(request_id,version,actor_id,operation,trace) REFERENCES rejected_return_command(request_id,version,actor_id,operation,trace) DEFERRABLE INITIALLY DEFERRED;

CREATE INDEX s20_rejected_return_scope ON rejected_return_request(org_id,project_id,warehouse_id,sku_id,id);
CREATE INDEX s20_rejected_return_dispatch ON rejected_return_request(dispatch_id,id);
CREATE INDEX s20_rejected_return_transit ON rejected_return_request_line(transit_line_id,request_id);

CREATE INDEX s20_ret_refusal ON rejected_return_request(refusal_id,id);
CREATE INDEX s20_ret_refline ON rejected_return_request_line(refusal_line_id,request_id);

CREATE TRIGGER s20_rejected_return_req_immutable BEFORE UPDATE OR DELETE ON rejected_return_request FOR EACH ROW EXECUTE FUNCTION s19_immutable();
CREATE TRIGGER s20_rejected_return_req_truncate BEFORE TRUNCATE ON rejected_return_request FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();

CREATE TRIGGER s20_rejected_return_line_immutable BEFORE UPDATE OR DELETE ON rejected_return_request_line FOR EACH ROW EXECUTE FUNCTION s19_immutable();
CREATE TRIGGER s20_rejected_return_line_truncate BEFORE TRUNCATE ON rejected_return_request_line FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();

CREATE TRIGGER s20_rejected_return_ev_immutable BEFORE UPDATE OR DELETE ON rejected_return_event FOR EACH ROW EXECUTE FUNCTION s19_immutable();
CREATE TRIGGER s20_rejected_return_ev_truncate BEFORE TRUNCATE ON rejected_return_event FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();

CREATE TRIGGER s20_rejected_return_cmd_immutable BEFORE UPDATE OR DELETE ON rejected_return_command FOR EACH ROW EXECUTE FUNCTION s19_immutable();
CREATE TRIGGER s20_rejected_return_cmd_truncate BEFORE TRUNCATE ON rejected_return_command FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();

CREATE TABLE rejected_return_posting (
 request_id TEXT PRIMARY KEY REFERENCES rejected_return_request(id),
 org_id TEXT NOT NULL CHECK(org_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 project_id TEXT NOT NULL CHECK(project_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 warehouse_id TEXT NOT NULL CHECK(warehouse_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 refusal_id TEXT NOT NULL CHECK(refusal_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 dispatch_id TEXT NOT NULL CHECK(dispatch_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 posting_id TEXT NOT NULL CHECK(posting_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 source_line_id TEXT NOT NULL CHECK(source_line_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 actor_id TEXT NOT NULL CHECK(actor_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 proof_reference TEXT NOT NULL CHECK(proof_reference ~ '^RTR-MAN-20[0-9]{2}-[0-9]{6}$' AND right(proof_reference,6)<>'000000'),
 qty_e3 BIGINT NOT NULL CHECK(qty_e3>0),
 cost_cents BIGINT NOT NULL CHECK(cost_cents>=0),
 occurred_ms BIGINT NOT NULL CHECK(occurred_ms>=946656000000 AND occurred_ms<=253402185599999),
 business_day TEXT NOT NULL CHECK(length(business_day)=10 AND business_day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND business_day=to_char(business_day::date,'YYYY-MM-DD')),
 trace TEXT NOT NULL CHECK(trace ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 request_hash TEXT NOT NULL CHECK(request_hash ~ '^[a-f0-9]{64}$'),
 event_version BIGINT NOT NULL DEFAULT 3 CHECK(event_version=3),
 UNIQUE(posting_id),
 UNIQUE(source_line_id),
 UNIQUE(trace),
 UNIQUE(dispatch_id,proof_reference),
 UNIQUE(org_id,project_id,posting_id),
 FOREIGN KEY(org_id,project_id,warehouse_id,request_id) REFERENCES rejected_return_request(org_id,project_id,warehouse_id,id),
 FOREIGN KEY(refusal_id) REFERENCES delivery_refusal_request(id),
 FOREIGN KEY(dispatch_id) REFERENCES stock_dispatch(id),
 FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id),
 FOREIGN KEY(org_id,project_id,source_line_id) REFERENCES doc_line(org_id,project_id,id),
 FOREIGN KEY(org_id,project_id,posting_id) REFERENCES posting_event(org_id,project_id,id) DEFERRABLE INITIALLY DEFERRED,
 FOREIGN KEY(request_id,event_version) REFERENCES rejected_return_event(request_id,version) DEFERRABLE INITIALLY DEFERRED,
 CHECK(business_day=to_char(to_timestamp((occurred_ms)::double precision/1000) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD'))
);

CREATE TABLE rejected_return_post_line (
 returned_layer_id TEXT NOT NULL CHECK(returned_layer_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') PRIMARY KEY,
 request_id TEXT NOT NULL REFERENCES rejected_return_posting(request_id),
 refusal_line_id TEXT NOT NULL REFERENCES delivery_refusal_request_line(id),
 transit_line_id TEXT NOT NULL REFERENCES transit_line(id),
 out_move_id TEXT NOT NULL REFERENCES stock_out_move(id),
 lot_id TEXT NOT NULL REFERENCES production_lot(id),
 original_layer_id TEXT NOT NULL REFERENCES cost_layer(id),
 goods_receipt_id TEXT NOT NULL REFERENCES goods_receipt(id),
 qty_e3 BIGINT NOT NULL CHECK(qty_e3>0),
 before_qty BIGINT NOT NULL CHECK(before_qty>=0),
 after_qty BIGINT NOT NULL CHECK(after_qty>=0),
 before_cost BIGINT NOT NULL CHECK(before_cost>=0),
 after_cost BIGINT NOT NULL CHECK(after_cost>=0),
 cost_cents BIGINT NOT NULL CHECK(cost_cents>=0),
 bucket TEXT NOT NULL CHECK(bucket='QUARANTINE'),
 movement_kind TEXT NOT NULL CHECK(movement_kind='IN_RETURN_QUARANTINE'),
 UNIQUE(request_id,refusal_line_id),
 UNIQUE(transit_line_id,before_qty),
 FOREIGN KEY(request_id,refusal_line_id,qty_e3) REFERENCES rejected_return_request_line(request_id,refusal_line_id,qty_e3),
 CHECK(after_qty>=before_qty AND after_qty-before_qty=qty_e3 AND after_cost>=before_cost AND after_cost-before_cost=cost_cents)
);

CREATE INDEX s20_post_refline ON rejected_return_post_line(refusal_line_id,request_id);

CREATE TRIGGER s20_return_post_immutable BEFORE UPDATE OR DELETE ON rejected_return_posting FOR EACH ROW EXECUTE FUNCTION s19_immutable();
CREATE TRIGGER s20_return_post_truncate BEFORE TRUNCATE ON rejected_return_posting FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();

CREATE TRIGGER s20_return_post_line_immutable BEFORE UPDATE OR DELETE ON rejected_return_post_line FOR EACH ROW EXECUTE FUNCTION s19_immutable();
CREATE TRIGGER s20_return_post_line_truncate BEFORE TRUNCATE ON rejected_return_post_line FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();

CREATE TABLE transit_outcome_guard (
 dispatch_id TEXT NOT NULL CHECK(dispatch_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 org_id TEXT NOT NULL CHECK(org_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 project_id TEXT NOT NULL CHECK(project_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 warehouse_id TEXT NOT NULL CHECK(warehouse_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 generation BIGINT NOT NULL CHECK(generation>=0),
 last_event_ms BIGINT NOT NULL CHECK(last_event_ms>=946656000000 AND last_event_ms<=253402185599999),
 last_trace TEXT NOT NULL CHECK(last_trace ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 PRIMARY KEY(dispatch_id),
 FOREIGN KEY(dispatch_id) REFERENCES stock_dispatch(id),
 FOREIGN KEY(org_id,project_id,warehouse_id) REFERENCES project_warehouse(org_id,project_id,warehouse_id)
);

CREATE TABLE transit_outcome_order (
 dispatch_id TEXT NOT NULL REFERENCES transit_outcome_guard(dispatch_id),
 seq BIGINT NOT NULL CHECK(seq>0),
 event_type TEXT NOT NULL CHECK(event_type IN ('SIGN','REFUSAL','RETURN')),
 signature_id TEXT UNIQUE REFERENCES delivery_signature_posting(request_id),
 refusal_id TEXT UNIQUE REFERENCES delivery_refusal_request(id),
 return_id TEXT UNIQUE REFERENCES rejected_return_posting(request_id),
 occurred_ms BIGINT NOT NULL CHECK(occurred_ms>=946656000000 AND occurred_ms<=253402185599999),
 trace TEXT NOT NULL CHECK(trace ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') UNIQUE,
 PRIMARY KEY(dispatch_id,seq),
 CHECK((event_type='SIGN' AND signature_id IS NOT NULL AND refusal_id IS NULL AND return_id IS NULL) OR (event_type='REFUSAL' AND signature_id IS NULL AND refusal_id IS NOT NULL AND return_id IS NULL) OR (event_type='RETURN' AND signature_id IS NULL AND refusal_id IS NULL AND return_id IS NOT NULL))
);

INSERT INTO transit_outcome_guard(dispatch_id,org_id,project_id,warehouse_id,generation,last_event_ms,last_trace)
 SELECT d.id,d.org_id,d.project_id,d.warehouse_id,(SELECT COUNT(*) FROM delivery_signature_posting s JOIN posting_event p ON p.id=s.posting_id WHERE s.dispatch_id=d.id),
 COALESCE((SELECT s.occurred_ms FROM delivery_signature_posting s JOIN posting_event p ON p.id=s.posting_id WHERE s.dispatch_id=d.id ORDER BY s.settlement_version DESC LIMIT 1),d.occurred_ms),
 COALESCE((SELECT s.trace FROM delivery_signature_posting s JOIN posting_event p ON p.id=s.posting_id WHERE s.dispatch_id=d.id ORDER BY s.settlement_version DESC LIMIT 1),d.trace)
 FROM stock_dispatch d JOIN posting_event p ON p.id=d.posting_id AND p.event_kind='STOCK_DISPATCH_POSTED';
 INSERT INTO transit_outcome_order(dispatch_id,seq,event_type,signature_id,occurred_ms,trace)
 SELECT s.dispatch_id,s.settlement_version,'SIGN',s.request_id,s.occurred_ms,s.trace FROM delivery_signature_posting s JOIN posting_event p ON p.id=s.posting_id AND p.event_kind='DELIVERY_SIGNATURE_POSTED';

CREATE TRIGGER s20_outcome_order_immutable BEFORE UPDATE OR DELETE ON transit_outcome_order FOR EACH ROW EXECUTE FUNCTION s19_immutable();
CREATE TRIGGER s20_outcome_order_truncate BEFORE TRUNCATE ON transit_outcome_order FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();

CREATE VIEW s20_source_versions AS SELECT g.*,
 (SELECT COUNT(*) FROM transit_outcome_order o WHERE o.dispatch_id=g.dispatch_id AND o.event_type='SIGN') AS settlement_version,
 (SELECT COUNT(*) FROM transit_outcome_order o WHERE o.dispatch_id=g.dispatch_id AND o.event_type<>'SIGN') AS resolution_version FROM transit_outcome_guard g;
 CREATE VIEW s20_confirmed_refusal AS SELECT l.*,r.dispatch_id,r.org_id,r.project_id,r.warehouse_id,r.sku_id,r.actual_date,e.occurred_ms AS confirmed_ms
 FROM delivery_refusal_request_line l JOIN delivery_refusal_request r ON r.id=l.request_id JOIN delivery_refusal_event e ON e.request_id=r.id AND e.operation='CONFIRMED';
 CREATE VIEW s20_transit_state AS SELECT t.*,
 COALESCE((SELECT SUM(x.qty_e3) FROM delivery_signature_post_line x JOIN delivery_signature_posting h ON h.request_id=x.request_id JOIN posting_event p ON p.id=h.posting_id WHERE x.transit_line_id=t.transit_line_id),0) AS signed_qty,
 COALESCE((SELECT SUM(x.qty_e3) FROM s20_confirmed_refusal x WHERE x.transit_line_id=t.transit_line_id),0) AS rejected_qty,
 COALESCE((SELECT SUM(x.qty_e3) FROM rejected_return_post_line x JOIN rejected_return_posting h ON h.request_id=x.request_id JOIN posting_event p ON p.id=h.posting_id WHERE x.transit_line_id=t.transit_line_id),0) AS returned_qty FROM s19_transit_source t;

DROP TRIGGER guard_permission_catalog ON permission;
DROP TRIGGER guard_role_permission_catalog ON role_permission;

INSERT INTO permission(code) VALUES ('delivery.refusal.read'),('delivery.refusal.request'),('delivery.refusal.review'),('stock.rejectedReturn.read'),('stock.rejectedReturn.record'),('stock.rejectedReturn.review'),('stock.rejectedReturn.post');
INSERT INTO role_permission(role_code,permission_code) VALUES ('OWNER','delivery.refusal.read'),('FINANCE','delivery.refusal.read'),('WAREHOUSE','delivery.refusal.read'),('SALESPERSON','delivery.refusal.read'),('WAREHOUSE','delivery.refusal.request'),('SALESPERSON','delivery.refusal.request'),('OWNER','delivery.refusal.review'),('OWNER','stock.rejectedReturn.read'),('FINANCE','stock.rejectedReturn.read'),('WAREHOUSE','stock.rejectedReturn.read'),('SALESPERSON','stock.rejectedReturn.read'),('WAREHOUSE','stock.rejectedReturn.record'),('OWNER','stock.rejectedReturn.review'),('WAREHOUSE','stock.rejectedReturn.post');

CREATE TRIGGER guard_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();
CREATE TRIGGER guard_role_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON role_permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();

UPDATE app_user SET auth_version=auth_version+1 WHERE EXISTS(SELECT 1 FROM user_role ur WHERE ur.org_id=app_user.org_id AND ur.user_id=app_user.id AND ur.role_code IN ('OWNER','FINANCE','WAREHOUSE','SALESPERSON'));

CREATE FUNCTION s20_sign_request_current_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF NOT EXISTS(SELECT 1 FROM s20_source_versions v WHERE v.dispatch_id=NEW.dispatch_id AND NEW.expected_settlement_version=v.settlement_version AND NEW.expected_resolution_version=v.resolution_version AND NEW.created_ms>=v.last_event_ms) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B1 invariant: s20_sign_request_current'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s20_sign_request_current BEFORE INSERT ON delivery_signature_request FOR EACH ROW EXECUTE FUNCTION s20_sign_request_current_fn();

CREATE FUNCTION s20_sign_event_current_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF NEW.operation IN ('REQUESTED','APPROVED','POSTED') AND NOT EXISTS(SELECT 1 FROM delivery_signature_request r JOIN s20_source_versions v ON v.dispatch_id=r.dispatch_id WHERE r.id=NEW.signature_id AND r.expected_settlement_version=v.settlement_version AND r.expected_resolution_version=v.resolution_version AND NEW.occurred_ms>=v.last_event_ms AND NOT EXISTS(SELECT 1 FROM delivery_signature_request_line l JOIN s20_transit_state t ON t.transit_line_id=l.transit_line_id WHERE l.signature_id=r.id AND l.qty_e3>t.qty_e3-t.signed_qty-t.rejected_qty)) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B1 invariant: s20_sign_event_current'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s20_sign_event_current BEFORE INSERT ON delivery_signature_event FOR EACH ROW EXECUTE FUNCTION s20_sign_event_current_fn();

CREATE FUNCTION s20_sign_seal_current_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF NEW.event_kind='DELIVERY_SIGNATURE_POSTED' AND NOT EXISTS(SELECT 1 FROM delivery_signature_posting h JOIN delivery_signature_request r ON r.id=h.request_id JOIN s20_source_versions v ON v.dispatch_id=r.dispatch_id WHERE h.posting_id=NEW.id AND r.expected_settlement_version=v.settlement_version AND r.expected_resolution_version=v.resolution_version AND h.occurred_ms>=v.last_event_ms AND NOT EXISTS(SELECT 1 FROM delivery_signature_request_line l JOIN s20_transit_state t ON t.transit_line_id=l.transit_line_id WHERE l.signature_id=r.id AND l.qty_e3>t.qty_e3-t.signed_qty-t.rejected_qty)) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B1 invariant: s20_sign_seal_current'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s20_sign_seal_current BEFORE INSERT ON posting_event FOR EACH ROW EXECUTE FUNCTION s20_sign_seal_current_fn();

CREATE FUNCTION s20_delivery_refusal_source_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF NOT EXISTS(SELECT 1 FROM s19_dispatch_source s JOIN s20_source_versions v ON v.dispatch_id=s.dispatch_id WHERE s.dispatch_id=NEW.dispatch_id AND NEW.org_id=s.org_id AND NEW.project_id=s.project_id AND NEW.warehouse_id=s.warehouse_id AND NEW.reservation_id=s.reservation_id AND NEW.sale_id=s.sale_id AND NEW.sale_line_id=s.sale_line_id AND NEW.customer_id=s.customer_id AND NEW.sku_id=s.sku_id AND NEW.base_unit_id=s.base_unit_id AND NEW.expected_settlement_version=v.settlement_version AND NEW.expected_resolution_version=v.resolution_version AND NEW.created_ms>=v.last_event_ms AND NEW.actual_date>=s.dispatch_day AND NEW.actual_date<=to_char(to_timestamp((NEW.created_ms)::double precision/1000) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') ) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B1 invariant: s20_delivery_refusal_source'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s20_delivery_refusal_source BEFORE INSERT ON delivery_refusal_request FOR EACH ROW EXECUTE FUNCTION s20_delivery_refusal_source_fn();

CREATE FUNCTION s20_delivery_refusal_line_source_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF EXISTS(SELECT 1 FROM delivery_refusal_event WHERE request_id=NEW.request_id) OR NOT EXISTS(SELECT 1 FROM delivery_refusal_request r JOIN s19_transit_source t ON t.dispatch_id=r.dispatch_id AND t.transit_line_id=NEW.transit_line_id WHERE r.id=NEW.request_id AND NEW.position=t.position AND NEW.qty_e3<=t.qty_e3 ) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B1 invariant: s20_delivery_refusal_line_source'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s20_delivery_refusal_line_source BEFORE INSERT ON delivery_refusal_request_line FOR EACH ROW EXECUTE FUNCTION s20_delivery_refusal_line_source_fn();

CREATE FUNCTION s20_delivery_refusal_event_seal_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF NOT EXISTS(SELECT 1 FROM delivery_refusal_request r JOIN s19_dispatch_source s ON s.dispatch_id=r.dispatch_id JOIN s20_source_versions v ON v.dispatch_id=r.dispatch_id LEFT JOIN delivery_refusal_event prior ON prior.request_id=r.id AND prior.version=NEW.version-1 WHERE r.id=NEW.request_id AND ((NEW.version=1 AND NEW.operation='REQUESTED' AND NEW.actor_id=r.maker_id AND NEW.trace=r.trace AND NEW.occurred_ms=r.created_ms AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='delivery.refusal.request'
 WHERE u.org_id=r.org_id AND u.id=r.maker_id AND u.enabled=1 AND ur.role_code IN ('WAREHOUSE','SALESPERSON') AND (ur.role_code='OWNER' OR (EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code))) AND (ur.role_code<>'SALESPERSON' OR u.id=s.requester_id)) AND r.expected_settlement_version=v.settlement_version AND r.expected_resolution_version=v.resolution_version AND NEW.occurred_ms>=v.last_event_ms AND NOT EXISTS(SELECT 1 FROM delivery_refusal_request x JOIN delivery_refusal_event e ON e.request_id=x.id AND e.operation='CONFIRMED' WHERE x.dispatch_id=r.dispatch_id AND x.proof_reference=r.proof_reference AND x.id<>r.id) AND NOT EXISTS(SELECT 1 FROM delivery_refusal_request_line l JOIN s20_transit_state t ON t.transit_line_id=l.transit_line_id WHERE l.request_id=r.id AND l.qty_e3>t.qty_e3-t.signed_qty-t.rejected_qty) AND (SELECT COUNT(*) FROM delivery_refusal_request_line l WHERE l.request_id=r.id)=r.line_count AND (SELECT SUM(l.qty_e3) FROM delivery_refusal_request_line l WHERE l.request_id=r.id)=r.qty_e3) OR (NEW.version=2 AND prior.operation='REQUESTED' AND NEW.occurred_ms>=prior.occurred_ms AND ((NEW.operation='CANCELLED' AND NEW.actor_id=r.maker_id AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='delivery.refusal.request'
 WHERE u.org_id=r.org_id AND u.id=NEW.actor_id AND u.enabled=1 AND ur.role_code IN ('WAREHOUSE','SALESPERSON') AND (ur.role_code='OWNER' OR (EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code))) AND (ur.role_code<>'SALESPERSON' OR u.id=s.requester_id))) OR (NEW.actor_id<>r.maker_id AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='delivery.refusal.review'
 WHERE u.org_id=r.org_id AND u.id=NEW.actor_id AND u.enabled=1 AND ur.role_code IN ('OWNER') AND (ur.role_code='OWNER' OR (EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code)))) AND (NEW.operation='REJECTED' OR (NEW.operation='CONFIRMED' AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='delivery.refusal.request'
 WHERE u.org_id=r.org_id AND u.id=r.maker_id AND u.enabled=1 AND ur.role_code IN ('WAREHOUSE','SALESPERSON') AND (ur.role_code='OWNER' OR (EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code))) AND (ur.role_code<>'SALESPERSON' OR u.id=s.requester_id)) AND r.expected_settlement_version=v.settlement_version AND r.expected_resolution_version=v.resolution_version AND NEW.occurred_ms>=v.last_event_ms AND NOT EXISTS(SELECT 1 FROM delivery_refusal_request x JOIN delivery_refusal_event e ON e.request_id=x.id AND e.operation='CONFIRMED' WHERE x.dispatch_id=r.dispatch_id AND x.proof_reference=r.proof_reference AND x.id<>r.id) AND NOT EXISTS(SELECT 1 FROM delivery_refusal_request_line l JOIN s20_transit_state t ON t.transit_line_id=l.transit_line_id WHERE l.request_id=r.id AND l.qty_e3>t.qty_e3-t.signed_qty-t.rejected_qty)))))))) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B1 invariant: s20_delivery_refusal_event_seal'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s20_delivery_refusal_event_seal BEFORE INSERT ON delivery_refusal_event FOR EACH ROW EXECUTE FUNCTION s20_delivery_refusal_event_seal_fn();

CREATE FUNCTION s20_rejected_return_source_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF NOT EXISTS(SELECT 1 FROM s19_dispatch_source s JOIN s20_source_versions v ON v.dispatch_id=s.dispatch_id WHERE s.dispatch_id=NEW.dispatch_id AND NEW.org_id=s.org_id AND NEW.project_id=s.project_id AND NEW.warehouse_id=s.warehouse_id AND NEW.reservation_id=s.reservation_id AND NEW.sale_id=s.sale_id AND NEW.sale_line_id=s.sale_line_id AND NEW.customer_id=s.customer_id AND NEW.sku_id=s.sku_id AND NEW.base_unit_id=s.base_unit_id AND NEW.expected_settlement_version=v.settlement_version AND NEW.expected_resolution_version=v.resolution_version AND NEW.created_ms>=v.last_event_ms AND NEW.actual_date>=s.dispatch_day AND NEW.actual_date<=to_char(to_timestamp((NEW.created_ms)::double precision/1000) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')  AND EXISTS(SELECT 1 FROM delivery_refusal_request f JOIN delivery_refusal_event fe ON fe.request_id=f.id AND fe.operation='CONFIRMED' WHERE f.id=NEW.refusal_id AND f.dispatch_id=NEW.dispatch_id AND f.org_id=NEW.org_id AND f.project_id=NEW.project_id AND f.warehouse_id=NEW.warehouse_id AND NEW.actual_date>=f.actual_date AND NEW.created_ms>=fe.occurred_ms)) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B1 invariant: s20_rejected_return_source'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s20_rejected_return_source BEFORE INSERT ON rejected_return_request FOR EACH ROW EXECUTE FUNCTION s20_rejected_return_source_fn();

CREATE FUNCTION s20_rejected_return_line_source_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF EXISTS(SELECT 1 FROM rejected_return_event WHERE request_id=NEW.request_id) OR NOT EXISTS(SELECT 1 FROM rejected_return_request r JOIN s19_transit_source t ON t.dispatch_id=r.dispatch_id AND t.transit_line_id=NEW.transit_line_id WHERE r.id=NEW.request_id AND NEW.position=t.position AND NEW.qty_e3<=t.qty_e3  AND EXISTS(SELECT 1 FROM s20_confirmed_refusal f WHERE f.id=NEW.refusal_line_id AND f.request_id=r.refusal_id AND f.transit_line_id=t.transit_line_id AND NEW.lot_id=t.lot_id AND NEW.qty_e3<=f.qty_e3)) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B1 invariant: s20_rejected_return_line_source'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s20_rejected_return_line_source BEFORE INSERT ON rejected_return_request_line FOR EACH ROW EXECUTE FUNCTION s20_rejected_return_line_source_fn();

CREATE FUNCTION s20_rejected_return_event_seal_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF NOT EXISTS(SELECT 1 FROM rejected_return_request r JOIN s19_dispatch_source s ON s.dispatch_id=r.dispatch_id JOIN s20_source_versions v ON v.dispatch_id=r.dispatch_id LEFT JOIN rejected_return_event prior ON prior.request_id=r.id AND prior.version=NEW.version-1 WHERE r.id=NEW.request_id AND ((NEW.version=1 AND NEW.operation='REQUESTED' AND NEW.actor_id=r.maker_id AND NEW.trace=r.trace AND NEW.occurred_ms=r.created_ms AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='stock.rejectedReturn.record'
 WHERE u.org_id=r.org_id AND u.id=r.maker_id AND u.enabled=1 AND ur.role_code IN ('WAREHOUSE') AND (ur.role_code='OWNER' OR (EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code)))) AND r.expected_settlement_version=v.settlement_version AND r.expected_resolution_version=v.resolution_version AND NEW.occurred_ms>=v.last_event_ms AND NOT EXISTS(SELECT 1 FROM rejected_return_posting x WHERE x.dispatch_id=r.dispatch_id AND x.proof_reference=r.proof_reference AND x.request_id<>r.id) AND NOT EXISTS(SELECT 1 FROM rejected_return_request_line l JOIN s20_confirmed_refusal f ON f.id=l.refusal_line_id WHERE l.request_id=r.id AND l.qty_e3>f.qty_e3-COALESCE((SELECT SUM(z.qty_e3) FROM rejected_return_post_line z JOIN rejected_return_posting h ON h.request_id=z.request_id JOIN posting_event p ON p.id=h.posting_id WHERE z.refusal_line_id=l.refusal_line_id),0)) AND (SELECT COUNT(*) FROM rejected_return_request_line l WHERE l.request_id=r.id)=r.line_count AND (SELECT SUM(l.qty_e3) FROM rejected_return_request_line l WHERE l.request_id=r.id)=r.qty_e3) OR (NEW.version=2 AND prior.operation='REQUESTED' AND NEW.occurred_ms>=prior.occurred_ms AND ((NEW.operation='CANCELLED' AND NEW.actor_id=r.maker_id AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='stock.rejectedReturn.record'
 WHERE u.org_id=r.org_id AND u.id=NEW.actor_id AND u.enabled=1 AND ur.role_code IN ('WAREHOUSE') AND (ur.role_code='OWNER' OR (EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code))))) OR (NEW.actor_id<>r.maker_id AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='stock.rejectedReturn.review'
 WHERE u.org_id=r.org_id AND u.id=NEW.actor_id AND u.enabled=1 AND ur.role_code IN ('OWNER') AND (ur.role_code='OWNER' OR (EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code)))) AND (NEW.operation='REJECTED' OR (NEW.operation='APPROVED' AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='stock.rejectedReturn.record'
 WHERE u.org_id=r.org_id AND u.id=r.maker_id AND u.enabled=1 AND ur.role_code IN ('WAREHOUSE') AND (ur.role_code='OWNER' OR (EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code)))) AND r.expected_settlement_version=v.settlement_version AND r.expected_resolution_version=v.resolution_version AND NEW.occurred_ms>=v.last_event_ms AND NOT EXISTS(SELECT 1 FROM rejected_return_posting x WHERE x.dispatch_id=r.dispatch_id AND x.proof_reference=r.proof_reference AND x.request_id<>r.id) AND NOT EXISTS(SELECT 1 FROM rejected_return_request_line l JOIN s20_confirmed_refusal f ON f.id=l.refusal_line_id WHERE l.request_id=r.id AND l.qty_e3>f.qty_e3-COALESCE((SELECT SUM(z.qty_e3) FROM rejected_return_post_line z JOIN rejected_return_posting h ON h.request_id=z.request_id JOIN posting_event p ON p.id=h.posting_id WHERE z.refusal_line_id=l.refusal_line_id),0))))))) OR (NEW.version=3 AND prior.operation='APPROVED' AND NEW.occurred_ms>=prior.occurred_ms AND NEW.actor_id<>r.maker_id AND ((NEW.operation='VOIDED' AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='stock.rejectedReturn.review'
 WHERE u.org_id=r.org_id AND u.id=NEW.actor_id AND u.enabled=1 AND ur.role_code IN ('OWNER') AND (ur.role_code='OWNER' OR (EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code)))))
 OR (NEW.operation='POSTED' AND NEW.actor_id<>prior.actor_id AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='stock.rejectedReturn.post'
 WHERE u.org_id=r.org_id AND u.id=NEW.actor_id AND u.enabled=1 AND ur.role_code IN ('WAREHOUSE') AND (ur.role_code='OWNER' OR (EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code)))) AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='stock.rejectedReturn.record'
 WHERE u.org_id=r.org_id AND u.id=r.maker_id AND u.enabled=1 AND ur.role_code IN ('WAREHOUSE') AND (ur.role_code='OWNER' OR (EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code)))) AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='stock.rejectedReturn.review'
 WHERE u.org_id=r.org_id AND u.id=prior.actor_id AND u.enabled=1 AND ur.role_code IN ('OWNER') AND (ur.role_code='OWNER' OR (EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code)))) AND r.expected_settlement_version=v.settlement_version AND r.expected_resolution_version=v.resolution_version AND NEW.occurred_ms>=v.last_event_ms AND NOT EXISTS(SELECT 1 FROM rejected_return_posting x WHERE x.dispatch_id=r.dispatch_id AND x.proof_reference=r.proof_reference AND x.request_id<>r.id) AND NOT EXISTS(SELECT 1 FROM rejected_return_request_line l JOIN s20_confirmed_refusal f ON f.id=l.refusal_line_id WHERE l.request_id=r.id AND l.qty_e3>f.qty_e3-COALESCE((SELECT SUM(z.qty_e3) FROM rejected_return_post_line z JOIN rejected_return_posting h ON h.request_id=z.request_id JOIN posting_event p ON p.id=h.posting_id WHERE z.refusal_line_id=l.refusal_line_id),0))
 AND EXISTS(SELECT 1 FROM rejected_return_posting h WHERE h.request_id=r.id AND h.actor_id=NEW.actor_id AND h.trace=NEW.trace AND h.occurred_ms=NEW.occurred_ms AND h.business_day=NEW.business_day)))))) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B1 invariant: s20_rejected_return_event_seal'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s20_rejected_return_event_seal BEFORE INSERT ON rejected_return_event FOR EACH ROW EXECUTE FUNCTION s20_rejected_return_event_seal_fn();

CREATE FUNCTION s20_return_post_prepare_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF EXISTS(SELECT 1 FROM posting_event p WHERE p.id=NEW.posting_id OR p.source_line_id=NEW.source_line_id) OR NOT EXISTS(
 SELECT 1 FROM rejected_return_request r JOIN rejected_return_event e ON e.request_id=r.id AND e.version=2 AND e.operation='APPROVED'
 JOIN s20_source_versions v ON v.dispatch_id=r.dispatch_id JOIN doc_header h ON h.id=r.id JOIN doc_line l ON l.id=NEW.source_line_id AND l.header_id=h.id
 WHERE r.id=NEW.request_id AND NEW.org_id=r.org_id AND NEW.project_id=r.project_id AND NEW.warehouse_id=r.warehouse_id AND NEW.dispatch_id=r.dispatch_id AND NEW.refusal_id=r.refusal_id AND NEW.proof_reference=r.proof_reference AND NEW.qty_e3=r.qty_e3
 AND h.org_id=r.org_id AND h.project_id=r.project_id AND h.doc_type='REJECTED_RETURN' AND h.doc_no='RTR-'||r.id AND h.status='APPROVED' AND h.maker_id=r.maker_id AND h.approver_id=e.actor_id
 AND l.org_id=r.org_id AND l.project_id=r.project_id AND NEW.occurred_ms>=e.occurred_ms AND NEW.occurred_ms>=v.last_event_ms AND r.expected_settlement_version=v.settlement_version AND r.expected_resolution_version=v.resolution_version AND NOT EXISTS(SELECT 1 FROM rejected_return_event x WHERE x.request_id=r.id AND x.version=3)) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B1 invariant: s20_return_post_prepare'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s20_return_post_prepare BEFORE INSERT ON rejected_return_posting FOR EACH ROW EXECUTE FUNCTION s20_return_post_prepare_fn();

CREATE FUNCTION s20_return_post_line_source_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF EXISTS(SELECT 1 FROM rejected_return_posting h JOIN posting_event p ON p.id=h.posting_id WHERE h.request_id=NEW.request_id) OR NOT EXISTS(
 SELECT 1 FROM rejected_return_posting h JOIN rejected_return_request_line l ON l.request_id=h.request_id AND l.refusal_line_id=NEW.refusal_line_id JOIN s20_confirmed_refusal f ON f.id=l.refusal_line_id
 JOIN s20_transit_state t ON t.dispatch_id=h.dispatch_id AND t.transit_line_id=l.transit_line_id JOIN stock_out_move m ON m.id=t.out_move_id JOIN cost_layer c ON c.id=m.layer_id
 WHERE h.request_id=NEW.request_id AND f.request_id=h.refusal_id AND NEW.transit_line_id=t.transit_line_id AND NEW.out_move_id=t.out_move_id AND NEW.lot_id=t.lot_id AND NEW.original_layer_id=m.layer_id AND NEW.goods_receipt_id=c.receipt_id
 AND NEW.qty_e3=l.qty_e3 AND NEW.after_qty<=t.rejected_qty AND NEW.after_qty<=t.qty_e3-t.signed_qty AND NEW.after_cost<=t.cost_cents
 AND NEW.before_qty=COALESCE((SELECT MAX(x.after_qty) FROM rejected_return_post_line x WHERE x.transit_line_id=NEW.transit_line_id),0)
 AND NEW.before_cost=COALESCE((SELECT MAX(x.after_cost) FROM rejected_return_post_line x WHERE x.transit_line_id=NEW.transit_line_id),0)
 AND NEW.qty_e3<=f.qty_e3-COALESCE((SELECT SUM(x.qty_e3) FROM rejected_return_post_line x WHERE x.refusal_line_id=NEW.refusal_line_id),0)
 AND NEW.before_cost=t.cost_cents-div(2*(t.cost_cents)::numeric*(t.qty_e3-NEW.before_qty)+t.qty_e3,2*(t.qty_e3)::numeric) AND NEW.after_cost=t.cost_cents-div(2*(t.cost_cents)::numeric*(t.qty_e3-NEW.after_qty)+t.qty_e3,2*(t.qty_e3)::numeric)) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B1 invariant: s20_return_post_line_source'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s20_return_post_line_source BEFORE INSERT ON rejected_return_post_line FOR EACH ROW EXECUTE FUNCTION s20_return_post_line_source_fn();

CREATE OR REPLACE FUNCTION seal_posting_event() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  PERFORM h.id FROM doc_header h JOIN doc_line l ON l.header_id=h.id WHERE l.id=NEW.source_line_id FOR UPDATE OF h,l;
  IF NOT EXISTS (SELECT 1 FROM doc_line l JOIN doc_header h ON h.id=l.header_id AND h.org_id=l.org_id AND h.project_id=l.project_id WHERE l.id=NEW.source_line_id AND l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND h.status='APPROVED' AND h.maker_id<>NEW.actor_id AND h.approver_id<>NEW.actor_id) OR (NOT EXISTS (SELECT 1 FROM journal_event j WHERE j.posting_id=NEW.id AND j.org_id=NEW.org_id AND j.project_id=NEW.project_id) AND NOT (NEW.event_kind='STOCK_DISPATCH_POSTED' AND EXISTS(SELECT 1 FROM stock_dispatch d WHERE d.id=NEW.occurrence AND d.posting_id=NEW.id AND d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.qty_e3>0 AND d.cost_cents=0)) AND NOT (NEW.event_kind='DELIVERY_SIGNATURE_POSTED' AND EXISTS(SELECT 1 FROM delivery_signature_posting h WHERE h.request_id=NEW.occurrence AND h.posting_id=NEW.id AND h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.qty_e3>0 AND h.gross_cents=0 AND h.cost_cents=0)) AND NOT (NEW.event_kind='DELIVERY_REJECT_RETURN_POSTED' AND EXISTS(SELECT 1 FROM rejected_return_posting h WHERE h.request_id=NEW.occurrence AND h.posting_id=NEW.id AND h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.qty_e3>0 AND h.cost_cents=0))) OR NOT EXISTS (SELECT 1 FROM idempotency i WHERE i.posting_id=NEW.id AND i.org_id=NEW.org_id AND i.project_id=NEW.project_id AND i.actor_id=NEW.actor_id AND i.operation=NEW.event_kind AND i.request_hash=NEW.request_hash) OR NOT EXISTS (SELECT 1 FROM outbox o WHERE o.posting_id=NEW.id AND o.org_id=NEW.org_id AND o.project_id=NEW.project_id) THEN RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='posting requires approval, separate actor and complete children'; END IF;
  RETURN NEW;
END; $$;

CREATE FUNCTION s20_return_typed_seal_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF (NEW.event_kind='DELIVERY_REJECT_RETURN_POSTED' OR EXISTS(SELECT 1 FROM rejected_return_posting WHERE posting_id=NEW.id) OR EXISTS(SELECT 1 FROM doc_line l JOIN doc_header d ON d.id=l.header_id WHERE l.id=NEW.source_line_id AND d.doc_type='REJECTED_RETURN')) AND NOT EXISTS(
 SELECT 1 FROM rejected_return_posting h JOIN rejected_return_request r ON r.id=h.request_id JOIN rejected_return_event e ON e.request_id=r.id AND e.version=3 AND e.operation='POSTED'
 JOIN rejected_return_event a ON a.request_id=r.id AND a.version=2 AND a.operation='APPROVED' JOIN rejected_return_command c ON c.request_id=r.id AND c.version=3
 JOIN s20_source_versions v ON v.dispatch_id=r.dispatch_id JOIN doc_header d ON d.id=r.id JOIN doc_line l ON l.id=h.source_line_id AND l.header_id=d.id JOIN idempotency i ON i.posting_id=h.posting_id AND i.org_id=h.org_id AND i.project_id=h.project_id JOIN outbox o ON o.posting_id=h.posting_id
 WHERE NEW.event_kind='DELIVERY_REJECT_RETURN_POSTED' AND NEW.occurrence=r.id AND NEW.id=h.posting_id AND NEW.org_id=h.org_id AND NEW.project_id=h.project_id AND NEW.source_line_id=h.source_line_id AND NEW.actor_id=h.actor_id AND NEW.business_day=h.business_day AND NEW.request_hash=h.request_hash AND NEW.posted_at=to_char(to_timestamp((h.occurred_ms)::double precision/1000) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
 AND d.org_id=r.org_id AND d.project_id=r.project_id AND d.doc_type='REJECTED_RETURN' AND d.doc_no='RTR-'||r.id AND d.status='APPROVED' AND d.maker_id=r.maker_id AND d.approver_id=a.actor_id
 AND h.actor_id=e.actor_id AND h.trace=e.trace AND h.occurred_ms=e.occurred_ms AND h.request_hash=c.request_hash AND c.actor_id=e.actor_id AND c.operation='POSTED' AND c.trace=e.trace AND c.idem_key=i.idem_key AND i.operation=NEW.event_kind AND i.actor_id=h.actor_id AND i.request_hash=h.request_hash AND o.topic='POSTING_RECORDED'
 AND r.expected_settlement_version=v.settlement_version AND r.expected_resolution_version=v.resolution_version AND h.occurred_ms>=v.last_event_ms
 AND (SELECT COUNT(*) FROM rejected_return_post_line m WHERE m.request_id=r.id)=r.line_count AND (SELECT SUM(m.qty_e3) FROM rejected_return_post_line m WHERE m.request_id=r.id)=h.qty_e3 AND (SELECT SUM(m.cost_cents) FROM rejected_return_post_line m WHERE m.request_id=r.id)=h.cost_cents
 AND ((h.cost_cents=0 AND NOT EXISTS(SELECT 1 FROM journal_event j WHERE j.posting_id=h.posting_id) AND NOT EXISTS(SELECT 1 FROM journal_line j WHERE j.posting_id=h.posting_id)) OR
 (h.cost_cents>0 AND EXISTS(SELECT 1 FROM journal_event j WHERE j.posting_id=h.posting_id AND j.org_id=h.org_id AND j.project_id=h.project_id AND j.line_count=2 AND j.total_cents=h.cost_cents) AND (SELECT COUNT(*) FROM journal_line j WHERE j.posting_id=h.posting_id)=2
 AND EXISTS(SELECT 1 FROM journal_line j WHERE j.posting_id=h.posting_id AND j.org_id=h.org_id AND j.project_id=h.project_id AND j.line_no=1 AND j.account_code='INVENTORY_ASSET' AND j.currency='CNY' AND j.debit_cents=h.cost_cents AND j.credit_cents=0)
 AND EXISTS(SELECT 1 FROM journal_line j WHERE j.posting_id=h.posting_id AND j.org_id=h.org_id AND j.project_id=h.project_id AND j.line_no=2 AND j.account_code='INVENTORY_IN_TRANSIT' AND j.currency='CNY' AND j.debit_cents=0 AND j.credit_cents=h.cost_cents)))) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B1 invariant: s20_return_typed_seal'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s20_return_typed_seal BEFORE INSERT ON posting_event FOR EACH ROW EXECUTE FUNCTION s20_return_typed_seal_fn();

CREATE FUNCTION s20_return_late_journal_event_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF EXISTS(SELECT 1 FROM posting_event WHERE id=NEW.posting_id AND event_kind='DELIVERY_REJECT_RETURN_POSTED') THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B1 invariant: s20_return_late_journal_event'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s20_return_late_journal_event BEFORE INSERT ON journal_event FOR EACH ROW EXECUTE FUNCTION s20_return_late_journal_event_fn();

CREATE FUNCTION s20_return_late_journal_line_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF EXISTS(SELECT 1 FROM posting_event WHERE id=NEW.posting_id AND event_kind='DELIVERY_REJECT_RETURN_POSTED') THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B1 invariant: s20_return_late_journal_line'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s20_return_late_journal_line BEFORE INSERT ON journal_line FOR EACH ROW EXECUTE FUNCTION s20_return_late_journal_line_fn();

CREATE FUNCTION s20_guard_insert_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF EXISTS(SELECT 1 FROM transit_outcome_guard WHERE dispatch_id=NEW.dispatch_id) OR NOT EXISTS(SELECT 1 FROM s19_dispatch_source s JOIN stock_dispatch d ON d.id=s.dispatch_id WHERE d.id=NEW.dispatch_id AND d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.warehouse_id=NEW.warehouse_id AND NEW.generation=0 AND NEW.last_event_ms=d.occurred_ms AND NEW.last_trace=d.trace) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B1 invariant: s20_guard_insert'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s20_guard_insert BEFORE INSERT ON transit_outcome_guard FOR EACH ROW EXECUTE FUNCTION s20_guard_insert_fn();

CREATE FUNCTION s20_guard_update_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF NEW.dispatch_id<>OLD.dispatch_id OR NEW.org_id<>OLD.org_id OR NEW.project_id<>OLD.project_id OR NEW.warehouse_id<>OLD.warehouse_id OR NEW.generation<>OLD.generation+1 OR NEW.last_event_ms<OLD.last_event_ms OR NOT EXISTS(SELECT 1 FROM transit_outcome_order o WHERE o.dispatch_id=NEW.dispatch_id AND o.seq=NEW.generation AND o.occurred_ms=NEW.last_event_ms AND o.trace=NEW.last_trace) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B1 invariant: s20_guard_update'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s20_guard_update BEFORE UPDATE ON transit_outcome_guard FOR EACH ROW EXECUTE FUNCTION s20_guard_update_fn();

CREATE TRIGGER s20_guard_delete BEFORE DELETE ON transit_outcome_guard FOR EACH ROW EXECUTE FUNCTION s19_immutable();
CREATE TRIGGER s20_guard_truncate BEFORE TRUNCATE ON transit_outcome_guard FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();

CREATE FUNCTION s20_order_source_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF NOT EXISTS(SELECT 1 FROM transit_outcome_guard g WHERE g.dispatch_id=NEW.dispatch_id AND NEW.seq=g.generation+1 AND NEW.occurred_ms>=g.last_event_ms) OR NOT (
 (NEW.event_type='SIGN' AND EXISTS(SELECT 1 FROM delivery_signature_posting h JOIN posting_event p ON p.id=h.posting_id AND p.event_kind='DELIVERY_SIGNATURE_POSTED' WHERE h.request_id=NEW.signature_id AND h.dispatch_id=NEW.dispatch_id AND h.occurred_ms=NEW.occurred_ms AND h.trace=NEW.trace))
 OR (NEW.event_type='REFUSAL' AND EXISTS(SELECT 1 FROM delivery_refusal_request r JOIN delivery_refusal_event e ON e.request_id=r.id AND e.operation='CONFIRMED' WHERE r.id=NEW.refusal_id AND r.dispatch_id=NEW.dispatch_id AND e.occurred_ms=NEW.occurred_ms AND e.trace=NEW.trace))
 OR (NEW.event_type='RETURN' AND EXISTS(SELECT 1 FROM rejected_return_posting h JOIN posting_event p ON p.id=h.posting_id AND p.event_kind='DELIVERY_REJECT_RETURN_POSTED' WHERE h.request_id=NEW.return_id AND h.dispatch_id=NEW.dispatch_id AND h.occurred_ms=NEW.occurred_ms AND h.trace=NEW.trace))) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B1 invariant: s20_order_source'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s20_order_source BEFORE INSERT ON transit_outcome_order FOR EACH ROW EXECUTE FUNCTION s20_order_source_fn();

CREATE FUNCTION s20_order_advance_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
UPDATE transit_outcome_guard SET generation=NEW.seq,last_event_ms=NEW.occurred_ms,last_trace=NEW.trace WHERE dispatch_id=NEW.dispatch_id;
RETURN NEW; END; $$;
CREATE TRIGGER s20_order_advance AFTER INSERT ON transit_outcome_order FOR EACH ROW EXECUTE FUNCTION s20_order_advance_fn();

CREATE FUNCTION s20_dispatch_start_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
INSERT INTO transit_outcome_guard(dispatch_id,org_id,project_id,warehouse_id,generation,last_event_ms,last_trace) SELECT d.id,d.org_id,d.project_id,d.warehouse_id,0,d.occurred_ms,d.trace FROM stock_dispatch d WHERE d.posting_id=NEW.id AND NEW.event_kind='STOCK_DISPATCH_POSTED';
RETURN NEW; END; $$;
CREATE TRIGGER s20_dispatch_start AFTER INSERT ON posting_event FOR EACH ROW EXECUTE FUNCTION s20_dispatch_start_fn();

CREATE FUNCTION s20_signature_outcome_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
INSERT INTO transit_outcome_order(dispatch_id,seq,event_type,signature_id,occurred_ms,trace) SELECT h.dispatch_id,g.generation+1,'SIGN',h.request_id,h.occurred_ms,h.trace FROM delivery_signature_posting h JOIN transit_outcome_guard g ON g.dispatch_id=h.dispatch_id WHERE h.posting_id=NEW.id AND NEW.event_kind='DELIVERY_SIGNATURE_POSTED';
RETURN NEW; END; $$;
CREATE TRIGGER s20_signature_outcome AFTER INSERT ON posting_event FOR EACH ROW EXECUTE FUNCTION s20_signature_outcome_fn();

CREATE FUNCTION s20_refusal_outcome_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
INSERT INTO transit_outcome_order(dispatch_id,seq,event_type,refusal_id,occurred_ms,trace) SELECT r.dispatch_id,g.generation+1,'REFUSAL',r.id,NEW.occurred_ms,NEW.trace FROM delivery_refusal_request r JOIN transit_outcome_guard g ON g.dispatch_id=r.dispatch_id WHERE r.id=NEW.request_id AND NEW.operation='CONFIRMED';
RETURN NEW; END; $$;
CREATE TRIGGER s20_refusal_outcome AFTER INSERT ON delivery_refusal_event FOR EACH ROW EXECUTE FUNCTION s20_refusal_outcome_fn();

CREATE FUNCTION s20_return_outcome_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
INSERT INTO transit_outcome_order(dispatch_id,seq,event_type,return_id,occurred_ms,trace) SELECT h.dispatch_id,g.generation+1,'RETURN',h.request_id,h.occurred_ms,h.trace FROM rejected_return_posting h JOIN transit_outcome_guard g ON g.dispatch_id=h.dispatch_id WHERE h.posting_id=NEW.id AND NEW.event_kind='DELIVERY_REJECT_RETURN_POSTED';
RETURN NEW; END; $$;
CREATE TRIGGER s20_return_outcome AFTER INSERT ON posting_event FOR EACH ROW EXECUTE FUNCTION s20_return_outcome_fn();

COMMIT;
