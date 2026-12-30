-- OA-013-C procurement plan only. Immutable snapshots and independent approval, never a posting source.
BEGIN;
CREATE UNIQUE INDEX po_doc_header_identity_idx ON doc_header(org_id,project_id,id,doc_type,maker_id);
CREATE UNIQUE INDEX po_doc_line_identity_idx ON doc_line(org_id,project_id,header_id,id,line_no);
CREATE TABLE purchase_order (
 id TEXT PRIMARY KEY NOT NULL CHECK(id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 org_id TEXT NOT NULL, project_id TEXT NOT NULL, doc_type TEXT NOT NULL CHECK(doc_type='PURCHASE_ORDER'),
 maker_id TEXT NOT NULL, initial_header_version INTEGER NOT NULL CHECK(initial_header_version=1),
 UNIQUE(org_id,project_id,id),
 FOREIGN KEY(org_id,project_id) REFERENCES project_profile(org_id,project_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE TABLE purchase_order_revision (
 org_id TEXT NOT NULL, project_id TEXT NOT NULL, header_id TEXT NOT NULL, content_version INTEGER NOT NULL CHECK(content_version>=1 AND content_version<=2147483647),
 created_header_version INTEGER NOT NULL CHECK(created_header_version>=1 AND created_header_version<=2147483647),
 creation_operation TEXT NOT NULL CHECK((content_version=1 AND created_header_version=1 AND creation_operation='CREATED') OR (content_version>1 AND created_header_version>=content_version AND creation_operation='REVISED')),
 project_kind TEXT NOT NULL CHECK(project_kind IN ('BUSINESS','COMMON_POOL')), project_name TEXT NOT NULL CHECK(length(project_name) BETWEEN 1 AND 120 AND trim(project_name)=project_name AND strpos(project_name,chr(1))=0 AND strpos(project_name,chr(2))=0 AND strpos(project_name,chr(3))=0 AND strpos(project_name,chr(4))=0 AND strpos(project_name,chr(5))=0 AND strpos(project_name,chr(6))=0 AND strpos(project_name,chr(7))=0 AND strpos(project_name,chr(8))=0 AND strpos(project_name,chr(9))=0 AND strpos(project_name,chr(10))=0 AND strpos(project_name,chr(11))=0 AND strpos(project_name,chr(12))=0 AND strpos(project_name,chr(13))=0 AND strpos(project_name,chr(14))=0 AND strpos(project_name,chr(15))=0 AND strpos(project_name,chr(16))=0 AND strpos(project_name,chr(17))=0 AND strpos(project_name,chr(18))=0 AND strpos(project_name,chr(19))=0 AND strpos(project_name,chr(20))=0 AND strpos(project_name,chr(21))=0 AND strpos(project_name,chr(22))=0 AND strpos(project_name,chr(23))=0 AND strpos(project_name,chr(24))=0 AND strpos(project_name,chr(25))=0 AND strpos(project_name,chr(26))=0 AND strpos(project_name,chr(27))=0 AND strpos(project_name,chr(28))=0 AND strpos(project_name,chr(29))=0 AND strpos(project_name,chr(30))=0 AND strpos(project_name,chr(31))=0 AND strpos(project_name,chr(127))=0), project_version BIGINT NOT NULL CHECK(project_version>=1),
 supplier_id TEXT NOT NULL, supplier_name TEXT NOT NULL CHECK(length(supplier_name) BETWEEN 1 AND 120 AND trim(supplier_name)=supplier_name AND strpos(supplier_name,chr(1))=0 AND strpos(supplier_name,chr(2))=0 AND strpos(supplier_name,chr(3))=0 AND strpos(supplier_name,chr(4))=0 AND strpos(supplier_name,chr(5))=0 AND strpos(supplier_name,chr(6))=0 AND strpos(supplier_name,chr(7))=0 AND strpos(supplier_name,chr(8))=0 AND strpos(supplier_name,chr(9))=0 AND strpos(supplier_name,chr(10))=0 AND strpos(supplier_name,chr(11))=0 AND strpos(supplier_name,chr(12))=0 AND strpos(supplier_name,chr(13))=0 AND strpos(supplier_name,chr(14))=0 AND strpos(supplier_name,chr(15))=0 AND strpos(supplier_name,chr(16))=0 AND strpos(supplier_name,chr(17))=0 AND strpos(supplier_name,chr(18))=0 AND strpos(supplier_name,chr(19))=0 AND strpos(supplier_name,chr(20))=0 AND strpos(supplier_name,chr(21))=0 AND strpos(supplier_name,chr(22))=0 AND strpos(supplier_name,chr(23))=0 AND strpos(supplier_name,chr(24))=0 AND strpos(supplier_name,chr(25))=0 AND strpos(supplier_name,chr(26))=0 AND strpos(supplier_name,chr(27))=0 AND strpos(supplier_name,chr(28))=0 AND strpos(supplier_name,chr(29))=0 AND strpos(supplier_name,chr(30))=0 AND strpos(supplier_name,chr(31))=0 AND strpos(supplier_name,chr(127))=0), supplier_version BIGINT NOT NULL CHECK(supplier_version>=1), supplier_link_version BIGINT NOT NULL CHECK(supplier_link_version>=1),
 warehouse_id TEXT NOT NULL, warehouse_name TEXT NOT NULL CHECK(length(warehouse_name) BETWEEN 1 AND 120 AND trim(warehouse_name)=warehouse_name AND strpos(warehouse_name,chr(1))=0 AND strpos(warehouse_name,chr(2))=0 AND strpos(warehouse_name,chr(3))=0 AND strpos(warehouse_name,chr(4))=0 AND strpos(warehouse_name,chr(5))=0 AND strpos(warehouse_name,chr(6))=0 AND strpos(warehouse_name,chr(7))=0 AND strpos(warehouse_name,chr(8))=0 AND strpos(warehouse_name,chr(9))=0 AND strpos(warehouse_name,chr(10))=0 AND strpos(warehouse_name,chr(11))=0 AND strpos(warehouse_name,chr(12))=0 AND strpos(warehouse_name,chr(13))=0 AND strpos(warehouse_name,chr(14))=0 AND strpos(warehouse_name,chr(15))=0 AND strpos(warehouse_name,chr(16))=0 AND strpos(warehouse_name,chr(17))=0 AND strpos(warehouse_name,chr(18))=0 AND strpos(warehouse_name,chr(19))=0 AND strpos(warehouse_name,chr(20))=0 AND strpos(warehouse_name,chr(21))=0 AND strpos(warehouse_name,chr(22))=0 AND strpos(warehouse_name,chr(23))=0 AND strpos(warehouse_name,chr(24))=0 AND strpos(warehouse_name,chr(25))=0 AND strpos(warehouse_name,chr(26))=0 AND strpos(warehouse_name,chr(27))=0 AND strpos(warehouse_name,chr(28))=0 AND strpos(warehouse_name,chr(29))=0 AND strpos(warehouse_name,chr(30))=0 AND strpos(warehouse_name,chr(31))=0 AND strpos(warehouse_name,chr(127))=0), warehouse_version BIGINT NOT NULL CHECK(warehouse_version>=1), warehouse_link_version BIGINT NOT NULL CHECK(warehouse_link_version>=1),
 planned_delivery_date TEXT NOT NULL CHECK(planned_delivery_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND planned_delivery_date>='0001-01-01' AND planned_delivery_date<='9999-12-31' AND to_char(planned_delivery_date::date,'YYYY-MM-DD')=planned_delivery_date),
 line_count INTEGER NOT NULL CHECK(line_count>=1 AND line_count<=200), gross_cents BIGINT NOT NULL CHECK(gross_cents>=1), net_cents BIGINT NOT NULL CHECK(net_cents>=0), tax_cents BIGINT NOT NULL CHECK(tax_cents>=0),
 CHECK(net_cents<=gross_cents AND tax_cents=gross_cents-net_cents),
 PRIMARY KEY(org_id,project_id,header_id,content_version), UNIQUE(org_id,project_id,header_id,content_version,supplier_id), UNIQUE(org_id,project_id,header_id,created_header_version),
 FOREIGN KEY(org_id,project_id,header_id) REFERENCES purchase_order(org_id,project_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(org_id,project_id,supplier_id) REFERENCES project_supplier(org_id,project_id,supplier_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(org_id,project_id,warehouse_id) REFERENCES project_warehouse(org_id,project_id,warehouse_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE TABLE purchase_order_revision_line (
 org_id TEXT NOT NULL, project_id TEXT NOT NULL, header_id TEXT NOT NULL, content_version INTEGER NOT NULL CHECK(content_version>=1 AND content_version<=2147483647), line_id TEXT NOT NULL, line_no INTEGER NOT NULL CHECK(line_no>=1 AND line_no<=2147483647), position INTEGER NOT NULL CHECK(position>=1 AND position<=200),
 supplier_id TEXT NOT NULL, sku_id TEXT NOT NULL, sku_name TEXT NOT NULL CHECK(length(sku_name) BETWEEN 1 AND 120 AND trim(sku_name)=sku_name AND strpos(sku_name,chr(1))=0 AND strpos(sku_name,chr(2))=0 AND strpos(sku_name,chr(3))=0 AND strpos(sku_name,chr(4))=0 AND strpos(sku_name,chr(5))=0 AND strpos(sku_name,chr(6))=0 AND strpos(sku_name,chr(7))=0 AND strpos(sku_name,chr(8))=0 AND strpos(sku_name,chr(9))=0 AND strpos(sku_name,chr(10))=0 AND strpos(sku_name,chr(11))=0 AND strpos(sku_name,chr(12))=0 AND strpos(sku_name,chr(13))=0 AND strpos(sku_name,chr(14))=0 AND strpos(sku_name,chr(15))=0 AND strpos(sku_name,chr(16))=0 AND strpos(sku_name,chr(17))=0 AND strpos(sku_name,chr(18))=0 AND strpos(sku_name,chr(19))=0 AND strpos(sku_name,chr(20))=0 AND strpos(sku_name,chr(21))=0 AND strpos(sku_name,chr(22))=0 AND strpos(sku_name,chr(23))=0 AND strpos(sku_name,chr(24))=0 AND strpos(sku_name,chr(25))=0 AND strpos(sku_name,chr(26))=0 AND strpos(sku_name,chr(27))=0 AND strpos(sku_name,chr(28))=0 AND strpos(sku_name,chr(29))=0 AND strpos(sku_name,chr(30))=0 AND strpos(sku_name,chr(31))=0 AND strpos(sku_name,chr(127))=0), sku_version BIGINT NOT NULL CHECK(sku_version>=1), sku_link_version BIGINT NOT NULL CHECK(sku_link_version>=1),
 unit_id TEXT NOT NULL, unit_name TEXT NOT NULL CHECK(length(unit_name) BETWEEN 1 AND 120 AND trim(unit_name)=unit_name AND strpos(unit_name,chr(1))=0 AND strpos(unit_name,chr(2))=0 AND strpos(unit_name,chr(3))=0 AND strpos(unit_name,chr(4))=0 AND strpos(unit_name,chr(5))=0 AND strpos(unit_name,chr(6))=0 AND strpos(unit_name,chr(7))=0 AND strpos(unit_name,chr(8))=0 AND strpos(unit_name,chr(9))=0 AND strpos(unit_name,chr(10))=0 AND strpos(unit_name,chr(11))=0 AND strpos(unit_name,chr(12))=0 AND strpos(unit_name,chr(13))=0 AND strpos(unit_name,chr(14))=0 AND strpos(unit_name,chr(15))=0 AND strpos(unit_name,chr(16))=0 AND strpos(unit_name,chr(17))=0 AND strpos(unit_name,chr(18))=0 AND strpos(unit_name,chr(19))=0 AND strpos(unit_name,chr(20))=0 AND strpos(unit_name,chr(21))=0 AND strpos(unit_name,chr(22))=0 AND strpos(unit_name,chr(23))=0 AND strpos(unit_name,chr(24))=0 AND strpos(unit_name,chr(25))=0 AND strpos(unit_name,chr(26))=0 AND strpos(unit_name,chr(27))=0 AND strpos(unit_name,chr(28))=0 AND strpos(unit_name,chr(29))=0 AND strpos(unit_name,chr(30))=0 AND strpos(unit_name,chr(31))=0 AND strpos(unit_name,chr(127))=0), unit_identity_version BIGINT NOT NULL CHECK(unit_identity_version>=1), unit_version BIGINT NOT NULL CHECK(unit_version>=1),
 base_unit_id TEXT NOT NULL, base_unit_name TEXT NOT NULL CHECK(length(base_unit_name) BETWEEN 1 AND 120 AND trim(base_unit_name)=base_unit_name AND strpos(base_unit_name,chr(1))=0 AND strpos(base_unit_name,chr(2))=0 AND strpos(base_unit_name,chr(3))=0 AND strpos(base_unit_name,chr(4))=0 AND strpos(base_unit_name,chr(5))=0 AND strpos(base_unit_name,chr(6))=0 AND strpos(base_unit_name,chr(7))=0 AND strpos(base_unit_name,chr(8))=0 AND strpos(base_unit_name,chr(9))=0 AND strpos(base_unit_name,chr(10))=0 AND strpos(base_unit_name,chr(11))=0 AND strpos(base_unit_name,chr(12))=0 AND strpos(base_unit_name,chr(13))=0 AND strpos(base_unit_name,chr(14))=0 AND strpos(base_unit_name,chr(15))=0 AND strpos(base_unit_name,chr(16))=0 AND strpos(base_unit_name,chr(17))=0 AND strpos(base_unit_name,chr(18))=0 AND strpos(base_unit_name,chr(19))=0 AND strpos(base_unit_name,chr(20))=0 AND strpos(base_unit_name,chr(21))=0 AND strpos(base_unit_name,chr(22))=0 AND strpos(base_unit_name,chr(23))=0 AND strpos(base_unit_name,chr(24))=0 AND strpos(base_unit_name,chr(25))=0 AND strpos(base_unit_name,chr(26))=0 AND strpos(base_unit_name,chr(27))=0 AND strpos(base_unit_name,chr(28))=0 AND strpos(base_unit_name,chr(29))=0 AND strpos(base_unit_name,chr(30))=0 AND strpos(base_unit_name,chr(31))=0 AND strpos(base_unit_name,chr(127))=0), base_unit_version BIGINT NOT NULL CHECK(base_unit_version>=1), numerator BIGINT NOT NULL CHECK(numerator>=1), denominator BIGINT NOT NULL CHECK(denominator>=1),
 expected_manufacturer_id TEXT, expected_manufacturer_name TEXT CHECK(expected_manufacturer_name IS NULL OR (length(expected_manufacturer_name) BETWEEN 1 AND 120 AND trim(expected_manufacturer_name)=expected_manufacturer_name AND strpos(expected_manufacturer_name,chr(1))=0 AND strpos(expected_manufacturer_name,chr(2))=0 AND strpos(expected_manufacturer_name,chr(3))=0 AND strpos(expected_manufacturer_name,chr(4))=0 AND strpos(expected_manufacturer_name,chr(5))=0 AND strpos(expected_manufacturer_name,chr(6))=0 AND strpos(expected_manufacturer_name,chr(7))=0 AND strpos(expected_manufacturer_name,chr(8))=0 AND strpos(expected_manufacturer_name,chr(9))=0 AND strpos(expected_manufacturer_name,chr(10))=0 AND strpos(expected_manufacturer_name,chr(11))=0 AND strpos(expected_manufacturer_name,chr(12))=0 AND strpos(expected_manufacturer_name,chr(13))=0 AND strpos(expected_manufacturer_name,chr(14))=0 AND strpos(expected_manufacturer_name,chr(15))=0 AND strpos(expected_manufacturer_name,chr(16))=0 AND strpos(expected_manufacturer_name,chr(17))=0 AND strpos(expected_manufacturer_name,chr(18))=0 AND strpos(expected_manufacturer_name,chr(19))=0 AND strpos(expected_manufacturer_name,chr(20))=0 AND strpos(expected_manufacturer_name,chr(21))=0 AND strpos(expected_manufacturer_name,chr(22))=0 AND strpos(expected_manufacturer_name,chr(23))=0 AND strpos(expected_manufacturer_name,chr(24))=0 AND strpos(expected_manufacturer_name,chr(25))=0 AND strpos(expected_manufacturer_name,chr(26))=0 AND strpos(expected_manufacturer_name,chr(27))=0 AND strpos(expected_manufacturer_name,chr(28))=0 AND strpos(expected_manufacturer_name,chr(29))=0 AND strpos(expected_manufacturer_name,chr(30))=0 AND strpos(expected_manufacturer_name,chr(31))=0 AND strpos(expected_manufacturer_name,chr(127))=0)),
 manufacturer_version BIGINT CHECK(manufacturer_version IS NULL OR (manufacturer_version>=1)), manufacturer_channel_version BIGINT CHECK(manufacturer_channel_version IS NULL OR (manufacturer_channel_version>=1)),
 qty_e3 BIGINT NOT NULL CHECK(qty_e3>=1), base_qty_e3 BIGINT NOT NULL CHECK(base_qty_e3>=1), purchase_price_e4 BIGINT NOT NULL CHECK(purchase_price_e4>=1),
 tax_rate_bps BIGINT NOT NULL CHECK(tax_rate_bps>=0 AND tax_rate_bps<=10000),
 gross_cents BIGINT NOT NULL CHECK(gross_cents>=1), net_cents BIGINT NOT NULL CHECK(net_cents>=0), tax_cents BIGINT NOT NULL CHECK(tax_cents>=0), CHECK(net_cents<=gross_cents AND tax_cents=gross_cents-net_cents),
 CHECK((expected_manufacturer_id IS NULL AND expected_manufacturer_name IS NULL AND manufacturer_version IS NULL AND manufacturer_channel_version IS NULL) OR
 (expected_manufacturer_id IS NOT NULL AND expected_manufacturer_name IS NOT NULL AND manufacturer_version IS NOT NULL AND manufacturer_channel_version IS NOT NULL)),
 -- The immutable conversion rate is reduced; division/remainders prove exactness without multiplying int64s.
 CHECK(qty_e3%denominator=0 AND base_qty_e3%numerator=0 AND base_qty_e3/numerator=qty_e3/denominator),
 -- Exact half-up cents without floating-point promotion or intermediate overflow. Guard each positive term
 -- against the actual claimed gross before multiplying; the two remainders are both below 100000.
 CHECK(CASE WHEN base_qty_e3/100000>gross_cents/purchase_price_e4 THEN FALSE
   WHEN purchase_price_e4/100000>0 THEN CASE
     WHEN base_qty_e3%100000>(gross_cents-(base_qty_e3/100000)*purchase_price_e4)/(purchase_price_e4/100000) THEN FALSE
     ELSE gross_cents-(base_qty_e3/100000)*purchase_price_e4-(base_qty_e3%100000)*(purchase_price_e4/100000)=((base_qty_e3%100000)*(purchase_price_e4%100000)+50000)/100000 END
   ELSE gross_cents-(base_qty_e3/100000)*purchase_price_e4=((base_qty_e3%100000)*(purchase_price_e4%100000)+50000)/100000 END),
 CHECK(net_cents=(gross_cents/(10000+tax_rate_bps))*10000+((gross_cents%(10000+tax_rate_bps))*10000+(10000+tax_rate_bps)/2)/(10000+tax_rate_bps)),
 PRIMARY KEY(org_id,project_id,header_id,content_version,line_id), UNIQUE(org_id,project_id,header_id,content_version,position),
 FOREIGN KEY(org_id,project_id,header_id,content_version,supplier_id) REFERENCES purchase_order_revision(org_id,project_id,header_id,content_version,supplier_id) DEFERRABLE INITIALLY DEFERRED,
 FOREIGN KEY(org_id,project_id,header_id,line_id,line_no) REFERENCES doc_line(org_id,project_id,header_id,id,line_no) DEFERRABLE INITIALLY DEFERRED,
 FOREIGN KEY(org_id,project_id,sku_id) REFERENCES project_sku(org_id,project_id,sku_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(org_id,sku_id,unit_id,unit_version) REFERENCES sku_unit_version(org_id,sku_id,unit_id,version) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(org_id,sku_id,base_unit_id,base_unit_version) REFERENCES sku_unit_version(org_id,sku_id,unit_id,version) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(org_id,supplier_id,expected_manufacturer_id) REFERENCES supplier_manufacturer(org_id,supplier_id,manufacturer_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE TABLE purchase_order_event (
 org_id TEXT NOT NULL, project_id TEXT NOT NULL, header_id TEXT NOT NULL, header_version INTEGER NOT NULL CHECK(header_version>=1 AND header_version<=2147483647), content_version INTEGER NOT NULL CHECK(content_version>=1 AND content_version<=2147483647),
 actor_id TEXT NOT NULL, operation TEXT NOT NULL, before_state TEXT NOT NULL, after_state TEXT NOT NULL,
 reason TEXT, request_id TEXT NOT NULL UNIQUE CHECK(request_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 occurred_ms BIGINT NOT NULL CHECK(occurred_ms>=0 AND occurred_ms<=8640000000000000),
 CHECK((operation='CREATED' AND before_state='NONE' AND after_state='DRAFT' AND header_version=1 AND content_version=1 AND reason IS NULL)
 OR (operation='REVISED' AND before_state='DRAFT' AND after_state='DRAFT' AND header_version>1 AND reason IS NULL)
 OR (operation='SUBMIT' AND before_state='DRAFT' AND after_state='SUBMITTED' AND reason IS NULL)
 OR (operation='APPROVE' AND before_state='SUBMITTED' AND after_state='APPROVED' AND reason IS NULL)
 OR (operation='REJECT' AND before_state='SUBMITTED' AND after_state='DRAFT' AND reason IS NOT NULL AND reason IN ('QUANTITY_OR_UNIT','PRICE_OR_TAX','SUPPLIER_OR_WAREHOUSE','PLAN_DATE','OTHER_REVIEW'))),
 PRIMARY KEY(org_id,project_id,header_id,header_version), CONSTRAINT po_event_content_uk UNIQUE(org_id,project_id,header_id,header_version,content_version,operation),
 CONSTRAINT po_event_actor_uk UNIQUE(org_id,project_id,header_id,header_version,actor_id,operation),
 FOREIGN KEY(org_id,project_id,header_id,content_version) REFERENCES purchase_order_revision(org_id,project_id,header_id,content_version) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE TABLE purchase_order_command (
 org_id TEXT NOT NULL, project_id TEXT NOT NULL, header_id TEXT NOT NULL, header_version INTEGER NOT NULL CHECK(header_version>=1 AND header_version<=2147483647), actor_id TEXT NOT NULL, operation TEXT NOT NULL,
 idem_key TEXT NOT NULL CHECK(idem_key ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$'), request_hash TEXT NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 PRIMARY KEY(org_id,project_id,actor_id,operation,idem_key),
 UNIQUE(org_id,project_id,header_id,header_version),
 FOREIGN KEY(org_id,project_id,header_id,header_version,actor_id,operation) REFERENCES purchase_order_event(org_id,project_id,header_id,header_version,actor_id,operation) ON DELETE RESTRICT ON UPDATE RESTRICT
);
ALTER TABLE purchase_order ADD CONSTRAINT po_header_fk FOREIGN KEY(org_id,project_id,id,doc_type,maker_id) REFERENCES doc_header(org_id,project_id,id,doc_type,maker_id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE purchase_order ADD CONSTRAINT po_initial_event_fk FOREIGN KEY(org_id,project_id,id,initial_header_version) REFERENCES purchase_order_event(org_id,project_id,header_id,header_version) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE purchase_order_revision ADD CONSTRAINT po_revision_creation_fk FOREIGN KEY(org_id,project_id,header_id,created_header_version,content_version,creation_operation) REFERENCES purchase_order_event(org_id,project_id,header_id,header_version,content_version,operation) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE purchase_order_event ADD CONSTRAINT po_event_command_fk FOREIGN KEY(org_id,project_id,header_id,header_version) REFERENCES purchase_order_command(org_id,project_id,header_id,header_version) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX po_company_project_idx ON purchase_order(org_id,project_id,id);
CREATE INDEX po_revision_line_anchor_idx ON purchase_order_revision_line(org_id,project_id,header_id,line_id,content_version);
CREATE INDEX po_event_actor_idx ON purchase_order_event(org_id,project_id,actor_id,occurred_ms);
CREATE FUNCTION po_identity_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM doc_header h WHERE h.id=NEW.id) OR NOT EXISTS(SELECT 1 FROM project_profile p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.kind IN ('BUSINESS','COMMON_POOL') AND p.status='ACTIVE') OR NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='PURCHASER'
       JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='purchase.create'
       JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id WHERE u.org_id=NEW.org_id AND u.id=NEW.maker_id AND u.enabled=1) THEN RAISE EXCEPTION 'Invalid purchase plan invariant'; END IF;
 RETURN NEW; END; $$;
CREATE TRIGGER po_identity_insert BEFORE INSERT ON purchase_order FOR EACH ROW EXECUTE FUNCTION po_identity_insert();
CREATE FUNCTION po_typed_header_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF (EXISTS(SELECT 1 FROM purchase_order p WHERE p.id=NEW.id) AND NOT EXISTS(SELECT 1 FROM purchase_order p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.id=NEW.id AND p.doc_type=NEW.doc_type AND p.maker_id=NEW.maker_id
   AND NEW.doc_no='PO-'||NEW.id AND NEW.status='DRAFT' AND NEW.version=1 AND NEW.approver_id IS NULL)) THEN RAISE EXCEPTION 'Invalid purchase plan invariant'; END IF;
 RETURN NEW; END; $$;
CREATE TRIGGER po_typed_header_insert BEFORE INSERT ON doc_header FOR EACH ROW EXECUTE FUNCTION po_typed_header_insert();
CREATE FUNCTION po_typed_header_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF (EXISTS(SELECT 1 FROM purchase_order p WHERE p.id=OLD.id) OR EXISTS(SELECT 1 FROM purchase_order p WHERE p.id=NEW.id)) AND (
   OLD.id<>NEW.id OR OLD.org_id<>NEW.org_id OR OLD.project_id<>NEW.project_id OR OLD.doc_type<>NEW.doc_type OR OLD.doc_no<>NEW.doc_no OR OLD.maker_id<>NEW.maker_id OR OLD.status='APPROVED' OR NEW.version<>OLD.version+1
   OR NOT EXISTS(SELECT 1 FROM purchase_order_event e WHERE e.org_id=OLD.org_id AND e.project_id=OLD.project_id AND e.header_id=OLD.id AND e.header_version=NEW.version AND e.before_state=OLD.status AND e.after_state=NEW.status AND ((e.operation='APPROVE' AND NEW.approver_id=e.actor_id) OR (e.operation<>'APPROVE' AND NEW.approver_id IS NULL)))) THEN RAISE EXCEPTION 'Invalid purchase plan invariant'; END IF;
 RETURN NEW; END; $$;
CREATE TRIGGER po_typed_header_update BEFORE UPDATE ON doc_header FOR EACH ROW EXECUTE FUNCTION po_typed_header_update();
CREATE FUNCTION po_typed_header_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM purchase_order p WHERE p.id=OLD.id) THEN RAISE EXCEPTION 'Invalid purchase plan invariant'; END IF;
 RETURN OLD; END; $$;
CREATE TRIGGER po_typed_header_delete BEFORE DELETE ON doc_header FOR EACH ROW EXECUTE FUNCTION po_typed_header_delete();
CREATE FUNCTION po_typed_line_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF EXISTS(SELECT 1 FROM purchase_order p WHERE p.id=NEW.header_id) THEN PERFORM 1 FROM doc_header h WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.id=NEW.header_id FOR UPDATE; END IF;
 IF (EXISTS(SELECT 1 FROM purchase_order p WHERE p.id=NEW.header_id) AND (NOT EXISTS(SELECT 1 FROM doc_header h JOIN purchase_order p ON p.id=h.id AND p.org_id=h.org_id AND p.project_id=h.project_id WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.id=NEW.header_id AND h.status='DRAFT') OR NEW.line_no<>(SELECT COALESCE(MAX(l.line_no),0) FROM doc_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id)+1
   OR NOT EXISTS(SELECT 1 FROM purchase_order_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=(SELECT COALESCE(MAX(r.content_version),0) FROM purchase_order_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id)+1 AND l.line_id=NEW.id AND l.line_no=NEW.line_no))) THEN RAISE EXCEPTION 'Invalid purchase plan invariant'; END IF;
 RETURN NEW; END; $$;
CREATE TRIGGER po_typed_line_insert BEFORE INSERT ON doc_line FOR EACH ROW EXECUTE FUNCTION po_typed_line_insert();
CREATE FUNCTION po_typed_line_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM purchase_order p WHERE p.id=OLD.header_id) OR EXISTS(SELECT 1 FROM purchase_order p WHERE p.id=NEW.header_id) THEN RAISE EXCEPTION 'Invalid purchase plan invariant'; END IF;
 RETURN NEW; END; $$;
CREATE TRIGGER po_typed_line_update BEFORE UPDATE ON doc_line FOR EACH ROW EXECUTE FUNCTION po_typed_line_update();
CREATE FUNCTION po_typed_line_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM purchase_order p WHERE p.id=OLD.header_id) THEN RAISE EXCEPTION 'Invalid purchase plan invariant'; END IF;
 RETURN OLD; END; $$;
CREATE TRIGGER po_typed_line_delete BEFORE DELETE ON doc_line FOR EACH ROW EXECUTE FUNCTION po_typed_line_delete();
CREATE FUNCTION po_revision_line_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
PERFORM 1 FROM doc_header h WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.id=NEW.header_id FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM doc_header h JOIN purchase_order p ON p.id=h.id AND p.org_id=h.org_id AND p.project_id=h.project_id WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.id=NEW.header_id AND h.status='DRAFT') OR NEW.content_version<>(SELECT COALESCE(MAX(r.content_version),0) FROM purchase_order_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id)+1 OR NOT (EXISTS(SELECT 1 FROM project_sku ps JOIN sku s ON s.org_id=ps.org_id AND s.id=ps.sku_id
    JOIN sku_unit u ON u.org_id=s.org_id AND u.sku_id=s.id AND u.id=NEW.unit_id
    JOIN sku_unit_version v ON v.org_id=u.org_id AND v.sku_id=u.sku_id AND v.unit_id=u.id AND v.version=NEW.unit_version
    JOIN sku_unit b ON b.org_id=s.org_id AND b.sku_id=s.id AND b.id=s.base_unit_id
    WHERE ps.org_id=NEW.org_id AND ps.project_id=NEW.project_id AND ps.sku_id=NEW.sku_id
    AND ps.status='ACTIVE' AND ps.version=NEW.sku_link_version AND s.status='ACTIVE' AND s.name=NEW.sku_name AND s.version=NEW.sku_version
    AND u.status='ACTIVE' AND u.name=NEW.unit_name AND u.identity_version=NEW.unit_identity_version AND v.numerator=NEW.numerator AND v.denominator=NEW.denominator
    AND s.base_unit_id=NEW.base_unit_id AND s.base_version=NEW.base_unit_version AND b.name=NEW.base_unit_name AND b.status='ACTIVE')
    AND (NEW.expected_manufacturer_id IS NULL OR EXISTS(SELECT 1 FROM supplier_manufacturer sm JOIN manufacturer m ON m.org_id=sm.org_id AND m.id=sm.manufacturer_id
      WHERE sm.org_id=NEW.org_id AND sm.supplier_id=NEW.supplier_id AND sm.manufacturer_id=NEW.expected_manufacturer_id
      AND sm.status='ACTIVE' AND sm.version=NEW.manufacturer_channel_version AND m.status='ACTIVE' AND m.name=NEW.expected_manufacturer_name AND m.version=NEW.manufacturer_version)))
   OR (EXISTS(SELECT 1 FROM doc_line l WHERE l.id=NEW.line_id) AND NOT EXISTS(SELECT 1 FROM purchase_order_revision_line l JOIN doc_line a ON a.id=l.line_id AND a.org_id=l.org_id AND a.project_id=l.project_id AND a.header_id=l.header_id AND a.line_no=l.line_no
     WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=(SELECT COALESCE(MAX(r.content_version),0) FROM purchase_order_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id) AND l.line_id=NEW.line_id AND l.line_no=NEW.line_no))
   OR (NOT EXISTS(SELECT 1 FROM doc_line l WHERE l.id=NEW.line_id) AND NEW.line_no<>(SELECT COALESCE(MAX(l.line_no),0) FROM doc_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id)+1) THEN RAISE EXCEPTION 'Invalid purchase plan invariant'; END IF;
 RETURN NEW; END; $$;
CREATE TRIGGER po_revision_line_insert BEFORE INSERT ON purchase_order_revision_line FOR EACH ROW EXECUTE FUNCTION po_revision_line_insert();
CREATE FUNCTION po_revision_seal() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
PERFORM 1 FROM doc_header h WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.id=NEW.header_id FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM doc_header h JOIN purchase_order p ON p.id=h.id AND p.org_id=h.org_id AND p.project_id=h.project_id WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.id=NEW.header_id AND h.status='DRAFT' AND ((NEW.content_version=1 AND h.version=1 AND NEW.created_header_version=1) OR (NEW.content_version>1 AND NEW.created_header_version=h.version+1)))
   OR NEW.content_version<>(SELECT COALESCE(MAX(r.content_version),0) FROM purchase_order_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id)+1 OR NOT (EXISTS(SELECT 1 FROM project_profile p JOIN project_supplier ps ON ps.org_id=p.org_id AND ps.project_id=p.project_id
    JOIN supplier s ON s.org_id=ps.org_id AND s.id=ps.supplier_id
    JOIN project_warehouse pw ON pw.org_id=p.org_id AND pw.project_id=p.project_id
    JOIN warehouse_profile w ON w.org_id=pw.org_id AND w.warehouse_id=pw.warehouse_id
    WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.status='ACTIVE' AND p.kind=NEW.project_kind AND p.name=NEW.project_name AND p.version=NEW.project_version
    AND ps.supplier_id=NEW.supplier_id AND ps.status='ACTIVE' AND ps.version=NEW.supplier_link_version AND s.status='ACTIVE' AND s.name=NEW.supplier_name AND s.version=NEW.supplier_version
    AND pw.warehouse_id=NEW.warehouse_id AND pw.status='ACTIVE' AND pw.version=NEW.warehouse_link_version AND w.status='ACTIVE' AND w.name=NEW.warehouse_name AND w.version=NEW.warehouse_version)) OR NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='PURCHASER'
       JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='purchase.create'
       JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id JOIN role_permission wr ON wr.role_code=ur.role_code AND wr.permission_code='master.warehouse.read'
       JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=NEW.warehouse_id WHERE u.org_id=NEW.org_id AND u.id=(SELECT p.maker_id FROM purchase_order p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.id=NEW.header_id) AND u.enabled=1)
   OR (NEW.content_version>1 AND NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='PURCHASER'
       JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='purchase.create'
       JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id JOIN role_permission wr ON wr.role_code=ur.role_code AND wr.permission_code='master.warehouse.read'
       JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=(SELECT r.warehouse_id FROM purchase_order_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id ORDER BY r.content_version DESC LIMIT 1) WHERE u.org_id=NEW.org_id AND u.id=(SELECT p.maker_id FROM purchase_order p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.id=NEW.header_id) AND u.enabled=1))
   OR (SELECT COUNT(*) FROM purchase_order_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version)<>NEW.line_count OR (SELECT MIN(l.position) FROM purchase_order_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version)<>1
   OR (SELECT MAX(l.position) FROM purchase_order_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version)<>NEW.line_count
   OR COALESCE((SELECT SUM(l.gross_cents) FROM purchase_order_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version),0)<>NEW.gross_cents OR COALESCE((SELECT SUM(l.net_cents) FROM purchase_order_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version),0)<>NEW.net_cents OR COALESCE((SELECT SUM(l.tax_cents) FROM purchase_order_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version),0)<>NEW.tax_cents
   OR EXISTS(SELECT 1 FROM purchase_order_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.supplier_id<>NEW.supplier_id) THEN RAISE EXCEPTION 'Invalid purchase plan invariant'; END IF;
 RETURN NEW; END; $$;
CREATE TRIGGER po_revision_seal BEFORE INSERT ON purchase_order_revision FOR EACH ROW EXECUTE FUNCTION po_revision_seal();
CREATE FUNCTION po_event_transition() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
PERFORM 1 FROM doc_header h WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.id=NEW.header_id FOR UPDATE;
 IF NEW.header_version<>(SELECT COALESCE(MAX(e.header_version),0) FROM purchase_order_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.header_id=NEW.header_id)+1 OR NEW.content_version<>(SELECT COALESCE(MAX(r.content_version),0) FROM purchase_order_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id) OR NOT EXISTS(SELECT 1 FROM doc_header h JOIN purchase_order p ON p.id=h.id AND p.org_id=h.org_id AND p.project_id=h.project_id WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.id=NEW.header_id AND ((NEW.operation='CREATED' AND h.status='DRAFT' AND h.version=1) OR (NEW.operation<>'CREATED' AND h.status=NEW.before_state AND h.version=NEW.header_version-1)))
   OR (NEW.operation IN ('CREATED','REVISED','SUBMIT') AND (NEW.actor_id<>(SELECT p.maker_id FROM purchase_order p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.id=NEW.header_id) OR NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='PURCHASER'
       JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='purchase.create'
       JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id JOIN role_permission wr ON wr.role_code=ur.role_code AND wr.permission_code='master.warehouse.read'
       JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=(SELECT r.warehouse_id FROM purchase_order_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id AND r.content_version=NEW.content_version) WHERE u.org_id=NEW.org_id AND u.id=NEW.actor_id AND u.enabled=1)))
   OR (NEW.operation IN ('APPROVE','REJECT') AND (NEW.actor_id=(SELECT p.maker_id FROM purchase_order p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.id=NEW.header_id) OR NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='OWNER'
       JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='purchase.approve' WHERE u.org_id=NEW.org_id AND u.id=NEW.actor_id AND u.enabled=1)))
   OR (NEW.operation IN ('CREATED','REVISED') AND NOT EXISTS(SELECT 1 FROM purchase_order_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id AND r.content_version=NEW.content_version AND r.created_header_version=NEW.header_version AND r.creation_operation=NEW.operation))
   OR (NEW.operation IN ('SUBMIT','APPROVE') AND NOT (EXISTS(SELECT 1 FROM purchase_order_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id AND r.content_version=NEW.content_version AND (EXISTS(SELECT 1 FROM project_profile p JOIN project_supplier ps ON ps.org_id=p.org_id AND ps.project_id=p.project_id
    JOIN supplier s ON s.org_id=ps.org_id AND s.id=ps.supplier_id
    JOIN project_warehouse pw ON pw.org_id=p.org_id AND pw.project_id=p.project_id
    JOIN warehouse_profile w ON w.org_id=pw.org_id AND w.warehouse_id=pw.warehouse_id
    WHERE p.org_id=r.org_id AND p.project_id=r.project_id AND p.status='ACTIVE' AND p.kind=r.project_kind AND p.name=r.project_name AND p.version=r.project_version
    AND ps.supplier_id=r.supplier_id AND ps.status='ACTIVE' AND ps.version=r.supplier_link_version AND s.status='ACTIVE' AND s.name=r.supplier_name AND s.version=r.supplier_version
    AND pw.warehouse_id=r.warehouse_id AND pw.status='ACTIVE' AND pw.version=r.warehouse_link_version AND w.status='ACTIVE' AND w.name=r.warehouse_name AND w.version=r.warehouse_version))
 AND NOT EXISTS(SELECT 1 FROM purchase_order_revision_line l WHERE l.org_id=r.org_id AND l.project_id=r.project_id AND l.header_id=r.header_id AND l.content_version=r.content_version AND NOT (EXISTS(SELECT 1 FROM project_sku ps JOIN sku s ON s.org_id=ps.org_id AND s.id=ps.sku_id
    JOIN sku_unit u ON u.org_id=s.org_id AND u.sku_id=s.id AND u.id=l.unit_id
    JOIN sku_unit_version v ON v.org_id=u.org_id AND v.sku_id=u.sku_id AND v.unit_id=u.id AND v.version=l.unit_version
    JOIN sku_unit b ON b.org_id=s.org_id AND b.sku_id=s.id AND b.id=s.base_unit_id
    WHERE ps.org_id=l.org_id AND ps.project_id=l.project_id AND ps.sku_id=l.sku_id
    AND ps.status='ACTIVE' AND ps.version=l.sku_link_version AND s.status='ACTIVE' AND s.name=l.sku_name AND s.version=l.sku_version
    AND u.status='ACTIVE' AND u.name=l.unit_name AND u.identity_version=l.unit_identity_version AND v.numerator=l.numerator AND v.denominator=l.denominator
    AND s.base_unit_id=l.base_unit_id AND s.base_version=l.base_unit_version AND b.name=l.base_unit_name AND b.status='ACTIVE')
    AND (l.expected_manufacturer_id IS NULL OR EXISTS(SELECT 1 FROM supplier_manufacturer sm JOIN manufacturer m ON m.org_id=sm.org_id AND m.id=sm.manufacturer_id
      WHERE sm.org_id=l.org_id AND sm.supplier_id=l.supplier_id AND sm.manufacturer_id=l.expected_manufacturer_id
      AND sm.status='ACTIVE' AND sm.version=l.manufacturer_channel_version AND m.status='ACTIVE' AND m.name=l.expected_manufacturer_name AND m.version=l.manufacturer_version)))))))
   OR (NEW.operation='APPROVE' AND NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='PURCHASER'
       JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='purchase.create'
       JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id JOIN role_permission wr ON wr.role_code=ur.role_code AND wr.permission_code='master.warehouse.read'
       JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=(SELECT r.warehouse_id FROM purchase_order_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id AND r.content_version=NEW.content_version) WHERE u.org_id=NEW.org_id AND u.id=(SELECT p.maker_id FROM purchase_order p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.id=NEW.header_id) AND u.enabled=1)) THEN RAISE EXCEPTION 'Invalid purchase plan invariant'; END IF;
 RETURN NEW; END; $$;
CREATE TRIGGER po_event_transition BEFORE INSERT ON purchase_order_event FOR EACH ROW EXECUTE FUNCTION po_event_transition();
CREATE FUNCTION po_event_advance_header() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation<>'CREATED' THEN UPDATE doc_header SET status=NEW.after_state,version=NEW.header_version,approver_id=CASE WHEN NEW.operation='APPROVE' THEN NEW.actor_id ELSE NULL END WHERE id=NEW.header_id AND org_id=NEW.org_id AND project_id=NEW.project_id; END IF; RETURN NEW; END; $$;
CREATE TRIGGER po_event_advance_header AFTER INSERT ON purchase_order_event FOR EACH ROW EXECUTE FUNCTION po_event_advance_header();
CREATE FUNCTION po_not_posting_source() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM doc_line l JOIN purchase_order p ON p.id=l.header_id AND p.org_id=l.org_id AND p.project_id=l.project_id WHERE l.id=NEW.source_line_id AND l.org_id=NEW.org_id AND l.project_id=NEW.project_id) THEN RAISE EXCEPTION 'Invalid purchase plan invariant'; END IF;
 RETURN NEW; END; $$;
CREATE TRIGGER po_not_posting_source BEFORE INSERT ON posting_event FOR EACH ROW EXECUTE FUNCTION po_not_posting_source();
CREATE FUNCTION po_immutable_purchase_order_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid purchase plan invariant'; END IF;
 RETURN NEW; END; $$;
CREATE TRIGGER po_immutable_purchase_order_update BEFORE UPDATE ON purchase_order FOR EACH ROW EXECUTE FUNCTION po_immutable_purchase_order_update();
CREATE FUNCTION po_immutable_purchase_order_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid purchase plan invariant'; END IF;
 RETURN OLD; END; $$;
CREATE TRIGGER po_immutable_purchase_order_delete BEFORE DELETE ON purchase_order FOR EACH ROW EXECUTE FUNCTION po_immutable_purchase_order_delete();
CREATE FUNCTION po_immutable_purchase_order_revision_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid purchase plan invariant'; END IF;
 RETURN NEW; END; $$;
CREATE TRIGGER po_immutable_purchase_order_revision_update BEFORE UPDATE ON purchase_order_revision FOR EACH ROW EXECUTE FUNCTION po_immutable_purchase_order_revision_update();
CREATE FUNCTION po_immutable_purchase_order_revision_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid purchase plan invariant'; END IF;
 RETURN OLD; END; $$;
CREATE TRIGGER po_immutable_purchase_order_revision_delete BEFORE DELETE ON purchase_order_revision FOR EACH ROW EXECUTE FUNCTION po_immutable_purchase_order_revision_delete();
CREATE FUNCTION po_immutable_purchase_order_revision_line_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid purchase plan invariant'; END IF;
 RETURN NEW; END; $$;
CREATE TRIGGER po_immutable_purchase_order_revision_line_update BEFORE UPDATE ON purchase_order_revision_line FOR EACH ROW EXECUTE FUNCTION po_immutable_purchase_order_revision_line_update();
CREATE FUNCTION po_immutable_purchase_order_revision_line_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid purchase plan invariant'; END IF;
 RETURN OLD; END; $$;
CREATE TRIGGER po_immutable_purchase_order_revision_line_delete BEFORE DELETE ON purchase_order_revision_line FOR EACH ROW EXECUTE FUNCTION po_immutable_purchase_order_revision_line_delete();
CREATE FUNCTION po_immutable_purchase_order_event_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid purchase plan invariant'; END IF;
 RETURN NEW; END; $$;
CREATE TRIGGER po_immutable_purchase_order_event_update BEFORE UPDATE ON purchase_order_event FOR EACH ROW EXECUTE FUNCTION po_immutable_purchase_order_event_update();
CREATE FUNCTION po_immutable_purchase_order_event_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid purchase plan invariant'; END IF;
 RETURN OLD; END; $$;
CREATE TRIGGER po_immutable_purchase_order_event_delete BEFORE DELETE ON purchase_order_event FOR EACH ROW EXECUTE FUNCTION po_immutable_purchase_order_event_delete();
CREATE FUNCTION po_immutable_purchase_order_command_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid purchase plan invariant'; END IF;
 RETURN NEW; END; $$;
CREATE TRIGGER po_immutable_purchase_order_command_update BEFORE UPDATE ON purchase_order_command FOR EACH ROW EXECUTE FUNCTION po_immutable_purchase_order_command_update();
CREATE FUNCTION po_immutable_purchase_order_command_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid purchase plan invariant'; END IF;
 RETURN OLD; END; $$;
CREATE TRIGGER po_immutable_purchase_order_command_delete BEFORE DELETE ON purchase_order_command FOR EACH ROW EXECUTE FUNCTION po_immutable_purchase_order_command_delete();
COMMIT;
