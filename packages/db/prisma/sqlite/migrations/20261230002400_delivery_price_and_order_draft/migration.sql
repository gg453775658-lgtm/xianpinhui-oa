-- Private candidate; register only on the frozen 02300 parent. No demo or live customer seed.
-- Rebuild only the sale identity table; immutable history and child keys stay intact.
-- Disable FK enforcement only on this isolated migration connection; abort before commit on any broken relationship.
PRAGMA recursive_triggers=ON;
PRAGMA foreign_keys=OFF;
PRAGMA legacy_alter_table=ON;
BEGIN IMMEDIATE;
CREATE TEMP TABLE ds_schema_guard_024(n INTEGER NOT NULL CHECK(n=0));
-- Do not silently drop any trigger or explicit index supplied by a later Core ancestor.
INSERT INTO ds_schema_guard_024 SELECT count(*) FROM sqlite_schema WHERE tbl_name='sales_order'
 AND ((type='trigger' AND name NOT IN ('so_identity_insert','so_immutable_sales_order_update','so_immutable_sales_order_delete')) OR (type='index' AND sql IS NOT NULL AND name<>'so_company_project_idx'));
-- Reuse SALES_ORDER; this evidence table is not a separate sales ledger.
CREATE TABLE delivery_price_terms (
 org_id TEXT NOT NULL,project_id TEXT NOT NULL,rule_id TEXT NOT NULL CHECK(length(rule_id)=36 AND substr(rule_id,9,1)='-' AND substr(rule_id,14,1)='-' AND substr(rule_id,19,1)='-' AND substr(rule_id,24,1)='-' AND length(replace(rule_id,'-',''))=32 AND replace(rule_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(rule_id,char(0))=0),version BIGINT NOT NULL CHECK(typeof(version)='integer' AND version>0),
 sku_id TEXT NOT NULL,base_unit_id TEXT NOT NULL,base_unit_version BIGINT NOT NULL CHECK(typeof(base_unit_version)='integer' AND base_unit_version>0),
 tier TEXT NOT NULL CHECK(tier IN('CONTRACT','CUSTOMER_GUIDANCE','CUSTOMER_GRADE','PROJECT_BASE')),
 customer_id TEXT,grade_id TEXT,valid_from TEXT NOT NULL,valid_until_exclusive TEXT,
 basis TEXT NOT NULL CHECK(basis IN('FIXED','RATIO')),base_price_e4 BIGINT NOT NULL CHECK(typeof(base_price_e4)='integer' AND base_price_e4>0),
 numerator BIGINT NOT NULL CHECK(typeof(numerator)='integer' AND numerator>0),denominator BIGINT NOT NULL CHECK(typeof(denominator)='integer' AND denominator>0),
 tax_rate_bps BIGINT NOT NULL CHECK(typeof(tax_rate_bps)='integer' AND tax_rate_bps BETWEEN 0 AND 10000),
 maker_id TEXT NOT NULL,request_id TEXT NOT NULL CHECK(length(request_id)=36 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(request_id,char(0))=0),created_ms BIGINT NOT NULL CHECK(typeof(created_ms)='integer' AND created_ms>0),
 CHECK((tier IN('CONTRACT','CUSTOMER_GUIDANCE') AND customer_id IS NOT NULL AND grade_id IS NULL) OR
       (tier='CUSTOMER_GRADE' AND grade_id IS NOT NULL AND customer_id IS NULL) OR (tier='PROJECT_BASE' AND customer_id IS NULL AND grade_id IS NULL)),
 CHECK((basis='FIXED' AND numerator=1 AND denominator=1) OR (basis='RATIO' AND tier<>'CONTRACT')),
 CHECK(length(valid_from)=10 AND (valid_until_exclusive IS NULL OR length(valid_until_exclusive)=10 AND valid_until_exclusive>valid_from)),
 PRIMARY KEY(org_id,project_id,rule_id,version), UNIQUE(org_id,project_id,rule_id,version,maker_id),UNIQUE(org_id,maker_id,request_id),
 FOREIGN KEY(org_id,project_id,sku_id) REFERENCES project_sku(org_id,project_id,sku_id) ON UPDATE RESTRICT ON DELETE RESTRICT,FOREIGN KEY(org_id,project_id,customer_id) REFERENCES project_customer(org_id,project_id,customer_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
 FOREIGN KEY(org_id,grade_id) REFERENCES customer_grade(org_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT,FOREIGN KEY(org_id,sku_id,base_unit_id,base_unit_version) REFERENCES sku_unit_version(org_id,sku_id,unit_id,version) ON UPDATE RESTRICT ON DELETE RESTRICT,FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE INDEX delivery_price_scope ON delivery_price_terms(org_id,project_id,sku_id,tier,valid_from);
CREATE TABLE delivery_price_decision (
 org_id TEXT NOT NULL,project_id TEXT NOT NULL,rule_id TEXT NOT NULL,version BIGINT NOT NULL,
 maker_id TEXT NOT NULL,reviewer_id TEXT NOT NULL,decision TEXT NOT NULL CHECK(decision IN('APPROVED','REJECTED')),
 request_id TEXT NOT NULL CHECK(length(request_id)=36 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(request_id,char(0))=0),decided_ms BIGINT NOT NULL CHECK(typeof(decided_ms)='integer' AND decided_ms>0),CHECK(maker_id<>reviewer_id),
 PRIMARY KEY(org_id,project_id,rule_id,version),UNIQUE(org_id,reviewer_id,request_id),
 FOREIGN KEY(org_id,project_id,rule_id,version,maker_id) REFERENCES delivery_price_terms(org_id,project_id,rule_id,version,maker_id) ON UPDATE RESTRICT ON DELETE RESTRICT,FOREIGN KEY(org_id,reviewer_id) REFERENCES app_user(org_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE TABLE delivery_order_source (
 org_id TEXT NOT NULL,project_id TEXT NOT NULL,source_kind TEXT NOT NULL CHECK(source_kind IN('INTERNAL_PROXY','SMART_TEXT')),
 source_object_id TEXT NOT NULL CHECK(length(source_object_id)=36 AND substr(source_object_id,9,1)='-' AND substr(source_object_id,14,1)='-' AND substr(source_object_id,19,1)='-' AND substr(source_object_id,24,1)='-' AND length(replace(source_object_id,'-',''))=32 AND replace(source_object_id,'-','') NOT GLOB '*[^0-9a-f]*' AND instr(source_object_id,char(0))=0),source_version BIGINT NOT NULL CHECK(typeof(source_version)='integer' AND source_version>0),
 header_id TEXT NOT NULL,actor_id TEXT NOT NULL,warehouse_id TEXT NOT NULL,customer_id TEXT NOT NULL,
 fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64 AND fingerprint NOT GLOB '*[^0-9a-f]*' AND instr(fingerprint,char(0))=0),created_ms BIGINT NOT NULL CHECK(typeof(created_ms)='integer' AND created_ms>0),
 PRIMARY KEY(org_id,project_id,source_kind,source_object_id,source_version),UNIQUE(org_id,project_id,source_kind,source_object_id,source_version,header_id),UNIQUE(org_id,project_id,header_id),
 FOREIGN KEY(org_id,project_id,header_id) REFERENCES sales_order(org_id,project_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT,FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT,
 FOREIGN KEY(org_id,project_id,warehouse_id) REFERENCES project_warehouse(org_id,project_id,warehouse_id) ON UPDATE RESTRICT ON DELETE RESTRICT,FOREIGN KEY(org_id,project_id,customer_id) REFERENCES project_customer(org_id,project_id,customer_id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE TRIGGER delivery_price_terms_no_update BEFORE UPDATE ON delivery_price_terms BEGIN SELECT RAISE(ABORT,'immutable history'); END;
CREATE TRIGGER delivery_price_terms_no_delete BEFORE DELETE ON delivery_price_terms BEGIN SELECT RAISE(ABORT,'immutable history'); END;
CREATE TRIGGER delivery_price_decision_no_update BEFORE UPDATE ON delivery_price_decision BEGIN SELECT RAISE(ABORT,'immutable history'); END;
CREATE TRIGGER delivery_price_decision_no_delete BEFORE DELETE ON delivery_price_decision BEGIN SELECT RAISE(ABORT,'immutable history'); END;
CREATE TRIGGER delivery_order_source_no_update BEFORE UPDATE ON delivery_order_source BEGIN SELECT RAISE(ABORT,'immutable history'); END;
CREATE TRIGGER delivery_order_source_no_delete BEFORE DELETE ON delivery_order_source BEGIN SELECT RAISE(ABORT,'immutable history'); END;
CREATE TABLE ds_sale_identity_024 (
 id TEXT PRIMARY KEY NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
 org_id TEXT NOT NULL, project_id TEXT NOT NULL, doc_type TEXT NOT NULL CHECK(doc_type='SALES_ORDER'),
 source TEXT NOT NULL CHECK(source IN ('MANUAL','INTERNAL_PROXY','SMART_TEXT')), channel TEXT NOT NULL CHECK(channel IN ('WEB','MINI')),
 maker_id TEXT NOT NULL, initial_header_version INTEGER NOT NULL CHECK(initial_header_version=1),
 source_object_id TEXT, source_version BIGINT,
 CHECK((source='MANUAL' AND source_object_id IS NULL AND source_version IS NULL) OR
       (source<>'MANUAL' AND source_object_id IS NOT NULL AND typeof(source_version)='integer' AND source_version>0)),
 FOREIGN KEY(org_id,project_id,source,source_object_id,source_version,id)
 REFERENCES delivery_order_source(org_id,project_id,source_kind,source_object_id,source_version,header_id) DEFERRABLE INITIALLY DEFERRED,
 UNIQUE(org_id,project_id,id),
 FOREIGN KEY(org_id,project_id) REFERENCES project_profile(org_id,project_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(org_id,project_id,id,doc_type,maker_id) REFERENCES doc_header(org_id,project_id,id,doc_type,maker_id) DEFERRABLE INITIALLY DEFERRED,
 FOREIGN KEY(org_id,project_id,id,initial_header_version) REFERENCES sales_order_event(org_id,project_id,header_id,header_version) DEFERRABLE INITIALLY DEFERRED
);
INSERT INTO ds_sale_identity_024(id,org_id,project_id,doc_type,source,channel,maker_id,initial_header_version)
 SELECT id,org_id,project_id,doc_type,source,channel,maker_id,initial_header_version FROM sales_order;
DROP TABLE sales_order;
ALTER TABLE ds_sale_identity_024 RENAME TO sales_order;
CREATE INDEX so_company_project_idx ON sales_order(org_id,project_id,id);
CREATE TRIGGER so_identity_insert BEFORE INSERT ON sales_order WHEN EXISTS(SELECT 1 FROM doc_header h WHERE h.id=NEW.id) OR NOT EXISTS(SELECT 1 FROM project_profile p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.kind ='BUSINESS' AND p.status='ACTIVE') OR NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='SALESPERSON'
       JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='sales.create'
       JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id WHERE u.org_id=NEW.org_id AND u.id=NEW.maker_id AND u.enabled=1) OR EXISTS(SELECT 1 FROM sales_order p WHERE p.id=NEW.id)
BEGIN SELECT RAISE(ABORT,'Invalid sales plan invariant'); END;
CREATE TRIGGER so_immutable_sales_order_update BEFORE UPDATE ON sales_order WHEN TRUE
BEGIN SELECT RAISE(ABORT,'Invalid sales plan invariant'); END;
CREATE TRIGGER so_immutable_sales_order_delete BEFORE DELETE ON sales_order WHEN TRUE
BEGIN SELECT RAISE(ABORT,'Invalid sales plan invariant'); END;
INSERT INTO ds_schema_guard_024 SELECT count(*) FROM sqlite_schema WHERE tbl_name='sales_order_revision' AND type IN('index','trigger') AND sql IS NOT NULL AND name NOT IN('so_revision_seal','so_immutable_sales_order_revision_update','so_immutable_sales_order_revision_delete','so_no_replace_sales_order_revision');
CREATE TABLE ds_sale_revision_024 (
 org_id TEXT NOT NULL, project_id TEXT NOT NULL, header_id TEXT NOT NULL, content_version INTEGER NOT NULL CHECK(typeof(content_version)='integer' AND content_version>=1 AND content_version<=2147483647),
 created_header_version INTEGER NOT NULL CHECK(typeof(created_header_version)='integer' AND created_header_version>=1 AND created_header_version<=2147483647),
 creation_operation TEXT NOT NULL CHECK((content_version=1 AND created_header_version=1 AND creation_operation='CREATED') OR (content_version>1 AND created_header_version>=content_version AND creation_operation='REVISED')),
 project_kind TEXT NOT NULL CHECK(project_kind ='BUSINESS'), project_name TEXT NOT NULL CHECK(length(project_name) BETWEEN 1 AND 120 AND trim(project_name)=project_name AND instr(project_name,char(0))=0 AND instr(project_name,char(1))=0 AND instr(project_name,char(2))=0 AND instr(project_name,char(3))=0 AND instr(project_name,char(4))=0 AND instr(project_name,char(5))=0 AND instr(project_name,char(6))=0 AND instr(project_name,char(7))=0 AND instr(project_name,char(8))=0 AND instr(project_name,char(9))=0 AND instr(project_name,char(10))=0 AND instr(project_name,char(11))=0 AND instr(project_name,char(12))=0 AND instr(project_name,char(13))=0 AND instr(project_name,char(14))=0 AND instr(project_name,char(15))=0 AND instr(project_name,char(16))=0 AND instr(project_name,char(17))=0 AND instr(project_name,char(18))=0 AND instr(project_name,char(19))=0 AND instr(project_name,char(20))=0 AND instr(project_name,char(21))=0 AND instr(project_name,char(22))=0 AND instr(project_name,char(23))=0 AND instr(project_name,char(24))=0 AND instr(project_name,char(25))=0 AND instr(project_name,char(26))=0 AND instr(project_name,char(27))=0 AND instr(project_name,char(28))=0 AND instr(project_name,char(29))=0 AND instr(project_name,char(30))=0 AND instr(project_name,char(31))=0 AND instr(project_name,char(127))=0), project_version BIGINT NOT NULL CHECK(typeof(project_version)='integer' AND project_version>=1),
 customer_id TEXT NOT NULL, customer_name TEXT NOT NULL CHECK(length(customer_name) BETWEEN 1 AND 120 AND trim(customer_name)=customer_name AND instr(customer_name,char(0))=0 AND instr(customer_name,char(1))=0 AND instr(customer_name,char(2))=0 AND instr(customer_name,char(3))=0 AND instr(customer_name,char(4))=0 AND instr(customer_name,char(5))=0 AND instr(customer_name,char(6))=0 AND instr(customer_name,char(7))=0 AND instr(customer_name,char(8))=0 AND instr(customer_name,char(9))=0 AND instr(customer_name,char(10))=0 AND instr(customer_name,char(11))=0 AND instr(customer_name,char(12))=0 AND instr(customer_name,char(13))=0 AND instr(customer_name,char(14))=0 AND instr(customer_name,char(15))=0 AND instr(customer_name,char(16))=0 AND instr(customer_name,char(17))=0 AND instr(customer_name,char(18))=0 AND instr(customer_name,char(19))=0 AND instr(customer_name,char(20))=0 AND instr(customer_name,char(21))=0 AND instr(customer_name,char(22))=0 AND instr(customer_name,char(23))=0 AND instr(customer_name,char(24))=0 AND instr(customer_name,char(25))=0 AND instr(customer_name,char(26))=0 AND instr(customer_name,char(27))=0 AND instr(customer_name,char(28))=0 AND instr(customer_name,char(29))=0 AND instr(customer_name,char(30))=0 AND instr(customer_name,char(31))=0 AND instr(customer_name,char(127))=0), customer_version BIGINT NOT NULL CHECK(typeof(customer_version)='integer' AND customer_version>=1), customer_link_version BIGINT NOT NULL CHECK(typeof(customer_link_version)='integer' AND customer_link_version>=1),
 warehouse_id TEXT NOT NULL, warehouse_name TEXT NOT NULL CHECK(length(warehouse_name) BETWEEN 1 AND 120 AND trim(warehouse_name)=warehouse_name AND instr(warehouse_name,char(0))=0 AND instr(warehouse_name,char(1))=0 AND instr(warehouse_name,char(2))=0 AND instr(warehouse_name,char(3))=0 AND instr(warehouse_name,char(4))=0 AND instr(warehouse_name,char(5))=0 AND instr(warehouse_name,char(6))=0 AND instr(warehouse_name,char(7))=0 AND instr(warehouse_name,char(8))=0 AND instr(warehouse_name,char(9))=0 AND instr(warehouse_name,char(10))=0 AND instr(warehouse_name,char(11))=0 AND instr(warehouse_name,char(12))=0 AND instr(warehouse_name,char(13))=0 AND instr(warehouse_name,char(14))=0 AND instr(warehouse_name,char(15))=0 AND instr(warehouse_name,char(16))=0 AND instr(warehouse_name,char(17))=0 AND instr(warehouse_name,char(18))=0 AND instr(warehouse_name,char(19))=0 AND instr(warehouse_name,char(20))=0 AND instr(warehouse_name,char(21))=0 AND instr(warehouse_name,char(22))=0 AND instr(warehouse_name,char(23))=0 AND instr(warehouse_name,char(24))=0 AND instr(warehouse_name,char(25))=0 AND instr(warehouse_name,char(26))=0 AND instr(warehouse_name,char(27))=0 AND instr(warehouse_name,char(28))=0 AND instr(warehouse_name,char(29))=0 AND instr(warehouse_name,char(30))=0 AND instr(warehouse_name,char(31))=0 AND instr(warehouse_name,char(127))=0), warehouse_version BIGINT NOT NULL CHECK(typeof(warehouse_version)='integer' AND warehouse_version>=1), warehouse_link_version BIGINT NOT NULL CHECK(typeof(warehouse_link_version)='integer' AND warehouse_link_version>=1),
 basis_reference TEXT NOT NULL CHECK((length(basis_reference)=18 AND instr(basis_reference,char(0))=0 AND basis_reference GLOB 'SO-MAN-20[0-9][0-9]-[0-9][0-9][0-9][0-9][0-9][0-9]' AND substr(basis_reference,-6)<>'000000') OR (length(basis_reference)=43 AND substr(basis_reference,1,7)='SO-SRC-' AND instr(basis_reference,char(0))=0)),
 planned_delivery_date TEXT NOT NULL CHECK(length(planned_delivery_date)=10 AND planned_delivery_date>='0001-01-01' AND planned_delivery_date<='9999-12-31' AND date(planned_delivery_date,'+0 days') IS NOT NULL AND date(planned_delivery_date,'+0 days')=planned_delivery_date),
 line_count INTEGER NOT NULL CHECK(typeof(line_count)='integer' AND line_count>=1 AND line_count<=200), gross_cents BIGINT NOT NULL CHECK(typeof(gross_cents)='integer' AND gross_cents>=1), net_cents BIGINT NOT NULL CHECK(typeof(net_cents)='integer' AND net_cents>=0), tax_cents BIGINT NOT NULL CHECK(typeof(tax_cents)='integer' AND tax_cents>=0),
 CHECK(net_cents<=gross_cents AND tax_cents=gross_cents-net_cents),
 PRIMARY KEY(org_id,project_id,header_id,content_version), UNIQUE(org_id,project_id,header_id,content_version,customer_id), UNIQUE(org_id,project_id,header_id,created_header_version),
 FOREIGN KEY(org_id,project_id,header_id) REFERENCES sales_order(org_id,project_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(org_id,project_id,customer_id) REFERENCES project_customer(org_id,project_id,customer_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(org_id,project_id,warehouse_id) REFERENCES project_warehouse(org_id,project_id,warehouse_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(org_id,project_id,header_id,created_header_version,content_version,creation_operation) REFERENCES sales_order_event(org_id,project_id,header_id,header_version,content_version,operation) DEFERRABLE INITIALLY DEFERRED
);
INSERT INTO ds_sale_revision_024 SELECT * FROM sales_order_revision;
DROP TABLE sales_order_revision;
ALTER TABLE ds_sale_revision_024 RENAME TO sales_order_revision;
CREATE TRIGGER so_revision_seal BEFORE INSERT ON sales_order_revision WHEN NOT EXISTS(SELECT 1 FROM doc_header h JOIN sales_order p ON p.id=h.id AND p.org_id=h.org_id AND p.project_id=h.project_id WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.id=NEW.header_id AND h.status='DRAFT' AND ((NEW.content_version=1 AND h.version=1 AND NEW.created_header_version=1) OR (NEW.content_version>1 AND NEW.created_header_version=h.version+1)))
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
   OR EXISTS(SELECT 1 FROM sales_order_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.customer_id<>NEW.customer_id)
BEGIN SELECT RAISE(ABORT,'Invalid sales plan invariant'); END;
CREATE TRIGGER so_immutable_sales_order_revision_update BEFORE UPDATE ON sales_order_revision WHEN TRUE
BEGIN SELECT RAISE(ABORT,'Invalid sales plan invariant'); END;
CREATE TRIGGER so_immutable_sales_order_revision_delete BEFORE DELETE ON sales_order_revision WHEN TRUE
BEGIN SELECT RAISE(ABORT,'Invalid sales plan invariant'); END;
CREATE TRIGGER so_no_replace_sales_order_revision BEFORE INSERT ON sales_order_revision WHEN EXISTS(SELECT 1 FROM sales_order_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id AND (r.content_version=NEW.content_version OR r.created_header_version=NEW.created_header_version))
BEGIN SELECT RAISE(ABORT,'Invalid sales plan invariant'); END;
CREATE TRIGGER ds_source_terms_024 BEFORE INSERT ON sales_order_revision WHEN NOT EXISTS(
 SELECT 1 FROM sales_order o WHERE o.org_id=NEW.org_id AND o.project_id=NEW.project_id AND o.id=NEW.header_id
 AND ((o.source='MANUAL' AND NEW.basis_reference LIKE 'SO-MAN-%') OR (o.source<>'MANUAL' AND NEW.basis_reference='SO-SRC-'||o.source_object_id)))
 BEGIN SELECT RAISE(ABORT,'incorrect order terms source'); END;
CREATE TRIGGER ds_smart_not_installed BEFORE INSERT ON sales_order WHEN NEW.source='SMART_TEXT'
 BEGIN SELECT RAISE(ABORT,'text intake not installed'); END;
CREATE TRIGGER ds_binding_024 BEFORE INSERT ON delivery_order_source WHEN NOT EXISTS(
 SELECT 1 FROM sales_order s JOIN sales_order_revision r ON r.org_id=s.org_id AND r.project_id=s.project_id AND r.header_id=s.id AND r.content_version=1
 WHERE s.id=NEW.header_id AND s.org_id=NEW.org_id AND s.project_id=NEW.project_id AND s.source=NEW.source_kind
 AND s.source_object_id=NEW.source_object_id AND s.source_version=NEW.source_version AND s.maker_id=NEW.actor_id
 AND r.warehouse_id=NEW.warehouse_id AND r.customer_id=NEW.customer_id)
 BEGIN SELECT RAISE(ABORT,'source scope mismatch'); END;
INSERT INTO ds_schema_guard_024 SELECT count(*) FROM sqlite_schema WHERE tbl_name='feature_flag_request' AND type IN('trigger','index') AND sql IS NOT NULL AND name NOT IN('fc_request_insert','fc_f_request_no_update','fc_f_request_no_delete');
CREATE TABLE ds_feature_flag_request_024 (
 id TEXT NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
 org_id TEXT NOT NULL,
 feature_key TEXT NOT NULL,
 expected_version BIGINT NOT NULL CHECK(typeof(expected_version)='integer'),
 state TEXT NOT NULL,
 maker_id TEXT NOT NULL,
 created_ms BIGINT NOT NULL CHECK(typeof(created_ms)='integer'),
 role_count INTEGER NOT NULL CHECK(typeof(role_count)='integer'),
 request_operation TEXT NOT NULL,
 event_id TEXT NOT NULL CHECK(length(event_id)=36 AND substr(event_id,9,1)='-' AND substr(event_id,14,1)='-' AND substr(event_id,19,1)='-' AND substr(event_id,24,1)='-' AND length(replace(event_id,'-',''))=32 AND replace(event_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 CONSTRAINT fc_f_request_pk PRIMARY KEY(id),
 CONSTRAINT fc_req_scope_uk UNIQUE(org_id,feature_key,id),
 CONSTRAINT fc_req_maker_uk UNIQUE(org_id,feature_key,id,expected_version,maker_id),
 CHECK(state='DISABLED' OR (state='ENABLED' AND feature_key IN('delivery.prices','delivery.orders','smart.aiIntake'))),
 CHECK(request_operation='REQUESTED'),
 CHECK(role_count BETWEEN 0 AND 6),
 CHECK(expected_version BETWEEN 0 AND 9223372036854775806),
 CHECK(created_ms BETWEEN 0 AND 8640000000000000),
 CONSTRAINT fc_req_org_fk FOREIGN KEY(org_id) REFERENCES organization(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT fc_req_catalog_fk FOREIGN KEY(feature_key) REFERENCES feature_catalog(key) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT fc_req_maker_fk FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT fc_req_event_fk FOREIGN KEY(org_id,feature_key,id,maker_id,request_operation,event_id) REFERENCES feature_config_event(org_id,feature_key,request_id,actor_id,operation,id) DEFERRABLE INITIALLY DEFERRED
);
INSERT INTO ds_feature_flag_request_024 SELECT * FROM feature_flag_request;
DROP TABLE feature_flag_request;
ALTER TABLE ds_feature_flag_request_024 RENAME TO feature_flag_request;
CREATE TRIGGER fc_request_insert BEFORE INSERT ON feature_flag_request WHEN EXISTS(SELECT 1 FROM feature_flag_request x WHERE x.id=NEW.id) OR EXISTS(SELECT 1 FROM feature_flag_request x WHERE x.org_id=NEW.org_id AND x.feature_key=NEW.feature_key AND x.id=NEW.id) OR EXISTS(SELECT 1 FROM feature_flag_request x WHERE x.org_id=NEW.org_id AND x.feature_key=NEW.feature_key AND x.id=NEW.id AND x.expected_version=NEW.expected_version AND x.maker_id=NEW.maker_id) OR NOT (EXISTS(SELECT 1 FROM feature_catalog WHERE key=NEW.feature_key AND status='NOT_IMPLEMENTED')) OR NOT (EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='OWNER' JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='feature.config.request' WHERE u.org_id=NEW.org_id AND u.id=NEW.maker_id AND u.enabled=1)) OR NEW.expected_version<>(SELECT COALESCE(MAX(version),0) FROM feature_flag WHERE org_id=NEW.org_id AND feature_key=NEW.feature_key) OR (SELECT COUNT(*) FROM feature_flag_request_role WHERE org_id=NEW.org_id AND feature_key=NEW.feature_key AND request_id=NEW.id)<>NEW.role_count OR (NEW.expected_version>0 AND (SELECT v.state FROM feature_flag h JOIN feature_flag_revision v ON v.org_id=h.org_id AND v.feature_key=h.feature_key AND v.version=h.version WHERE h.org_id=NEW.org_id AND h.feature_key=NEW.feature_key)=NEW.state AND ((SELECT COUNT(*) FROM (SELECT previous_role.role_code FROM feature_flag h JOIN feature_flag_revision v ON v.org_id=h.org_id AND v.feature_key=h.feature_key AND v.version=h.version JOIN feature_flag_request_role previous_role ON previous_role.org_id=v.org_id AND previous_role.feature_key=v.feature_key AND previous_role.request_id=v.request_id WHERE h.org_id=NEW.org_id AND h.feature_key=NEW.feature_key) p)=NEW.role_count AND NOT EXISTS(SELECT r.role_code FROM feature_flag_request_role r WHERE r.org_id=NEW.org_id AND r.feature_key=NEW.feature_key AND r.request_id=NEW.id EXCEPT SELECT previous_role.role_code FROM feature_flag h JOIN feature_flag_revision v ON v.org_id=h.org_id AND v.feature_key=h.feature_key AND v.version=h.version JOIN feature_flag_request_role previous_role ON previous_role.org_id=v.org_id AND previous_role.feature_key=v.feature_key AND previous_role.request_id=v.request_id WHERE h.org_id=NEW.org_id AND h.feature_key=NEW.feature_key))) BEGIN SELECT RAISE(ABORT,'Invalid feature configuration invariant'); END;
CREATE TRIGGER fc_f_request_no_update BEFORE UPDATE ON feature_flag_request WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid feature configuration invariant'); END;
CREATE TRIGGER fc_f_request_no_delete BEFORE DELETE ON feature_flag_request WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid feature configuration invariant'); END;
CREATE TRIGGER ds_feature_flag_request_smart_hold BEFORE INSERT ON feature_flag_request WHEN NEW.feature_key='smart.aiIntake' AND NEW.state='ENABLED' BEGIN SELECT RAISE(ABORT,'text module not installed'); END;
INSERT INTO ds_schema_guard_024 SELECT count(*) FROM sqlite_schema WHERE tbl_name='feature_flag_revision' AND type IN('trigger','index') AND sql IS NOT NULL AND name NOT IN('fc_revision_insert','fc_advance','fc_f_revision_no_update','fc_f_revision_no_delete');
CREATE TABLE ds_feature_flag_revision_024 (
 org_id TEXT NOT NULL,
 feature_key TEXT NOT NULL,
 version BIGINT NOT NULL CHECK(typeof(version)='integer'),
 request_id TEXT NOT NULL CHECK(length(request_id)=36 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 decision_id TEXT NOT NULL CHECK(length(decision_id)=36 AND substr(decision_id,9,1)='-' AND substr(decision_id,14,1)='-' AND substr(decision_id,19,1)='-' AND substr(decision_id,24,1)='-' AND length(replace(decision_id,'-',''))=32 AND replace(decision_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 state TEXT NOT NULL,
 CONSTRAINT fc_f_revision_pk PRIMARY KEY(org_id,feature_key,version),
 CONSTRAINT fc_rev_dec_uk UNIQUE(org_id,feature_key,version,request_id,decision_id),
 CHECK(state='DISABLED' OR (state='ENABLED' AND feature_key IN('delivery.prices','delivery.orders','smart.aiIntake'))),
 CHECK(version>=1),
 CONSTRAINT fc_rev_dec_fk FOREIGN KEY(org_id,feature_key,request_id,decision_id,version) REFERENCES feature_flag_decision(org_id,feature_key,request_id,id,result_version) ON DELETE RESTRICT ON UPDATE RESTRICT
);
INSERT INTO ds_feature_flag_revision_024 SELECT * FROM feature_flag_revision;
DROP TABLE feature_flag_revision;
ALTER TABLE ds_feature_flag_revision_024 RENAME TO feature_flag_revision;
CREATE TRIGGER fc_revision_insert BEFORE INSERT ON feature_flag_revision WHEN EXISTS(SELECT 1 FROM feature_flag_revision x WHERE x.org_id=NEW.org_id AND x.feature_key=NEW.feature_key AND x.version=NEW.version) OR EXISTS(SELECT 1 FROM feature_flag_revision x WHERE x.org_id=NEW.org_id AND x.feature_key=NEW.feature_key AND x.version=NEW.version AND x.request_id=NEW.request_id AND x.decision_id=NEW.decision_id) OR (SELECT COALESCE(MAX(version),0) FROM feature_flag WHERE org_id=NEW.org_id AND feature_key=NEW.feature_key)>=9223372036854775807 OR NEW.version<>(SELECT COALESCE(MAX(version),0) FROM feature_flag WHERE org_id=NEW.org_id AND feature_key=NEW.feature_key)+1 OR NOT EXISTS(SELECT 1 FROM feature_flag_decision d WHERE d.org_id=NEW.org_id AND d.feature_key=NEW.feature_key AND d.request_id=NEW.request_id AND d.id=NEW.decision_id AND d.operation='APPROVED' AND d.result_version=NEW.version) BEGIN SELECT RAISE(ABORT,'Invalid feature configuration invariant'); END;
CREATE TRIGGER fc_advance AFTER INSERT ON feature_flag_revision BEGIN UPDATE feature_flag SET version=NEW.version WHERE org_id=NEW.org_id AND feature_key=NEW.feature_key; INSERT INTO feature_flag(org_id,feature_key,version) SELECT NEW.org_id,NEW.feature_key,NEW.version WHERE NOT EXISTS(SELECT 1 FROM feature_flag WHERE org_id=NEW.org_id AND feature_key=NEW.feature_key); END;
CREATE TRIGGER fc_f_revision_no_update BEFORE UPDATE ON feature_flag_revision WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid feature configuration invariant'); END;
CREATE TRIGGER fc_f_revision_no_delete BEFORE DELETE ON feature_flag_revision WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid feature configuration invariant'); END;
CREATE TRIGGER ds_feature_flag_revision_smart_hold BEFORE INSERT ON feature_flag_revision WHEN NEW.feature_key='smart.aiIntake' AND NEW.state='ENABLED' BEGIN SELECT RAISE(ABORT,'text module not installed'); END;
CREATE TRIGGER ds_feature_state_match_024 BEFORE INSERT ON feature_flag_revision WHEN NOT EXISTS(SELECT 1 FROM feature_flag_request r WHERE r.org_id=NEW.org_id AND r.feature_key=NEW.feature_key AND r.id=NEW.request_id AND r.state=NEW.state) BEGIN SELECT RAISE(ABORT,'unapproved state'); END;
CREATE TABLE delivery_proxy_intent (
 org_id TEXT NOT NULL,project_id TEXT NOT NULL,id TEXT NOT NULL,actor_id TEXT NOT NULL,warehouse_id TEXT NOT NULL,customer_id TEXT NOT NULL,
 request_id TEXT NOT NULL,proposal_json TEXT NOT NULL,plan_digest TEXT NOT NULL,created_ms BIGINT NOT NULL,
 PRIMARY KEY(org_id,project_id,id),UNIQUE(org_id,project_id,actor_id,request_id),CHECK(length(proposal_json) BETWEEN 2 AND 150000),CHECK(length(plan_digest)=64),
 FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id),FOREIGN KEY(org_id,project_id,warehouse_id) REFERENCES project_warehouse(org_id,project_id,warehouse_id),
 FOREIGN KEY(org_id,project_id,customer_id) REFERENCES project_customer(org_id,project_id,customer_id)
);
CREATE TABLE delivery_order_line_price (
 org_id TEXT NOT NULL,project_id TEXT NOT NULL,header_id TEXT NOT NULL,content_version INTEGER NOT NULL CHECK(content_version=1),line_id TEXT NOT NULL,
 line_ref TEXT NOT NULL,rule_id TEXT NOT NULL,rule_version BIGINT NOT NULL,
 PRIMARY KEY(org_id,project_id,header_id,line_id),UNIQUE(org_id,project_id,header_id,line_ref),
 FOREIGN KEY(org_id,project_id,header_id,content_version,line_id) REFERENCES sales_order_revision_line(org_id,project_id,header_id,content_version,line_id),
 FOREIGN KEY(org_id,project_id,rule_id,rule_version) REFERENCES delivery_price_decision(org_id,project_id,rule_id,version),
 FOREIGN KEY(org_id,project_id,header_id) REFERENCES delivery_order_source(org_id,project_id,header_id)
);
CREATE TRIGGER ds_delivery_proxy_intent_update BEFORE UPDATE ON delivery_proxy_intent BEGIN SELECT RAISE(ABORT,'immutable history'); END;
CREATE TRIGGER ds_delivery_proxy_intent_delete BEFORE DELETE ON delivery_proxy_intent BEGIN SELECT RAISE(ABORT,'immutable history'); END;
CREATE TRIGGER ds_delivery_order_line_price_update BEFORE UPDATE ON delivery_order_line_price BEGIN SELECT RAISE(ABORT,'immutable history'); END;
CREATE TRIGGER ds_delivery_order_line_price_delete BEFORE DELETE ON delivery_order_line_price BEGIN SELECT RAISE(ABORT,'immutable history'); END;
CREATE TRIGGER ds_proxy_source_024 BEFORE INSERT ON delivery_order_source WHEN NEW.source_kind='INTERNAL_PROXY' AND NOT EXISTS(SELECT 1 FROM delivery_proxy_intent i WHERE i.org_id=NEW.org_id AND i.project_id=NEW.project_id AND i.id=NEW.source_object_id
 AND i.actor_id=NEW.actor_id AND i.warehouse_id=NEW.warehouse_id AND i.customer_id=NEW.customer_id AND i.plan_digest=NEW.fingerprint AND NEW.source_version=1) BEGIN SELECT RAISE(ABORT,'invalid proxy source'); END;
CREATE TRIGGER ds_line_price_024 BEFORE INSERT ON delivery_order_line_price WHEN NOT EXISTS(SELECT 1 FROM delivery_price_decision d JOIN delivery_price_terms t ON t.org_id=d.org_id AND t.project_id=d.project_id AND t.rule_id=d.rule_id AND t.version=d.version
 JOIN sales_order_revision_line l ON l.org_id=t.org_id AND l.project_id=t.project_id AND l.sku_id=t.sku_id AND l.base_unit_id=t.base_unit_id AND l.base_unit_version=t.base_unit_version
 WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.rule_id=NEW.rule_id AND d.version=NEW.rule_version AND d.decision='APPROVED' AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id) BEGIN SELECT RAISE(ABORT,'invalid quoted terms'); END;
CREATE TABLE delivery_price_end_request (
 org_id TEXT NOT NULL,project_id TEXT NOT NULL,id TEXT NOT NULL,rule_id TEXT NOT NULL,rule_version BIGINT NOT NULL,until_exclusive TEXT NOT NULL,
 maker_id TEXT NOT NULL,idem_id TEXT NOT NULL,created_ms BIGINT NOT NULL,PRIMARY KEY(org_id,project_id,id),UNIQUE(org_id,project_id,id,maker_id),UNIQUE(org_id,project_id,maker_id,idem_id),
 FOREIGN KEY(org_id,project_id,rule_id,rule_version) REFERENCES delivery_price_decision(org_id,project_id,rule_id,version),FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id)
);
CREATE INDEX delivery_price_end_lookup ON delivery_price_end_request(org_id,project_id,rule_id,rule_version);
CREATE TABLE delivery_price_end_decision (
 org_id TEXT NOT NULL,project_id TEXT NOT NULL,request_id TEXT NOT NULL,maker_id TEXT NOT NULL,reviewer_id TEXT NOT NULL,idem_id TEXT NOT NULL,decision TEXT NOT NULL CHECK(decision IN('APPROVED','REJECTED')),decided_ms BIGINT NOT NULL,
 CHECK(maker_id<>reviewer_id),PRIMARY KEY(org_id,project_id,request_id),UNIQUE(org_id,project_id,reviewer_id,idem_id),
 FOREIGN KEY(org_id,project_id,request_id,maker_id) REFERENCES delivery_price_end_request(org_id,project_id,id,maker_id),FOREIGN KEY(org_id,reviewer_id) REFERENCES app_user(org_id,id)
);
CREATE TRIGGER ds_delivery_price_end_request_no_update BEFORE UPDATE ON delivery_price_end_request BEGIN SELECT RAISE(ABORT,'immutable price history'); END;
CREATE TRIGGER ds_delivery_price_end_request_no_delete BEFORE DELETE ON delivery_price_end_request BEGIN SELECT RAISE(ABORT,'immutable price history'); END;
CREATE TRIGGER ds_delivery_price_end_decision_no_update BEFORE UPDATE ON delivery_price_end_decision BEGIN SELECT RAISE(ABORT,'immutable price history'); END;
CREATE TRIGGER ds_delivery_price_end_decision_no_delete BEFORE DELETE ON delivery_price_end_decision BEGIN SELECT RAISE(ABORT,'immutable price history'); END;
INSERT INTO ds_schema_guard_024 SELECT count(*) FROM pragma_foreign_key_check;
DROP TABLE ds_schema_guard_024;
COMMIT;
PRAGMA legacy_alter_table=OFF;
PRAGMA foreign_keys=ON;
