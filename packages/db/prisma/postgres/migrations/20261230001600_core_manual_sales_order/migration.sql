-- OA-015-core-S1 manual sales order only. Immutable snapshots and independent approval, never a posting source.
BEGIN;
CREATE TABLE sales_order (
 id TEXT PRIMARY KEY NOT NULL CHECK(id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 org_id TEXT NOT NULL, project_id TEXT NOT NULL, doc_type TEXT NOT NULL CHECK(doc_type='SALES_ORDER'),
 source TEXT NOT NULL CHECK(source='MANUAL'), channel TEXT NOT NULL CHECK(channel IN ('WEB','MINI')),
 maker_id TEXT NOT NULL, initial_header_version INTEGER NOT NULL CHECK(initial_header_version=1),
 UNIQUE(org_id,project_id,id),
 FOREIGN KEY(org_id,project_id) REFERENCES project_profile(org_id,project_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE TABLE sales_order_revision (
 org_id TEXT NOT NULL, project_id TEXT NOT NULL, header_id TEXT NOT NULL, content_version INTEGER NOT NULL CHECK(content_version>=1 AND content_version<=2147483647),
 created_header_version INTEGER NOT NULL CHECK(created_header_version>=1 AND created_header_version<=2147483647),
 creation_operation TEXT NOT NULL CHECK((content_version=1 AND created_header_version=1 AND creation_operation='CREATED') OR (content_version>1 AND created_header_version>=content_version AND creation_operation='REVISED')),
 project_kind TEXT NOT NULL CHECK(project_kind ='BUSINESS'), project_name TEXT NOT NULL CHECK(length(project_name) BETWEEN 1 AND 120 AND trim(project_name)=project_name AND strpos(project_name,chr(1))=0 AND strpos(project_name,chr(2))=0 AND strpos(project_name,chr(3))=0 AND strpos(project_name,chr(4))=0 AND strpos(project_name,chr(5))=0 AND strpos(project_name,chr(6))=0 AND strpos(project_name,chr(7))=0 AND strpos(project_name,chr(8))=0 AND strpos(project_name,chr(9))=0 AND strpos(project_name,chr(10))=0 AND strpos(project_name,chr(11))=0 AND strpos(project_name,chr(12))=0 AND strpos(project_name,chr(13))=0 AND strpos(project_name,chr(14))=0 AND strpos(project_name,chr(15))=0 AND strpos(project_name,chr(16))=0 AND strpos(project_name,chr(17))=0 AND strpos(project_name,chr(18))=0 AND strpos(project_name,chr(19))=0 AND strpos(project_name,chr(20))=0 AND strpos(project_name,chr(21))=0 AND strpos(project_name,chr(22))=0 AND strpos(project_name,chr(23))=0 AND strpos(project_name,chr(24))=0 AND strpos(project_name,chr(25))=0 AND strpos(project_name,chr(26))=0 AND strpos(project_name,chr(27))=0 AND strpos(project_name,chr(28))=0 AND strpos(project_name,chr(29))=0 AND strpos(project_name,chr(30))=0 AND strpos(project_name,chr(31))=0 AND strpos(project_name,chr(127))=0), project_version BIGINT NOT NULL CHECK(project_version>=1),
 customer_id TEXT NOT NULL, customer_name TEXT NOT NULL CHECK(length(customer_name) BETWEEN 1 AND 120 AND trim(customer_name)=customer_name AND strpos(customer_name,chr(1))=0 AND strpos(customer_name,chr(2))=0 AND strpos(customer_name,chr(3))=0 AND strpos(customer_name,chr(4))=0 AND strpos(customer_name,chr(5))=0 AND strpos(customer_name,chr(6))=0 AND strpos(customer_name,chr(7))=0 AND strpos(customer_name,chr(8))=0 AND strpos(customer_name,chr(9))=0 AND strpos(customer_name,chr(10))=0 AND strpos(customer_name,chr(11))=0 AND strpos(customer_name,chr(12))=0 AND strpos(customer_name,chr(13))=0 AND strpos(customer_name,chr(14))=0 AND strpos(customer_name,chr(15))=0 AND strpos(customer_name,chr(16))=0 AND strpos(customer_name,chr(17))=0 AND strpos(customer_name,chr(18))=0 AND strpos(customer_name,chr(19))=0 AND strpos(customer_name,chr(20))=0 AND strpos(customer_name,chr(21))=0 AND strpos(customer_name,chr(22))=0 AND strpos(customer_name,chr(23))=0 AND strpos(customer_name,chr(24))=0 AND strpos(customer_name,chr(25))=0 AND strpos(customer_name,chr(26))=0 AND strpos(customer_name,chr(27))=0 AND strpos(customer_name,chr(28))=0 AND strpos(customer_name,chr(29))=0 AND strpos(customer_name,chr(30))=0 AND strpos(customer_name,chr(31))=0 AND strpos(customer_name,chr(127))=0), customer_version BIGINT NOT NULL CHECK(customer_version>=1), customer_link_version BIGINT NOT NULL CHECK(customer_link_version>=1),
 warehouse_id TEXT NOT NULL, warehouse_name TEXT NOT NULL CHECK(length(warehouse_name) BETWEEN 1 AND 120 AND trim(warehouse_name)=warehouse_name AND strpos(warehouse_name,chr(1))=0 AND strpos(warehouse_name,chr(2))=0 AND strpos(warehouse_name,chr(3))=0 AND strpos(warehouse_name,chr(4))=0 AND strpos(warehouse_name,chr(5))=0 AND strpos(warehouse_name,chr(6))=0 AND strpos(warehouse_name,chr(7))=0 AND strpos(warehouse_name,chr(8))=0 AND strpos(warehouse_name,chr(9))=0 AND strpos(warehouse_name,chr(10))=0 AND strpos(warehouse_name,chr(11))=0 AND strpos(warehouse_name,chr(12))=0 AND strpos(warehouse_name,chr(13))=0 AND strpos(warehouse_name,chr(14))=0 AND strpos(warehouse_name,chr(15))=0 AND strpos(warehouse_name,chr(16))=0 AND strpos(warehouse_name,chr(17))=0 AND strpos(warehouse_name,chr(18))=0 AND strpos(warehouse_name,chr(19))=0 AND strpos(warehouse_name,chr(20))=0 AND strpos(warehouse_name,chr(21))=0 AND strpos(warehouse_name,chr(22))=0 AND strpos(warehouse_name,chr(23))=0 AND strpos(warehouse_name,chr(24))=0 AND strpos(warehouse_name,chr(25))=0 AND strpos(warehouse_name,chr(26))=0 AND strpos(warehouse_name,chr(27))=0 AND strpos(warehouse_name,chr(28))=0 AND strpos(warehouse_name,chr(29))=0 AND strpos(warehouse_name,chr(30))=0 AND strpos(warehouse_name,chr(31))=0 AND strpos(warehouse_name,chr(127))=0), warehouse_version BIGINT NOT NULL CHECK(warehouse_version>=1), warehouse_link_version BIGINT NOT NULL CHECK(warehouse_link_version>=1),
 basis_reference TEXT NOT NULL CHECK(length(basis_reference)=18 AND basis_reference ~ '^SO-MAN-20[0-9]{2}-[0-9]{6}$' AND right(basis_reference,6)<>'000000'),
 planned_delivery_date TEXT NOT NULL CHECK(planned_delivery_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND planned_delivery_date>='0001-01-01' AND planned_delivery_date<='9999-12-31' AND to_char(planned_delivery_date::date,'YYYY-MM-DD')=planned_delivery_date),
 line_count INTEGER NOT NULL CHECK(line_count>=1 AND line_count<=200), gross_cents BIGINT NOT NULL CHECK(gross_cents>=1), net_cents BIGINT NOT NULL CHECK(net_cents>=0), tax_cents BIGINT NOT NULL CHECK(tax_cents>=0),
 CHECK(net_cents<=gross_cents AND tax_cents=gross_cents-net_cents),
 PRIMARY KEY(org_id,project_id,header_id,content_version), UNIQUE(org_id,project_id,header_id,content_version,customer_id), UNIQUE(org_id,project_id,header_id,created_header_version),
 FOREIGN KEY(org_id,project_id,header_id) REFERENCES sales_order(org_id,project_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(org_id,project_id,customer_id) REFERENCES project_customer(org_id,project_id,customer_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(org_id,project_id,warehouse_id) REFERENCES project_warehouse(org_id,project_id,warehouse_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE TABLE sales_order_revision_line (
 org_id TEXT NOT NULL, project_id TEXT NOT NULL, header_id TEXT NOT NULL, content_version INTEGER NOT NULL CHECK(content_version>=1 AND content_version<=2147483647), line_id TEXT NOT NULL, line_no INTEGER NOT NULL CHECK(line_no>=1 AND line_no<=2147483647), position INTEGER NOT NULL CHECK(position>=1 AND position<=200),
 customer_id TEXT NOT NULL, sku_id TEXT NOT NULL, sku_name TEXT NOT NULL CHECK(length(sku_name) BETWEEN 1 AND 120 AND trim(sku_name)=sku_name AND strpos(sku_name,chr(1))=0 AND strpos(sku_name,chr(2))=0 AND strpos(sku_name,chr(3))=0 AND strpos(sku_name,chr(4))=0 AND strpos(sku_name,chr(5))=0 AND strpos(sku_name,chr(6))=0 AND strpos(sku_name,chr(7))=0 AND strpos(sku_name,chr(8))=0 AND strpos(sku_name,chr(9))=0 AND strpos(sku_name,chr(10))=0 AND strpos(sku_name,chr(11))=0 AND strpos(sku_name,chr(12))=0 AND strpos(sku_name,chr(13))=0 AND strpos(sku_name,chr(14))=0 AND strpos(sku_name,chr(15))=0 AND strpos(sku_name,chr(16))=0 AND strpos(sku_name,chr(17))=0 AND strpos(sku_name,chr(18))=0 AND strpos(sku_name,chr(19))=0 AND strpos(sku_name,chr(20))=0 AND strpos(sku_name,chr(21))=0 AND strpos(sku_name,chr(22))=0 AND strpos(sku_name,chr(23))=0 AND strpos(sku_name,chr(24))=0 AND strpos(sku_name,chr(25))=0 AND strpos(sku_name,chr(26))=0 AND strpos(sku_name,chr(27))=0 AND strpos(sku_name,chr(28))=0 AND strpos(sku_name,chr(29))=0 AND strpos(sku_name,chr(30))=0 AND strpos(sku_name,chr(31))=0 AND strpos(sku_name,chr(127))=0), sku_version BIGINT NOT NULL CHECK(sku_version>=1), sku_link_version BIGINT NOT NULL CHECK(sku_link_version>=1),
 unit_id TEXT NOT NULL, unit_name TEXT NOT NULL CHECK(length(unit_name) BETWEEN 1 AND 120 AND trim(unit_name)=unit_name AND strpos(unit_name,chr(1))=0 AND strpos(unit_name,chr(2))=0 AND strpos(unit_name,chr(3))=0 AND strpos(unit_name,chr(4))=0 AND strpos(unit_name,chr(5))=0 AND strpos(unit_name,chr(6))=0 AND strpos(unit_name,chr(7))=0 AND strpos(unit_name,chr(8))=0 AND strpos(unit_name,chr(9))=0 AND strpos(unit_name,chr(10))=0 AND strpos(unit_name,chr(11))=0 AND strpos(unit_name,chr(12))=0 AND strpos(unit_name,chr(13))=0 AND strpos(unit_name,chr(14))=0 AND strpos(unit_name,chr(15))=0 AND strpos(unit_name,chr(16))=0 AND strpos(unit_name,chr(17))=0 AND strpos(unit_name,chr(18))=0 AND strpos(unit_name,chr(19))=0 AND strpos(unit_name,chr(20))=0 AND strpos(unit_name,chr(21))=0 AND strpos(unit_name,chr(22))=0 AND strpos(unit_name,chr(23))=0 AND strpos(unit_name,chr(24))=0 AND strpos(unit_name,chr(25))=0 AND strpos(unit_name,chr(26))=0 AND strpos(unit_name,chr(27))=0 AND strpos(unit_name,chr(28))=0 AND strpos(unit_name,chr(29))=0 AND strpos(unit_name,chr(30))=0 AND strpos(unit_name,chr(31))=0 AND strpos(unit_name,chr(127))=0), unit_identity_version BIGINT NOT NULL CHECK(unit_identity_version>=1), unit_version BIGINT NOT NULL CHECK(unit_version>=1),
 base_unit_id TEXT NOT NULL, base_unit_name TEXT NOT NULL CHECK(length(base_unit_name) BETWEEN 1 AND 120 AND trim(base_unit_name)=base_unit_name AND strpos(base_unit_name,chr(1))=0 AND strpos(base_unit_name,chr(2))=0 AND strpos(base_unit_name,chr(3))=0 AND strpos(base_unit_name,chr(4))=0 AND strpos(base_unit_name,chr(5))=0 AND strpos(base_unit_name,chr(6))=0 AND strpos(base_unit_name,chr(7))=0 AND strpos(base_unit_name,chr(8))=0 AND strpos(base_unit_name,chr(9))=0 AND strpos(base_unit_name,chr(10))=0 AND strpos(base_unit_name,chr(11))=0 AND strpos(base_unit_name,chr(12))=0 AND strpos(base_unit_name,chr(13))=0 AND strpos(base_unit_name,chr(14))=0 AND strpos(base_unit_name,chr(15))=0 AND strpos(base_unit_name,chr(16))=0 AND strpos(base_unit_name,chr(17))=0 AND strpos(base_unit_name,chr(18))=0 AND strpos(base_unit_name,chr(19))=0 AND strpos(base_unit_name,chr(20))=0 AND strpos(base_unit_name,chr(21))=0 AND strpos(base_unit_name,chr(22))=0 AND strpos(base_unit_name,chr(23))=0 AND strpos(base_unit_name,chr(24))=0 AND strpos(base_unit_name,chr(25))=0 AND strpos(base_unit_name,chr(26))=0 AND strpos(base_unit_name,chr(27))=0 AND strpos(base_unit_name,chr(28))=0 AND strpos(base_unit_name,chr(29))=0 AND strpos(base_unit_name,chr(30))=0 AND strpos(base_unit_name,chr(31))=0 AND strpos(base_unit_name,chr(127))=0), base_unit_version BIGINT NOT NULL CHECK(base_unit_version>=1), numerator BIGINT NOT NULL CHECK(numerator>=1), denominator BIGINT NOT NULL CHECK(denominator>=1),
 unit_effective_from TEXT NOT NULL,
 qty_e3 BIGINT NOT NULL CHECK(qty_e3>=1), base_qty_e3 BIGINT NOT NULL CHECK(base_qty_e3>=1), sales_price_e4 BIGINT NOT NULL CHECK(sales_price_e4>=1),
 tax_rate_bps BIGINT NOT NULL CHECK(tax_rate_bps>=0 AND tax_rate_bps<=10000),
 gross_cents BIGINT NOT NULL CHECK(gross_cents>=1), net_cents BIGINT NOT NULL CHECK(net_cents>=0), tax_cents BIGINT NOT NULL CHECK(tax_cents>=0), CHECK(net_cents<=gross_cents AND tax_cents=gross_cents-net_cents),
 -- The immutable conversion rate is reduced; division/remainders prove exactness without multiplying int64s.
 CHECK(qty_e3%denominator=0 AND base_qty_e3%numerator=0 AND base_qty_e3/numerator=qty_e3/denominator),
 -- Exact half-up cents without floating-point promotion or intermediate overflow. Guard each positive term
 -- against the actual claimed gross before multiplying; the two remainders are both below 100000.
 CHECK(CASE WHEN base_qty_e3/100000>gross_cents/sales_price_e4 THEN FALSE
   WHEN sales_price_e4/100000>0 THEN CASE
     WHEN base_qty_e3%100000>(gross_cents-(base_qty_e3/100000)*sales_price_e4)/(sales_price_e4/100000) THEN FALSE
     ELSE gross_cents-(base_qty_e3/100000)*sales_price_e4-(base_qty_e3%100000)*(sales_price_e4/100000)=((base_qty_e3%100000)*(sales_price_e4%100000)+50000)/100000 END
   ELSE gross_cents-(base_qty_e3/100000)*sales_price_e4=((base_qty_e3%100000)*(sales_price_e4%100000)+50000)/100000 END),
 CHECK(net_cents=(gross_cents/(10000+tax_rate_bps))*10000+((gross_cents%(10000+tax_rate_bps))*10000+(10000+tax_rate_bps)/2)/(10000+tax_rate_bps)),
 PRIMARY KEY(org_id,project_id,header_id,content_version,line_id), UNIQUE(org_id,project_id,header_id,content_version,position),
 FOREIGN KEY(org_id,project_id,header_id,content_version,customer_id) REFERENCES sales_order_revision(org_id,project_id,header_id,content_version,customer_id) DEFERRABLE INITIALLY DEFERRED,
 FOREIGN KEY(org_id,project_id,header_id,line_id,line_no) REFERENCES doc_line(org_id,project_id,header_id,id,line_no) DEFERRABLE INITIALLY DEFERRED,
 FOREIGN KEY(org_id,project_id,sku_id) REFERENCES project_sku(org_id,project_id,sku_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(org_id,sku_id,unit_id,unit_version) REFERENCES sku_unit_version(org_id,sku_id,unit_id,version) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(org_id,sku_id,base_unit_id,base_unit_version) REFERENCES sku_unit_version(org_id,sku_id,unit_id,version) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE TABLE sales_order_event (
 org_id TEXT NOT NULL, project_id TEXT NOT NULL, header_id TEXT NOT NULL, header_version INTEGER NOT NULL CHECK(header_version>=1 AND header_version<=2147483647), content_version INTEGER NOT NULL CHECK(content_version>=1 AND content_version<=2147483647),
 actor_id TEXT NOT NULL, operation TEXT NOT NULL, before_state TEXT NOT NULL, after_state TEXT NOT NULL,
 reason TEXT, request_id TEXT NOT NULL UNIQUE CHECK(request_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 occurred_ms BIGINT NOT NULL CHECK(occurred_ms BETWEEN 946656000000 AND 253402185599999),
 CHECK((operation='CREATED' AND before_state='NONE' AND after_state='DRAFT' AND header_version=1 AND content_version=1 AND reason IS NULL)
 OR (operation='REVISED' AND before_state='DRAFT' AND after_state='DRAFT' AND header_version>1 AND reason IS NULL)
 OR (operation='SUBMIT' AND before_state='DRAFT' AND after_state='SUBMITTED' AND reason IS NULL)
 OR (operation='APPROVE' AND before_state='SUBMITTED' AND after_state='APPROVED' AND reason IS NULL)
 OR (operation='REJECT' AND before_state='SUBMITTED' AND after_state='DRAFT' AND reason IS NOT NULL AND reason IN ('QUANTITY_OR_UNIT','PRICE_OR_TAX','CUSTOMER_OR_PROJECT','PLANNED_DATE_OR_WAREHOUSE','OTHER_REVIEW'))),
 PRIMARY KEY(org_id,project_id,header_id,header_version), CONSTRAINT so_event_content_uk UNIQUE(org_id,project_id,header_id,header_version,content_version,operation),
 CONSTRAINT so_event_actor_uk UNIQUE(org_id,project_id,header_id,header_version,actor_id,operation),
 FOREIGN KEY(org_id,project_id,header_id,content_version) REFERENCES sales_order_revision(org_id,project_id,header_id,content_version) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE TABLE sales_order_command (
 org_id TEXT NOT NULL, project_id TEXT NOT NULL, header_id TEXT NOT NULL, header_version INTEGER NOT NULL CHECK(header_version>=1 AND header_version<=2147483647), actor_id TEXT NOT NULL, operation TEXT NOT NULL,
 idem_key TEXT NOT NULL CHECK(idem_key ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$'), request_hash TEXT NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 PRIMARY KEY(org_id,project_id,actor_id,operation,idem_key),
 UNIQUE(org_id,project_id,header_id,header_version),
 FOREIGN KEY(org_id,project_id,header_id,header_version,actor_id,operation) REFERENCES sales_order_event(org_id,project_id,header_id,header_version,actor_id,operation) ON DELETE RESTRICT ON UPDATE RESTRICT
);
ALTER TABLE sales_order ADD CONSTRAINT so_header_fk FOREIGN KEY(org_id,project_id,id,doc_type,maker_id) REFERENCES doc_header(org_id,project_id,id,doc_type,maker_id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE sales_order ADD CONSTRAINT so_initial_event_fk FOREIGN KEY(org_id,project_id,id,initial_header_version) REFERENCES sales_order_event(org_id,project_id,header_id,header_version) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE sales_order_revision ADD CONSTRAINT so_revision_creation_fk FOREIGN KEY(org_id,project_id,header_id,created_header_version,content_version,creation_operation) REFERENCES sales_order_event(org_id,project_id,header_id,header_version,content_version,operation) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE sales_order_event ADD CONSTRAINT so_event_command_fk FOREIGN KEY(org_id,project_id,header_id,header_version) REFERENCES sales_order_command(org_id,project_id,header_id,header_version) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX so_company_project_idx ON sales_order(org_id,project_id,id);
CREATE INDEX so_revision_line_anchor_idx ON sales_order_revision_line(org_id,project_id,header_id,line_id,content_version);
CREATE INDEX so_event_actor_idx ON sales_order_event(org_id,project_id,actor_id,occurred_ms);
CREATE FUNCTION so_identity_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM doc_header h WHERE h.id=NEW.id) OR NOT EXISTS(SELECT 1 FROM project_profile p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.kind ='BUSINESS' AND p.status='ACTIVE') OR NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='SALESPERSON'
       JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='sales.create'
       JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id WHERE u.org_id=NEW.org_id AND u.id=NEW.maker_id AND u.enabled=1) THEN RAISE EXCEPTION 'Invalid sales plan invariant'; END IF;
 RETURN NEW; END; $$;
CREATE TRIGGER so_identity_insert BEFORE INSERT ON sales_order FOR EACH ROW EXECUTE FUNCTION so_identity_insert();
CREATE FUNCTION so_typed_header_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF (EXISTS(SELECT 1 FROM sales_order p WHERE p.id=NEW.id) AND NOT EXISTS(SELECT 1 FROM sales_order p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.id=NEW.id AND p.doc_type=NEW.doc_type AND p.maker_id=NEW.maker_id
   AND NEW.doc_no='SO-'||NEW.id AND NEW.status='DRAFT' AND NEW.version=1 AND NEW.approver_id IS NULL)) THEN RAISE EXCEPTION 'Invalid sales plan invariant'; END IF;
 RETURN NEW; END; $$;
CREATE TRIGGER so_typed_header_insert BEFORE INSERT ON doc_header FOR EACH ROW EXECUTE FUNCTION so_typed_header_insert();
CREATE FUNCTION so_typed_header_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF (EXISTS(SELECT 1 FROM sales_order p WHERE p.id=OLD.id) OR EXISTS(SELECT 1 FROM sales_order p WHERE p.id=NEW.id)) AND (
   OLD.id<>NEW.id OR OLD.org_id<>NEW.org_id OR OLD.project_id<>NEW.project_id OR OLD.doc_type<>NEW.doc_type OR OLD.doc_no<>NEW.doc_no OR OLD.maker_id<>NEW.maker_id OR OLD.status='APPROVED' OR NEW.version<>OLD.version+1
   OR NOT EXISTS(SELECT 1 FROM sales_order_event e WHERE e.org_id=OLD.org_id AND e.project_id=OLD.project_id AND e.header_id=OLD.id AND e.header_version=NEW.version AND e.before_state=OLD.status AND e.after_state=NEW.status AND ((e.operation='APPROVE' AND NEW.approver_id=e.actor_id) OR (e.operation<>'APPROVE' AND NEW.approver_id IS NULL)))) THEN RAISE EXCEPTION 'Invalid sales plan invariant'; END IF;
 RETURN NEW; END; $$;
CREATE TRIGGER so_typed_header_update BEFORE UPDATE ON doc_header FOR EACH ROW EXECUTE FUNCTION so_typed_header_update();
CREATE FUNCTION so_typed_header_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM sales_order p WHERE p.id=OLD.id) THEN RAISE EXCEPTION 'Invalid sales plan invariant'; END IF;
 RETURN OLD; END; $$;
CREATE TRIGGER so_typed_header_delete BEFORE DELETE ON doc_header FOR EACH ROW EXECUTE FUNCTION so_typed_header_delete();
CREATE FUNCTION so_typed_line_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF EXISTS(SELECT 1 FROM sales_order p WHERE p.id=NEW.header_id) THEN PERFORM 1 FROM doc_header h WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.id=NEW.header_id FOR UPDATE; END IF;
 IF (EXISTS(SELECT 1 FROM sales_order p WHERE p.id=NEW.header_id) AND (NOT EXISTS(SELECT 1 FROM doc_header h JOIN sales_order p ON p.id=h.id AND p.org_id=h.org_id AND p.project_id=h.project_id WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.id=NEW.header_id AND h.status='DRAFT') OR NEW.line_no<>(SELECT COALESCE(MAX(l.line_no),0) FROM doc_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id)+1
   OR NOT EXISTS(SELECT 1 FROM sales_order_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=(SELECT COALESCE(MAX(r.content_version),0) FROM sales_order_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id)+1 AND l.line_id=NEW.id AND l.line_no=NEW.line_no))) THEN RAISE EXCEPTION 'Invalid sales plan invariant'; END IF;
 RETURN NEW; END; $$;
CREATE TRIGGER so_typed_line_insert BEFORE INSERT ON doc_line FOR EACH ROW EXECUTE FUNCTION so_typed_line_insert();
CREATE FUNCTION so_typed_line_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM sales_order p WHERE p.id=OLD.header_id) OR EXISTS(SELECT 1 FROM sales_order p WHERE p.id=NEW.header_id) THEN RAISE EXCEPTION 'Invalid sales plan invariant'; END IF;
 RETURN NEW; END; $$;
CREATE TRIGGER so_typed_line_update BEFORE UPDATE ON doc_line FOR EACH ROW EXECUTE FUNCTION so_typed_line_update();
CREATE FUNCTION so_typed_line_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM sales_order p WHERE p.id=OLD.header_id) THEN RAISE EXCEPTION 'Invalid sales plan invariant'; END IF;
 RETURN OLD; END; $$;
CREATE TRIGGER so_typed_line_delete BEFORE DELETE ON doc_line FOR EACH ROW EXECUTE FUNCTION so_typed_line_delete();
CREATE FUNCTION so_revision_line_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
PERFORM 1 FROM doc_header h WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.id=NEW.header_id FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM doc_header h JOIN sales_order p ON p.id=h.id AND p.org_id=h.org_id AND p.project_id=h.project_id WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.id=NEW.header_id AND h.status='DRAFT') OR NEW.content_version<>(SELECT COALESCE(MAX(r.content_version),0) FROM sales_order_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id)+1 OR NOT (EXISTS(SELECT 1 FROM project_sku ps JOIN sku s ON s.org_id=ps.org_id AND s.id=ps.sku_id
    JOIN sku_unit u ON u.org_id=s.org_id AND u.sku_id=s.id AND u.id=NEW.unit_id
    JOIN sku_unit_version v ON v.org_id=u.org_id AND v.sku_id=u.sku_id AND v.unit_id=u.id AND v.version=NEW.unit_version
    JOIN sku_unit b ON b.org_id=s.org_id AND b.sku_id=s.id AND b.id=s.base_unit_id
    WHERE ps.org_id=NEW.org_id AND ps.project_id=NEW.project_id AND ps.sku_id=NEW.sku_id
    AND ps.status='ACTIVE' AND ps.version=NEW.sku_link_version AND s.status='ACTIVE' AND s.name=NEW.sku_name AND s.version=NEW.sku_version
    AND u.status='ACTIVE' AND u.name=NEW.unit_name AND u.identity_version=NEW.unit_identity_version AND v.effective_from=NEW.unit_effective_from AND v.numerator=NEW.numerator AND v.denominator=NEW.denominator
    AND s.base_unit_id=NEW.base_unit_id AND s.base_version=NEW.base_unit_version AND b.name=NEW.base_unit_name AND b.status='ACTIVE'))
   OR (EXISTS(SELECT 1 FROM doc_line l WHERE l.id=NEW.line_id) AND NOT EXISTS(SELECT 1 FROM sales_order_revision_line l JOIN doc_line a ON a.id=l.line_id AND a.org_id=l.org_id AND a.project_id=l.project_id AND a.header_id=l.header_id AND a.line_no=l.line_no
     WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=(SELECT COALESCE(MAX(r.content_version),0) FROM sales_order_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id) AND l.line_id=NEW.line_id AND l.line_no=NEW.line_no))
   OR (NOT EXISTS(SELECT 1 FROM doc_line l WHERE l.id=NEW.line_id) AND NEW.line_no<>(SELECT COALESCE(MAX(l.line_no),0) FROM doc_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id)+1) THEN RAISE EXCEPTION 'Invalid sales plan invariant'; END IF;
 RETURN NEW; END; $$;
CREATE TRIGGER so_revision_line_insert BEFORE INSERT ON sales_order_revision_line FOR EACH ROW EXECUTE FUNCTION so_revision_line_insert();
CREATE FUNCTION so_revision_seal() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
PERFORM 1 FROM doc_header h WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.id=NEW.header_id FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM doc_header h JOIN sales_order p ON p.id=h.id AND p.org_id=h.org_id AND p.project_id=h.project_id WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.id=NEW.header_id AND h.status='DRAFT' AND ((NEW.content_version=1 AND h.version=1 AND NEW.created_header_version=1) OR (NEW.content_version>1 AND NEW.created_header_version=h.version+1)))
   OR NEW.content_version<>(SELECT COALESCE(MAX(r.content_version),0) FROM sales_order_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id)+1 OR NOT (EXISTS(SELECT 1 FROM project_profile p JOIN project_customer ps ON ps.org_id=p.org_id AND ps.project_id=p.project_id
    JOIN customer s ON s.org_id=ps.org_id AND s.id=ps.customer_id
    JOIN project_warehouse pw ON pw.org_id=p.org_id AND pw.project_id=p.project_id
    JOIN warehouse_profile w ON w.org_id=pw.org_id AND w.warehouse_id=pw.warehouse_id
    WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.status='ACTIVE' AND p.kind=NEW.project_kind AND p.name=NEW.project_name AND p.version=NEW.project_version
    AND ps.customer_id=NEW.customer_id AND ps.status='ACTIVE' AND ps.version=NEW.customer_link_version AND s.status='ACTIVE' AND s.name=NEW.customer_name AND s.version=NEW.customer_version
    AND pw.warehouse_id=NEW.warehouse_id AND pw.status='ACTIVE' AND pw.version=NEW.warehouse_link_version AND w.status='ACTIVE' AND w.name=NEW.warehouse_name AND w.version=NEW.warehouse_version)) OR NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='SALESPERSON'
       JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='sales.create'
       JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id JOIN role_permission wr ON wr.role_code=ur.role_code AND wr.permission_code='master.warehouse.read'
       JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=NEW.warehouse_id WHERE u.org_id=NEW.org_id AND u.id=(SELECT p.maker_id FROM sales_order p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.id=NEW.header_id) AND u.enabled=1)
   OR (NEW.content_version>1 AND NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='SALESPERSON'
       JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='sales.create'
       JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id JOIN role_permission wr ON wr.role_code=ur.role_code AND wr.permission_code='master.warehouse.read'
       JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=(SELECT r.warehouse_id FROM sales_order_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id ORDER BY r.content_version DESC LIMIT 1) WHERE u.org_id=NEW.org_id AND u.id=(SELECT p.maker_id FROM sales_order p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.id=NEW.header_id) AND u.enabled=1))
   OR (SELECT COUNT(*) FROM sales_order_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version)<>NEW.line_count OR (SELECT MIN(l.position) FROM sales_order_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version)<>1
   OR (SELECT MAX(l.position) FROM sales_order_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version)<>NEW.line_count
   OR COALESCE((SELECT SUM(l.gross_cents) FROM sales_order_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version),0)<>NEW.gross_cents OR COALESCE((SELECT SUM(l.net_cents) FROM sales_order_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version),0)<>NEW.net_cents OR COALESCE((SELECT SUM(l.tax_cents) FROM sales_order_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version),0)<>NEW.tax_cents
   OR EXISTS(SELECT 1 FROM sales_order_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.customer_id<>NEW.customer_id) THEN RAISE EXCEPTION 'Invalid sales plan invariant'; END IF;
 RETURN NEW; END; $$;
CREATE TRIGGER so_revision_seal BEFORE INSERT ON sales_order_revision FOR EACH ROW EXECUTE FUNCTION so_revision_seal();
CREATE FUNCTION so_event_transition() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
PERFORM 1 FROM doc_header h WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.id=NEW.header_id FOR UPDATE;
 IF (NEW.operation='SUBMIT' AND EXISTS(SELECT 1 FROM sales_order_event previous WHERE previous.org_id=NEW.org_id AND previous.project_id=NEW.project_id AND previous.header_id=NEW.header_id AND previous.header_version=NEW.header_version-1 AND previous.operation='REJECT')) OR EXISTS(SELECT 1 FROM sales_order_event earlier WHERE earlier.org_id=NEW.org_id AND earlier.project_id=NEW.project_id AND earlier.header_id=NEW.header_id AND earlier.occurred_ms>NEW.occurred_ms) OR NEW.header_version<>(SELECT COALESCE(MAX(e.header_version),0) FROM sales_order_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.header_id=NEW.header_id)+1 OR NEW.content_version<>(SELECT COALESCE(MAX(r.content_version),0) FROM sales_order_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id) OR NOT EXISTS(SELECT 1 FROM doc_header h JOIN sales_order p ON p.id=h.id AND p.org_id=h.org_id AND p.project_id=h.project_id WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.id=NEW.header_id AND ((NEW.operation='CREATED' AND h.status='DRAFT' AND h.version=1) OR (NEW.operation<>'CREATED' AND h.status=NEW.before_state AND h.version=NEW.header_version-1)))
   OR (NEW.operation IN ('CREATED','REVISED','SUBMIT') AND (NEW.actor_id<>(SELECT p.maker_id FROM sales_order p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.id=NEW.header_id) OR NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='SALESPERSON'
       JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='sales.create'
       JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id JOIN role_permission wr ON wr.role_code=ur.role_code AND wr.permission_code='master.warehouse.read'
       JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=(SELECT r.warehouse_id FROM sales_order_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id AND r.content_version=NEW.content_version) WHERE u.org_id=NEW.org_id AND u.id=NEW.actor_id AND u.enabled=1)))
   OR (NEW.operation IN ('APPROVE','REJECT') AND (NEW.actor_id=(SELECT p.maker_id FROM sales_order p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.id=NEW.header_id) OR NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='OWNER'
       JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='sales.approve' WHERE u.org_id=NEW.org_id AND u.id=NEW.actor_id AND u.enabled=1)))
   OR (NEW.operation IN ('CREATED','REVISED') AND NOT EXISTS(SELECT 1 FROM sales_order_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id AND r.content_version=NEW.content_version AND r.created_header_version=NEW.header_version AND r.creation_operation=NEW.operation))
   OR (NEW.operation IN ('SUBMIT','APPROVE') AND NOT (EXISTS(SELECT 1 FROM sales_order_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id AND r.content_version=NEW.content_version AND (EXISTS(SELECT 1 FROM project_profile p JOIN project_customer ps ON ps.org_id=p.org_id AND ps.project_id=p.project_id
    JOIN customer s ON s.org_id=ps.org_id AND s.id=ps.customer_id
    JOIN project_warehouse pw ON pw.org_id=p.org_id AND pw.project_id=p.project_id
    JOIN warehouse_profile w ON w.org_id=pw.org_id AND w.warehouse_id=pw.warehouse_id
    WHERE p.org_id=r.org_id AND p.project_id=r.project_id AND r.planned_delivery_date>=to_char(to_timestamp(NEW.occurred_ms/1000) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND p.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (p.valid_until_exclusive IS NULL OR p.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND ps.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (ps.valid_until_exclusive IS NULL OR ps.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND pw.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (pw.valid_until_exclusive IS NULL OR pw.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND w.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (w.valid_until_exclusive IS NULL OR w.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND p.status='ACTIVE' AND p.kind=r.project_kind AND p.name=r.project_name AND p.version=r.project_version
    AND ps.customer_id=r.customer_id AND ps.status='ACTIVE' AND ps.version=r.customer_link_version AND s.status='ACTIVE' AND s.name=r.customer_name AND s.version=r.customer_version
    AND pw.warehouse_id=r.warehouse_id AND pw.status='ACTIVE' AND pw.version=r.warehouse_link_version AND w.status='ACTIVE' AND w.name=r.warehouse_name AND w.version=r.warehouse_version))
 AND NOT EXISTS(SELECT 1 FROM sales_order_revision_line l WHERE l.org_id=r.org_id AND l.project_id=r.project_id AND l.header_id=r.header_id AND l.content_version=r.content_version AND NOT (EXISTS(SELECT 1 FROM project_sku ps JOIN sku s ON s.org_id=ps.org_id AND s.id=ps.sku_id
    JOIN sku_unit u ON u.org_id=s.org_id AND u.sku_id=s.id AND u.id=l.unit_id
    JOIN sku_unit_version v ON v.org_id=u.org_id AND v.sku_id=u.sku_id AND v.unit_id=u.id AND v.version=l.unit_version
    JOIN sku_unit b ON b.org_id=s.org_id AND b.sku_id=s.id AND b.id=s.base_unit_id
    WHERE ps.org_id=l.org_id AND ps.project_id=l.project_id AND ps.sku_id=l.sku_id
    AND ps.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (ps.valid_until_exclusive IS NULL OR ps.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND ps.status='ACTIVE' AND ps.version=l.sku_link_version AND s.status='ACTIVE' AND s.name=l.sku_name AND s.version=l.sku_version
    AND u.status='ACTIVE' AND u.name=l.unit_name AND u.identity_version=l.unit_identity_version AND v.effective_from<=to_char(to_timestamp(NEW.occurred_ms/1000) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND v.version=(SELECT MAX(vv.version) FROM sku_unit_version vv WHERE vv.org_id=u.org_id AND vv.sku_id=u.sku_id AND vv.unit_id=u.id AND vv.effective_from<=to_char(to_timestamp(NEW.occurred_ms/1000) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD'))
      AND EXISTS(SELECT 1 FROM sku_unit_version bv WHERE bv.org_id=s.org_id AND bv.sku_id=s.id AND bv.unit_id=s.base_unit_id AND bv.version=s.base_version AND bv.effective_from<=to_char(to_timestamp(NEW.occurred_ms/1000) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD'))
      AND v.effective_from=l.unit_effective_from AND v.numerator=l.numerator AND v.denominator=l.denominator
    AND s.base_unit_id=l.base_unit_id AND s.base_version=l.base_unit_version AND b.name=l.base_unit_name AND b.status='ACTIVE'))))))
   OR (NEW.operation='APPROVE' AND NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='SALESPERSON'
       JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='sales.create'
       JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id JOIN role_permission wr ON wr.role_code=ur.role_code AND wr.permission_code='master.warehouse.read'
       JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=(SELECT r.warehouse_id FROM sales_order_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id AND r.content_version=NEW.content_version) WHERE u.org_id=NEW.org_id AND u.id=(SELECT p.maker_id FROM sales_order p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.id=NEW.header_id) AND u.enabled=1)) THEN RAISE EXCEPTION 'Invalid sales plan invariant'; END IF;
 RETURN NEW; END; $$;
CREATE TRIGGER so_event_transition BEFORE INSERT ON sales_order_event FOR EACH ROW EXECUTE FUNCTION so_event_transition();
CREATE FUNCTION so_event_advance_header() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.operation<>'CREATED' THEN UPDATE doc_header SET status=NEW.after_state,version=NEW.header_version,approver_id=CASE WHEN NEW.operation='APPROVE' THEN NEW.actor_id ELSE NULL END WHERE id=NEW.header_id AND org_id=NEW.org_id AND project_id=NEW.project_id; END IF; RETURN NEW; END; $$;
CREATE TRIGGER so_event_advance_header AFTER INSERT ON sales_order_event FOR EACH ROW EXECUTE FUNCTION so_event_advance_header();
CREATE FUNCTION so_not_posting_source() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM doc_line l JOIN sales_order p ON p.id=l.header_id AND p.org_id=l.org_id AND p.project_id=l.project_id WHERE l.id=NEW.source_line_id AND l.org_id=NEW.org_id AND l.project_id=NEW.project_id) THEN RAISE EXCEPTION 'Invalid sales plan invariant'; END IF;
 RETURN NEW; END; $$;
CREATE TRIGGER so_not_posting_source BEFORE INSERT ON posting_event FOR EACH ROW EXECUTE FUNCTION so_not_posting_source();
CREATE FUNCTION so_immutable_sales_order_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid sales plan invariant'; END IF;
 RETURN NEW; END; $$;
CREATE TRIGGER so_immutable_sales_order_update BEFORE UPDATE ON sales_order FOR EACH ROW EXECUTE FUNCTION so_immutable_sales_order_update();
CREATE FUNCTION so_immutable_sales_order_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid sales plan invariant'; END IF;
 RETURN OLD; END; $$;
CREATE TRIGGER so_immutable_sales_order_delete BEFORE DELETE ON sales_order FOR EACH ROW EXECUTE FUNCTION so_immutable_sales_order_delete();
CREATE FUNCTION so_immutable_sales_order_revision_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid sales plan invariant'; END IF;
 RETURN NEW; END; $$;
CREATE TRIGGER so_immutable_sales_order_revision_update BEFORE UPDATE ON sales_order_revision FOR EACH ROW EXECUTE FUNCTION so_immutable_sales_order_revision_update();
CREATE FUNCTION so_immutable_sales_order_revision_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid sales plan invariant'; END IF;
 RETURN OLD; END; $$;
CREATE TRIGGER so_immutable_sales_order_revision_delete BEFORE DELETE ON sales_order_revision FOR EACH ROW EXECUTE FUNCTION so_immutable_sales_order_revision_delete();
CREATE FUNCTION so_immutable_sales_order_revision_line_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid sales plan invariant'; END IF;
 RETURN NEW; END; $$;
CREATE TRIGGER so_immutable_sales_order_revision_line_update BEFORE UPDATE ON sales_order_revision_line FOR EACH ROW EXECUTE FUNCTION so_immutable_sales_order_revision_line_update();
CREATE FUNCTION so_immutable_sales_order_revision_line_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid sales plan invariant'; END IF;
 RETURN OLD; END; $$;
CREATE TRIGGER so_immutable_sales_order_revision_line_delete BEFORE DELETE ON sales_order_revision_line FOR EACH ROW EXECUTE FUNCTION so_immutable_sales_order_revision_line_delete();
CREATE FUNCTION so_immutable_sales_order_event_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid sales plan invariant'; END IF;
 RETURN NEW; END; $$;
CREATE TRIGGER so_immutable_sales_order_event_update BEFORE UPDATE ON sales_order_event FOR EACH ROW EXECUTE FUNCTION so_immutable_sales_order_event_update();
CREATE FUNCTION so_immutable_sales_order_event_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid sales plan invariant'; END IF;
 RETURN OLD; END; $$;
CREATE TRIGGER so_immutable_sales_order_event_delete BEFORE DELETE ON sales_order_event FOR EACH ROW EXECUTE FUNCTION so_immutable_sales_order_event_delete();
CREATE FUNCTION so_immutable_sales_order_command_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid sales plan invariant'; END IF;
 RETURN NEW; END; $$;
CREATE TRIGGER so_immutable_sales_order_command_update BEFORE UPDATE ON sales_order_command FOR EACH ROW EXECUTE FUNCTION so_immutable_sales_order_command_update();
CREATE FUNCTION so_immutable_sales_order_command_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid sales plan invariant'; END IF;
 RETURN OLD; END; $$;
CREATE TRIGGER so_immutable_sales_order_command_delete BEFORE DELETE ON sales_order_command FOR EACH ROW EXECUTE FUNCTION so_immutable_sales_order_command_delete();
COMMIT;
