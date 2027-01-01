-- C-B2: actual already-signed physical returns and separately evidenced value correction.
BEGIN;

CREATE TABLE signed_return_guard (
 signature_id TEXT NOT NULL CHECK(signature_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 generation BIGINT NOT NULL CHECK(generation>=0),
 last_ms BIGINT NOT NULL CHECK(last_ms>=946656000000 AND last_ms<=253402185599999),
 PRIMARY KEY(signature_id),
 FOREIGN KEY(signature_id) REFERENCES delivery_signature_posting(request_id)
);

CREATE TABLE signed_return_request (
 id TEXT NOT NULL CHECK(id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 org_id TEXT NOT NULL CHECK(org_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 project_id TEXT NOT NULL CHECK(project_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 warehouse_id TEXT NOT NULL CHECK(warehouse_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 signature_id TEXT NOT NULL CHECK(signature_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 original_posting_id TEXT NOT NULL CHECK(original_posting_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 customer_id TEXT NOT NULL CHECK(customer_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 sku_id TEXT NOT NULL CHECK(sku_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 sale_line_id TEXT NOT NULL CHECK(sale_line_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 maker_id TEXT NOT NULL CHECK(maker_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 trace TEXT NOT NULL CHECK(trace ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 request_version BIGINT NOT NULL DEFAULT 1 CHECK(request_version=1),
 kind TEXT NOT NULL CHECK(kind IN ('PHYSICAL_RETURN','VALUE_CORRECTION')),
 expected_version BIGINT NOT NULL CHECK(expected_version>=0),
 actual_date TEXT NOT NULL CHECK(length(actual_date)=10 AND actual_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND actual_date=to_char(actual_date::date,'YYYY-MM-DD')),
 proof_reference TEXT NOT NULL,
 line_count BIGINT NOT NULL CHECK(line_count BETWEEN 0 AND 200),
 created_ms BIGINT NOT NULL CHECK(created_ms>=946656000000 AND created_ms<=253402185599999),
 PRIMARY KEY(id),
 UNIQUE(trace),
 UNIQUE(id,signature_id),
 FOREIGN KEY(signature_id) REFERENCES delivery_signature_posting(request_id),
 FOREIGN KEY(org_id,project_id,warehouse_id,signature_id) REFERENCES delivery_signature_request(org_id,project_id,warehouse_id,id),
 CHECK((kind='PHYSICAL_RETURN' AND line_count>0) OR (kind='VALUE_CORRECTION' AND line_count=0))
);

CREATE TABLE signed_return_request_line (
 request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 signature_id TEXT NOT NULL CHECK(signature_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 transit_line_id TEXT NOT NULL CHECK(transit_line_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 lot_id TEXT NOT NULL CHECK(lot_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 qty_e3 BIGINT NOT NULL CHECK(qty_e3>0),
 PRIMARY KEY(request_id,transit_line_id),
 FOREIGN KEY(request_id,signature_id) REFERENCES signed_return_request(id,signature_id),
 FOREIGN KEY(signature_id,transit_line_id) REFERENCES delivery_signature_post_line(request_id,transit_line_id)
);

CREATE TABLE signed_return_event (
 request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 actor_id TEXT NOT NULL CHECK(actor_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 trace TEXT NOT NULL CHECK(trace ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 operation TEXT NOT NULL CHECK(operation IN ('REQUESTED','APPROVED','REJECTED','CANCELLED','VOIDED','POSTED')),
 version BIGINT NOT NULL CHECK(version BETWEEN 1 AND 3),
 occurred_ms BIGINT NOT NULL CHECK(occurred_ms>=946656000000 AND occurred_ms<=253402185599999),
 business_day TEXT NOT NULL CHECK(length(business_day)=10 AND business_day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND business_day=to_char(business_day::date,'YYYY-MM-DD')),
 reason TEXT CHECK(reason IN ('PROOF_NOT_CONFIRMED','QUANTITY_DISAGREEMENT','QUALITY_EXCEPTION','STALE_SOURCE','OTHER_REVIEW')),
 PRIMARY KEY(request_id,version),
 UNIQUE(trace),
 UNIQUE(request_id,version,actor_id,operation,trace),
 FOREIGN KEY(request_id) REFERENCES signed_return_request(id)
);

CREATE TABLE signed_return_command (
 request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 org_id TEXT NOT NULL CHECK(org_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 project_id TEXT NOT NULL CHECK(project_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 warehouse_id TEXT NOT NULL CHECK(warehouse_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 actor_id TEXT NOT NULL CHECK(actor_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 trace TEXT NOT NULL CHECK(trace ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 operation TEXT NOT NULL CHECK(operation IN ('REQUESTED','APPROVED','REJECTED','CANCELLED','VOIDED','POSTED')),
 version BIGINT NOT NULL CHECK(version BETWEEN 1 AND 3),
 idem_key TEXT NOT NULL CHECK(idem_key ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$'),
 request_hash TEXT NOT NULL CHECK(request_hash ~ '^[a-f0-9]{64}$'),
 PRIMARY KEY(request_id,version),
 UNIQUE(trace),
 UNIQUE(org_id,project_id,warehouse_id,actor_id,operation,idem_key),
 FOREIGN KEY(request_id,version,actor_id,operation,trace) REFERENCES signed_return_event(request_id,version,actor_id,operation,trace)
);

CREATE TABLE signed_return_posting (
 request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 org_id TEXT NOT NULL CHECK(org_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 project_id TEXT NOT NULL CHECK(project_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 warehouse_id TEXT NOT NULL CHECK(warehouse_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 signature_id TEXT NOT NULL CHECK(signature_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 posting_id TEXT NOT NULL CHECK(posting_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 source_line_id TEXT NOT NULL CHECK(source_line_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 actor_id TEXT NOT NULL CHECK(actor_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 trace TEXT NOT NULL CHECK(trace ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 kind TEXT NOT NULL CHECK(kind IN ('PHYSICAL_RETURN','VALUE_CORRECTION')),
 proof_reference TEXT NOT NULL,
 prior_correction_id TEXT REFERENCES signed_return_posting(request_id),
 version BIGINT NOT NULL CHECK(version>0),
 qty_e3 BIGINT NOT NULL CHECK(qty_e3>=0),
 gross_cents BIGINT NOT NULL CHECK(gross_cents>=0),
 net_cents BIGINT NOT NULL CHECK(net_cents>=0),
 tax_cents BIGINT NOT NULL CHECK(tax_cents>=0),
 cost_cents BIGINT NOT NULL CHECK(cost_cents>=0),
 business_day TEXT NOT NULL CHECK(length(business_day)=10 AND business_day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND business_day=to_char(business_day::date,'YYYY-MM-DD')),
 occurred_ms BIGINT NOT NULL CHECK(occurred_ms>=946656000000 AND occurred_ms<=253402185599999),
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
 returned_layer_id TEXT NOT NULL CHECK(returned_layer_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 signature_id TEXT NOT NULL CHECK(signature_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 transit_line_id TEXT NOT NULL CHECK(transit_line_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 lot_id TEXT NOT NULL CHECK(lot_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 before_qty BIGINT NOT NULL CHECK(before_qty>=0),
 qty_e3 BIGINT NOT NULL CHECK(qty_e3>0),
 after_qty BIGINT NOT NULL CHECK(after_qty>0),
 before_cost BIGINT NOT NULL CHECK(before_cost>=0),
 after_cost BIGINT NOT NULL CHECK(after_cost>=0),
 cost_cents BIGINT NOT NULL CHECK(cost_cents>=0),
 bucket TEXT NOT NULL CHECK(bucket='QUARANTINE'),
 PRIMARY KEY(returned_layer_id),
 UNIQUE(request_id,transit_line_id),
 UNIQUE(signature_id,transit_line_id,before_qty),
 FOREIGN KEY(request_id) REFERENCES signed_return_posting(request_id),
 FOREIGN KEY(request_id,transit_line_id) REFERENCES signed_return_request_line(request_id,transit_line_id),
 CHECK(qty_e3=after_qty-before_qty AND cost_cents=after_cost-before_cost)
);

CREATE TABLE receivable_adjustment (
 request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 receivable_id TEXT NOT NULL CHECK(receivable_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 org_id TEXT NOT NULL CHECK(org_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 project_id TEXT NOT NULL CHECK(project_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 customer_id TEXT NOT NULL CHECK(customer_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 credit_cents BIGINT NOT NULL CHECK(credit_cents>0),
 PRIMARY KEY(request_id),
 FOREIGN KEY(request_id) REFERENCES signed_return_posting(request_id),
 FOREIGN KEY(receivable_id) REFERENCES receivable_open_item(id)
);

ALTER TABLE signed_return_request ADD FOREIGN KEY(id,request_version) REFERENCES signed_return_event(request_id,version) DEFERRABLE INITIALLY DEFERRED; ALTER TABLE signed_return_event ADD FOREIGN KEY(request_id,version) REFERENCES signed_return_command(request_id,version) DEFERRABLE INITIALLY DEFERRED;

CREATE INDEX s21_request_scope ON signed_return_request(org_id,project_id,warehouse_id,id); CREATE INDEX s21_request_source ON signed_return_request(signature_id,id); CREATE INDEX s21_adjust_ar ON receivable_adjustment(receivable_id,request_id);

CREATE TRIGGER c21_signed_return_request_immutable BEFORE UPDATE OR DELETE ON signed_return_request FOR EACH ROW EXECUTE FUNCTION s19_immutable();
CREATE TRIGGER c21_signed_return_request_truncate BEFORE TRUNCATE ON signed_return_request FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();

CREATE TRIGGER c21_signed_return_request_line_immutable BEFORE UPDATE OR DELETE ON signed_return_request_line FOR EACH ROW EXECUTE FUNCTION s19_immutable();
CREATE TRIGGER c21_signed_return_request_line_truncate BEFORE TRUNCATE ON signed_return_request_line FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();

CREATE TRIGGER c21_signed_return_event_immutable BEFORE UPDATE OR DELETE ON signed_return_event FOR EACH ROW EXECUTE FUNCTION s19_immutable();
CREATE TRIGGER c21_signed_return_event_truncate BEFORE TRUNCATE ON signed_return_event FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();

CREATE TRIGGER c21_signed_return_command_immutable BEFORE UPDATE OR DELETE ON signed_return_command FOR EACH ROW EXECUTE FUNCTION s19_immutable();
CREATE TRIGGER c21_signed_return_command_truncate BEFORE TRUNCATE ON signed_return_command FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();

CREATE TRIGGER c21_signed_return_posting_immutable BEFORE UPDATE OR DELETE ON signed_return_posting FOR EACH ROW EXECUTE FUNCTION s19_immutable();
CREATE TRIGGER c21_signed_return_posting_truncate BEFORE TRUNCATE ON signed_return_posting FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();

CREATE TRIGGER c21_signed_return_post_line_immutable BEFORE UPDATE OR DELETE ON signed_return_post_line FOR EACH ROW EXECUTE FUNCTION s19_immutable();
CREATE TRIGGER c21_signed_return_post_line_truncate BEFORE TRUNCATE ON signed_return_post_line FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();

CREATE TRIGGER c21_receivable_adjustment_immutable BEFORE UPDATE OR DELETE ON receivable_adjustment FOR EACH ROW EXECUTE FUNCTION s19_immutable();
CREATE TRIGGER c21_receivable_adjustment_truncate BEFORE TRUNCATE ON receivable_adjustment FOR EACH STATEMENT EXECUTE FUNCTION s19_immutable();

DROP TRIGGER guard_permission_catalog ON permission;
DROP TRIGGER guard_role_permission_catalog ON role_permission;

INSERT INTO permission(code) VALUES ('delivery.signedReturn.read'),('delivery.signedReturn.request'),('delivery.signedReturn.review'),('delivery.signedReturn.post');
INSERT INTO role_permission(role_code,permission_code) VALUES ('OWNER','delivery.signedReturn.read'),('FINANCE','delivery.signedReturn.read'),('WAREHOUSE','delivery.signedReturn.read'),('SALESPERSON','delivery.signedReturn.read'),('WAREHOUSE','delivery.signedReturn.request'),('FINANCE','delivery.signedReturn.request'),('OWNER','delivery.signedReturn.review'),('FINANCE','delivery.signedReturn.post');

CREATE TRIGGER guard_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();
CREATE TRIGGER guard_role_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON role_permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();

UPDATE app_user SET auth_version=auth_version+1 WHERE EXISTS(SELECT 1 FROM user_role ur WHERE ur.org_id=app_user.org_id AND ur.user_id=app_user.id AND ur.role_code IN ('OWNER','FINANCE','WAREHOUSE','SALESPERSON'));

CREATE FUNCTION s21_req_origin_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF NOT EXISTS(SELECT 1 FROM delivery_signature_request s JOIN delivery_signature_posting p ON p.request_id=s.id JOIN posting_event e ON e.id=p.posting_id JOIN signed_return_guard g ON g.signature_id=p.request_id WHERE e.event_kind='DELIVERY_SIGNATURE_POSTED' AND s.id=NEW.signature_id AND e.id=NEW.original_posting_id AND s.org_id=NEW.org_id AND s.project_id=NEW.project_id AND s.warehouse_id=NEW.warehouse_id AND s.customer_id=NEW.customer_id AND s.sku_id=NEW.sku_id AND s.sale_line_id=NEW.sale_line_id AND NEW.actual_date>=s.actual_receipt_date AND NEW.actual_date<=to_char(to_timestamp((NEW.created_ms)::double precision/1000) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND NEW.expected_version=g.generation AND NEW.created_ms>=g.last_ms) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B2 invariant: s21_req_origin'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s21_req_origin BEFORE INSERT ON signed_return_request FOR EACH ROW EXECUTE FUNCTION s21_req_origin_fn();

CREATE FUNCTION s21_req_line_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF EXISTS(SELECT 1 FROM signed_return_event WHERE request_id=NEW.request_id) OR NOT EXISTS(SELECT 1 FROM signed_return_request r JOIN delivery_signature_post_line l ON l.request_id=r.signature_id WHERE r.id=NEW.request_id AND r.kind='PHYSICAL_RETURN' AND l.transit_line_id=NEW.transit_line_id AND l.lot_id=NEW.lot_id AND NEW.qty_e3<=l.qty_e3) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B2 invariant: s21_req_line'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s21_req_line BEFORE INSERT ON signed_return_request_line FOR EACH ROW EXECUTE FUNCTION s21_req_line_fn();

CREATE FUNCTION s21_ev_flow_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF NOT EXISTS(SELECT 1 FROM signed_return_request r JOIN signed_return_guard g ON g.signature_id=r.signature_id LEFT JOIN signed_return_event last ON last.request_id=r.id AND last.version=NEW.version-1 WHERE r.id=NEW.request_id AND to_char(to_timestamp((NEW.occurred_ms)::double precision/1000) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')=NEW.business_day AND NEW.occurred_ms>=g.last_ms AND NEW.occurred_ms>=COALESCE(last.occurred_ms,r.created_ms) AND ((NEW.version=1 AND NEW.operation='REQUESTED' AND NEW.actor_id=r.maker_id AND NEW.trace=r.trace AND NEW.reason IS NULL AND r.line_count=(SELECT COUNT(*) FROM signed_return_request_line l WHERE l.request_id=r.id)) OR (NEW.version=2 AND last.operation='REQUESTED' AND ((NEW.operation='CANCELLED' AND NEW.actor_id=r.maker_id AND NEW.reason IS NOT NULL) OR (NEW.operation IN ('APPROVED','REJECTED') AND NEW.actor_id<>r.maker_id AND ((NEW.operation='APPROVED' AND NEW.reason IS NULL AND r.expected_version=g.generation) OR (NEW.operation='REJECTED' AND NEW.reason IS NOT NULL))))) OR (NEW.version=3 AND last.operation='APPROVED' AND ((NEW.operation='VOIDED' AND NEW.reason IS NOT NULL AND NEW.actor_id<>r.maker_id) OR (NEW.operation='POSTED' AND NEW.reason IS NULL AND NEW.actor_id<>r.maker_id AND NEW.actor_id<>last.actor_id AND r.expected_version=g.generation))))) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B2 invariant: s21_ev_flow'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s21_ev_flow BEFORE INSERT ON signed_return_event FOR EACH ROW EXECUTE FUNCTION s21_ev_flow_fn();

CREATE FUNCTION s21_line_source_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF NOT EXISTS(SELECT 1 FROM signed_return_posting h JOIN signed_return_request_line r ON r.request_id=h.request_id JOIN delivery_signature_post_line s ON s.request_id=h.signature_id AND s.transit_line_id=r.transit_line_id WHERE h.request_id=NEW.request_id AND h.kind='PHYSICAL_RETURN' AND h.signature_id=NEW.signature_id AND r.transit_line_id=NEW.transit_line_id AND r.qty_e3=NEW.qty_e3 AND NEW.lot_id=s.lot_id AND NEW.lot_id=r.lot_id AND NEW.after_qty<=s.qty_e3 AND NEW.after_cost<=s.cost_cents AND NEW.before_qty=COALESCE((SELECT MAX(x.after_qty) FROM signed_return_post_line x WHERE x.signature_id=h.signature_id AND x.transit_line_id=s.transit_line_id),0) AND NEW.before_cost=COALESCE((SELECT MAX(x.after_cost) FROM signed_return_post_line x WHERE x.signature_id=h.signature_id AND x.transit_line_id=s.transit_line_id),0)) OR EXISTS(SELECT 1 FROM signed_return_posting h JOIN posting_event e ON e.id=h.posting_id WHERE h.request_id=NEW.request_id) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B2 invariant: s21_line_source'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s21_line_source BEFORE INSERT ON signed_return_post_line FOR EACH ROW EXECUTE FUNCTION s21_line_source_fn();

CREATE FUNCTION s21_adjustment_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF NOT EXISTS(SELECT 1 FROM signed_return_posting h JOIN receivable_open_item a ON a.signature_id=h.signature_id WHERE h.request_id=NEW.request_id AND h.gross_cents=NEW.credit_cents AND a.id=NEW.receivable_id AND a.org_id=NEW.org_id AND a.project_id=NEW.project_id AND a.customer_id=NEW.customer_id AND a.original_gross_cents-COALESCE((SELECT SUM(x.credit_cents) FROM receivable_adjustment x WHERE x.receivable_id=a.id),0)>=NEW.credit_cents AND NOT EXISTS(SELECT 1 FROM posting_event e WHERE e.id=h.posting_id)) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B2 invariant: s21_adjustment'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s21_adjustment BEFORE INSERT ON receivable_adjustment FOR EACH ROW EXECUTE FUNCTION s21_adjustment_fn();

CREATE OR REPLACE FUNCTION seal_posting_event() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  PERFORM h.id FROM doc_header h JOIN doc_line l ON l.header_id=h.id WHERE l.id=NEW.source_line_id FOR UPDATE OF h,l;
  IF NOT EXISTS (SELECT 1 FROM doc_line l JOIN doc_header h ON h.id=l.header_id AND h.org_id=l.org_id AND h.project_id=l.project_id WHERE l.id=NEW.source_line_id AND l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND h.status='APPROVED' AND h.maker_id<>NEW.actor_id AND h.approver_id<>NEW.actor_id) OR (NOT EXISTS (SELECT 1 FROM journal_event j WHERE j.posting_id=NEW.id AND j.org_id=NEW.org_id AND j.project_id=NEW.project_id) AND NOT (NEW.event_kind='STOCK_DISPATCH_POSTED' AND EXISTS(SELECT 1 FROM stock_dispatch d WHERE d.id=NEW.occurrence AND d.posting_id=NEW.id AND d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.qty_e3>0 AND d.cost_cents=0)) AND NOT (NEW.event_kind='DELIVERY_SIGNATURE_POSTED' AND EXISTS(SELECT 1 FROM delivery_signature_posting h WHERE h.request_id=NEW.occurrence AND h.posting_id=NEW.id AND h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.qty_e3>0 AND h.gross_cents=0 AND h.cost_cents=0)) AND NOT (NEW.event_kind='DELIVERY_REJECT_RETURN_POSTED' AND EXISTS(SELECT 1 FROM rejected_return_posting h WHERE h.request_id=NEW.occurrence AND h.posting_id=NEW.id AND h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.qty_e3>0 AND h.cost_cents=0)) AND NOT (NEW.event_kind='SIGNED_RETURN_POSTED' AND EXISTS(SELECT 1 FROM signed_return_posting h WHERE h.posting_id=NEW.id AND h.request_id=NEW.occurrence AND h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.qty_e3>0 AND h.gross_cents=0 AND h.cost_cents=0))) OR NOT EXISTS (SELECT 1 FROM idempotency i WHERE i.posting_id=NEW.id AND i.org_id=NEW.org_id AND i.project_id=NEW.project_id AND i.actor_id=NEW.actor_id AND i.operation=NEW.event_kind AND i.request_hash=NEW.request_hash) OR NOT EXISTS (SELECT 1 FROM outbox o WHERE o.posting_id=NEW.id AND o.org_id=NEW.org_id AND o.project_id=NEW.project_id) THEN RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='posting requires approval, separate actor and complete children'; END IF;
  RETURN NEW;
END; $$;

CREATE FUNCTION s21_typed_seal_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF (NEW.event_kind IN ('SIGNED_RETURN_POSTED','SIGNED_VALUE_CORRECTION_POSTED') OR EXISTS(SELECT 1 FROM signed_return_posting WHERE posting_id=NEW.id) OR EXISTS(SELECT 1 FROM doc_line l JOIN doc_header d ON d.id=l.header_id WHERE l.id=NEW.source_line_id AND d.doc_type='SIGNED_RETURN')) AND NOT EXISTS(SELECT 1 FROM signed_return_posting h JOIN signed_return_request r ON r.id=h.request_id JOIN signed_return_guard g ON g.signature_id=h.signature_id JOIN signed_return_event e ON e.request_id=r.id AND e.version=3 AND e.operation='POSTED' JOIN signed_return_command c ON c.request_id=r.id AND c.version=3 JOIN doc_line dl ON dl.id=h.source_line_id JOIN doc_header dh ON dh.id=dl.header_id JOIN signed_return_event a ON a.request_id=r.id AND a.version=2 AND a.operation='APPROVED' JOIN delivery_signature_posting orig ON orig.request_id=h.signature_id WHERE NEW.id=h.posting_id AND NEW.source_line_id=h.source_line_id AND NEW.occurrence=h.request_id AND NEW.org_id=h.org_id AND r.org_id=h.org_id AND NEW.project_id=h.project_id AND r.project_id=h.project_id AND r.warehouse_id=h.warehouse_id AND NEW.actor_id=h.actor_id AND NEW.business_day=e.business_day AND NEW.posted_at=to_char(to_timestamp((e.occurred_ms)::double precision/1000) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AND NEW.request_hash=c.request_hash AND h.actor_id=e.actor_id AND h.trace=e.trace AND h.occurred_ms=e.occurred_ms AND c.trace=e.trace AND r.expected_version=g.generation AND h.version=g.generation+1 AND h.kind=r.kind AND h.proof_reference=r.proof_reference AND NEW.event_kind=CASE WHEN r.kind='PHYSICAL_RETURN' THEN 'SIGNED_RETURN_POSTED' ELSE 'SIGNED_VALUE_CORRECTION_POSTED' END AND dh.id=r.id AND dh.doc_type='SIGNED_RETURN' AND dh.maker_id=r.maker_id AND dh.approver_id=a.actor_id AND (SELECT COUNT(*) FROM signed_return_post_line l WHERE l.request_id=r.id)=r.line_count AND (SELECT COALESCE(SUM(l.qty_e3),0) FROM signed_return_post_line l WHERE l.request_id=r.id)=h.qty_e3 AND (SELECT COALESCE(SUM(l.cost_cents),0) FROM signed_return_post_line l WHERE l.request_id=r.id)=h.cost_cents AND (SELECT COUNT(*) FROM receivable_adjustment x WHERE x.request_id=r.id)=CASE WHEN h.gross_cents>0 THEN 1 ELSE 0 END AND h.gross_cents<=orig.gross_cents-COALESCE((SELECT SUM(x.gross_cents) FROM signed_return_posting x WHERE x.signature_id=h.signature_id AND x.version<h.version),0) AND NOT EXISTS(SELECT 1 FROM journal_line jl WHERE jl.posting_id=h.posting_id AND NOT ((jl.account_code='SALES_REVENUE' AND jl.debit_cents=h.net_cents AND jl.credit_cents=0) OR (jl.account_code='SALES_TAX_CLEARING' AND jl.debit_cents=h.tax_cents AND jl.credit_cents=0) OR (jl.account_code='ACCOUNTS_RECEIVABLE' AND jl.credit_cents=h.gross_cents AND jl.debit_cents=0) OR (jl.account_code='INVENTORY_ASSET' AND jl.debit_cents=h.cost_cents AND jl.credit_cents=0) OR (jl.account_code='COST_OF_GOODS_SOLD' AND jl.credit_cents=h.cost_cents AND jl.debit_cents=0))) AND (SELECT COUNT(DISTINCT jl.account_code) FROM journal_line jl WHERE jl.posting_id=h.posting_id)=((CASE WHEN h.net_cents>0 THEN 1 ELSE 0 END)+(CASE WHEN h.tax_cents>0 THEN 1 ELSE 0 END)+(CASE WHEN h.gross_cents>0 THEN 1 ELSE 0 END)+(CASE WHEN h.cost_cents>0 THEN 2 ELSE 0 END)) AND ((h.gross_cents=0 AND h.cost_cents=0 AND NOT EXISTS(SELECT 1 FROM journal_event j WHERE j.posting_id=h.posting_id)) OR EXISTS(SELECT 1 FROM journal_event j WHERE j.posting_id=h.posting_id AND j.total_cents=h.gross_cents+h.cost_cents))) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B2 invariant: s21_typed_seal'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s21_typed_seal BEFORE INSERT ON posting_event FOR EACH ROW EXECUTE FUNCTION s21_typed_seal_fn();

CREATE FUNCTION s21_late_journal_event_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF EXISTS(SELECT 1 FROM posting_event p WHERE p.id=NEW.posting_id AND p.event_kind IN ('SIGNED_RETURN_POSTED','SIGNED_VALUE_CORRECTION_POSTED')) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B2 invariant: s21_late_journal_event'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s21_late_journal_event BEFORE INSERT ON journal_event FOR EACH ROW EXECUTE FUNCTION s21_late_journal_event_fn();

CREATE FUNCTION s21_late_journal_line_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF EXISTS(SELECT 1 FROM posting_event p WHERE p.id=NEW.posting_id AND p.event_kind IN ('SIGNED_RETURN_POSTED','SIGNED_VALUE_CORRECTION_POSTED')) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B2 invariant: s21_late_journal_line'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s21_late_journal_line BEFORE INSERT ON journal_line FOR EACH ROW EXECUTE FUNCTION s21_late_journal_line_fn();

INSERT INTO signed_return_guard(signature_id,generation,last_ms) SELECT h.request_id,0,h.occurred_ms FROM delivery_signature_posting h JOIN posting_event e ON e.id=h.posting_id;

CREATE FUNCTION s21_guard_delete_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF TRUE THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B2 invariant: s21_guard_delete'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s21_guard_delete BEFORE DELETE ON signed_return_guard FOR EACH ROW EXECUTE FUNCTION s21_guard_delete_fn();

CREATE FUNCTION s21_guard_start_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF EXISTS(SELECT 1 FROM signed_return_guard x WHERE x.signature_id=NEW.signature_id) OR NOT EXISTS(SELECT 1 FROM delivery_signature_posting h JOIN posting_event e ON e.id=h.posting_id WHERE h.request_id=NEW.signature_id AND NEW.generation=0 AND NEW.last_ms=h.occurred_ms) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B2 invariant: s21_guard_start'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s21_guard_start BEFORE INSERT ON signed_return_guard FOR EACH ROW EXECUTE FUNCTION s21_guard_start_fn();

CREATE FUNCTION s21_guard_update_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF NEW.signature_id<>OLD.signature_id OR NEW.generation<>OLD.generation+1 OR NEW.last_ms<OLD.last_ms OR NOT EXISTS(SELECT 1 FROM signed_return_posting h JOIN posting_event e ON e.id=h.posting_id WHERE h.signature_id=NEW.signature_id AND h.version=NEW.generation AND h.occurred_ms=NEW.last_ms) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B2 invariant: s21_guard_update'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s21_guard_update BEFORE UPDATE ON signed_return_guard FOR EACH ROW EXECUTE FUNCTION s21_guard_update_fn();

CREATE FUNCTION s21_sig_guard_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
INSERT INTO signed_return_guard(signature_id,generation,last_ms) SELECT h.request_id,0,h.occurred_ms FROM delivery_signature_posting h WHERE h.posting_id=NEW.id;
RETURN NEW; END; $$;
CREATE TRIGGER s21_sig_guard AFTER INSERT ON posting_event FOR EACH ROW EXECUTE FUNCTION s21_sig_guard_fn();

CREATE FUNCTION s21_red_guard_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
UPDATE signed_return_guard SET generation=generation+1,last_ms=(SELECT h.occurred_ms FROM signed_return_posting h WHERE h.posting_id=NEW.id) WHERE signature_id=(SELECT h.signature_id FROM signed_return_posting h WHERE h.posting_id=NEW.id);
RETURN NEW; END; $$;
CREATE TRIGGER s21_red_guard AFTER INSERT ON posting_event FOR EACH ROW EXECUTE FUNCTION s21_red_guard_fn();

CREATE FUNCTION s21_event_participants_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF NOT EXISTS(SELECT 1 FROM signed_return_request r LEFT JOIN signed_return_event prior ON prior.request_id=r.id AND prior.version=2 AND prior.operation='APPROVED' WHERE r.id=NEW.request_id AND ((NEW.operation IN ('REQUESTED','CANCELLED') AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='delivery.signedReturn.request' WHERE u.org_id=r.org_id AND u.id=r.maker_id AND u.enabled=1 AND ur.role_code=CASE WHEN r.kind='VALUE_CORRECTION' THEN 'FINANCE' ELSE 'WAREHOUSE' END AND (ur.role_code='OWNER' OR (EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code)))) AND NEW.actor_id=r.maker_id) OR (NEW.operation IN ('APPROVED','REJECTED','VOIDED') AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='delivery.signedReturn.review' WHERE u.org_id=r.org_id AND u.id=NEW.actor_id AND u.enabled=1 AND ur.role_code='OWNER' AND (ur.role_code='OWNER' OR (EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code)))) AND (NEW.operation<>'APPROVED' OR EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='delivery.signedReturn.request' WHERE u.org_id=r.org_id AND u.id=r.maker_id AND u.enabled=1 AND ur.role_code=CASE WHEN r.kind='VALUE_CORRECTION' THEN 'FINANCE' ELSE 'WAREHOUSE' END AND (ur.role_code='OWNER' OR (EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code)))))) OR (NEW.operation='POSTED' AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='delivery.signedReturn.post' WHERE u.org_id=r.org_id AND u.id=NEW.actor_id AND u.enabled=1 AND ur.role_code='FINANCE' AND (ur.role_code='OWNER' OR (EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code)))) AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='delivery.signedReturn.request' WHERE u.org_id=r.org_id AND u.id=r.maker_id AND u.enabled=1 AND ur.role_code=CASE WHEN r.kind='VALUE_CORRECTION' THEN 'FINANCE' ELSE 'WAREHOUSE' END AND (ur.role_code='OWNER' OR (EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code)))) AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='delivery.signedReturn.review' WHERE u.org_id=r.org_id AND u.id=prior.actor_id AND u.enabled=1 AND ur.role_code='OWNER' AND (ur.role_code='OWNER' OR (EXISTS(SELECT 1 FROM project_member pm WHERE pm.org_id=r.org_id AND pm.project_id=r.project_id AND pm.user_id=u.id AND pm.role_code=ur.role_code) AND EXISTS(SELECT 1 FROM warehouse_member wm WHERE wm.org_id=r.org_id AND wm.warehouse_id=r.warehouse_id AND wm.user_id=u.id AND wm.role_code=ur.role_code))))))) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B2 invariant: s21_event_participants'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s21_event_participants BEFORE INSERT ON signed_return_event FOR EACH ROW EXECUTE FUNCTION s21_event_participants_fn();

CREATE FUNCTION s21_command_scope_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF NOT EXISTS(SELECT 1 FROM signed_return_request r WHERE r.id=NEW.request_id AND r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.warehouse_id=NEW.warehouse_id) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B2 invariant: s21_command_scope'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s21_command_scope BEFORE INSERT ON signed_return_command FOR EACH ROW EXECUTE FUNCTION s21_command_scope_fn();

CREATE FUNCTION s21_line_exact_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF NOT EXISTS(SELECT 1 FROM delivery_signature_post_line l WHERE l.request_id=NEW.signature_id AND l.transit_line_id=NEW.transit_line_id AND (NEW.after_cost)=div(2*(l.cost_cents)::numeric*(NEW.after_qty)+(l.qty_e3),2*(l.qty_e3)::numeric)) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B2 invariant: s21_line_exact'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s21_line_exact BEFORE INSERT ON signed_return_post_line FOR EACH ROW EXECUTE FUNCTION s21_line_exact_fn();

CREATE VIEW s21_balance AS SELECT o.request_id AS signature_id,o.qty_e3 AS qty,o.gross_cents AS gross,o.net_cents AS net,o.tax_cents AS tax,
  COALESCE((SELECT SUM(h.qty_e3) FROM signed_return_posting h JOIN posting_event e ON e.id=h.posting_id WHERE h.signature_id=o.request_id),0) AS returned_qty,
  COALESCE((SELECT SUM(h.gross_cents) FROM signed_return_posting h JOIN posting_event e ON e.id=h.posting_id WHERE h.signature_id=o.request_id),0) AS credited_gross,
  COALESCE((SELECT SUM(h.net_cents) FROM signed_return_posting h JOIN posting_event e ON e.id=h.posting_id WHERE h.signature_id=o.request_id),0) AS credited_net,
  (SELECT h.request_id FROM signed_return_posting h JOIN posting_event e ON e.id=h.posting_id WHERE h.signature_id=o.request_id AND h.kind='VALUE_CORRECTION') AS correction FROM delivery_signature_posting o;

CREATE FUNCTION s21_value_exact_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF NOT EXISTS(SELECT 1 FROM signed_return_request r JOIN s21_balance b ON b.signature_id=r.signature_id JOIN signed_return_guard g ON g.signature_id=r.signature_id WHERE r.id=NEW.request_id AND r.signature_id=NEW.signature_id AND r.kind=NEW.kind AND NEW.version=g.generation+1 AND r.expected_version=g.generation AND NEW.qty_e3<=b.qty-b.returned_qty AND NEW.gross_cents<=b.gross-b.credited_gross AND NEW.net_cents<=b.net-b.credited_net AND ((b.correction IS NOT NULL AND NEW.prior_correction_id=b.correction AND NEW.kind='PHYSICAL_RETURN' AND NEW.gross_cents=0 AND NEW.net_cents=0) OR (b.correction IS NULL AND NEW.prior_correction_id IS NULL AND ((NEW.kind='VALUE_CORRECTION' AND NEW.gross_cents=b.gross-b.credited_gross AND NEW.net_cents=b.net-b.credited_net) OR (NEW.kind='PHYSICAL_RETURN' AND ((b.credited_gross+NEW.gross_cents))=div(2*(b.gross)::numeric*((b.returned_qty+NEW.qty_e3))+(b.qty),2*(b.qty)::numeric) AND ((b.credited_net+NEW.net_cents))=div(2*(b.net)::numeric*((b.credited_gross+NEW.gross_cents))+((CASE WHEN b.gross>0 THEN b.gross ELSE 1 END)),2*((CASE WHEN b.gross>0 THEN b.gross ELSE 1 END))::numeric)))))) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='C-B2 invariant: s21_value_exact'; END IF;
RETURN NEW; END; $$;
CREATE TRIGGER s21_value_exact BEFORE INSERT ON signed_return_posting FOR EACH ROW EXECUTE FUNCTION s21_value_exact_fn();

COMMIT;
