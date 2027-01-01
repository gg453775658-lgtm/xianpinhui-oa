-- OA-015 core: physical dispatch and goods in transit only. No receivable, revenue or cash.

BEGIN;

CREATE TABLE stock_dispatch (
  id TEXT NOT NULL CHECK(length(id)=36 AND instr(id,char(0))=0 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
  org_id TEXT NOT NULL CHECK(length(org_id)=36 AND instr(org_id,char(0))=0 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*'),
  project_id TEXT NOT NULL CHECK(length(project_id)=36 AND instr(project_id,char(0))=0 AND substr(project_id,9,1)='-' AND substr(project_id,14,1)='-' AND substr(project_id,19,1)='-' AND substr(project_id,24,1)='-' AND length(replace(project_id,'-',''))=32 AND replace(project_id,'-','') NOT GLOB '*[^0-9a-f]*'),
  warehouse_id TEXT NOT NULL CHECK(length(warehouse_id)=36 AND instr(warehouse_id,char(0))=0 AND substr(warehouse_id,9,1)='-' AND substr(warehouse_id,14,1)='-' AND substr(warehouse_id,19,1)='-' AND substr(warehouse_id,24,1)='-' AND length(replace(warehouse_id,'-',''))=32 AND replace(warehouse_id,'-','') NOT GLOB '*[^0-9a-f]*'),
  reservation_id TEXT NOT NULL CHECK(length(reservation_id)=36 AND instr(reservation_id,char(0))=0 AND substr(reservation_id,9,1)='-' AND substr(reservation_id,14,1)='-' AND substr(reservation_id,19,1)='-' AND substr(reservation_id,24,1)='-' AND length(replace(reservation_id,'-',''))=32 AND replace(reservation_id,'-','') NOT GLOB '*[^0-9a-f]*'),
  sku_id TEXT NOT NULL CHECK(length(sku_id)=36 AND instr(sku_id,char(0))=0 AND substr(sku_id,9,1)='-' AND substr(sku_id,14,1)='-' AND substr(sku_id,19,1)='-' AND substr(sku_id,24,1)='-' AND length(replace(sku_id,'-',''))=32 AND replace(sku_id,'-','') NOT GLOB '*[^0-9a-f]*'),
  version BIGINT NOT NULL CHECK(typeof(version)='integer' AND version>=1),
  source_line_id TEXT NOT NULL CHECK(length(source_line_id)=36 AND instr(source_line_id,char(0))=0 AND substr(source_line_id,9,1)='-' AND substr(source_line_id,14,1)='-' AND substr(source_line_id,19,1)='-' AND substr(source_line_id,24,1)='-' AND length(replace(source_line_id,'-',''))=32 AND replace(source_line_id,'-','') NOT GLOB '*[^0-9a-f]*'),
  posting_id TEXT NOT NULL CHECK(length(posting_id)=36 AND instr(posting_id,char(0))=0 AND substr(posting_id,9,1)='-' AND substr(posting_id,14,1)='-' AND substr(posting_id,19,1)='-' AND substr(posting_id,24,1)='-' AND length(replace(posting_id,'-',''))=32 AND replace(posting_id,'-','') NOT GLOB '*[^0-9a-f]*'),
  actor_id TEXT NOT NULL CHECK(length(actor_id)=36 AND instr(actor_id,char(0))=0 AND substr(actor_id,9,1)='-' AND substr(actor_id,14,1)='-' AND substr(actor_id,19,1)='-' AND substr(actor_id,24,1)='-' AND length(replace(actor_id,'-',''))=32 AND replace(actor_id,'-','') NOT GLOB '*[^0-9a-f]*'),
  qty_e3 BIGINT NOT NULL CHECK(typeof(qty_e3)='integer' AND qty_e3>=1),
  cost_cents BIGINT NOT NULL CHECK(typeof(cost_cents)='integer' AND cost_cents>=0),
  planned_day TEXT NOT NULL,
  business_day TEXT NOT NULL,
  occurred_ms BIGINT NOT NULL CHECK(typeof(occurred_ms)='integer' AND occurred_ms>=1),
  trace TEXT NOT NULL CHECK(length(trace)=36 AND instr(trace,char(0))=0 AND substr(trace,9,1)='-' AND substr(trace,14,1)='-' AND substr(trace,19,1)='-' AND substr(trace,24,1)='-' AND length(replace(trace,'-',''))=32 AND replace(trace,'-','') NOT GLOB '*[^0-9a-f]*'),
  request_hash TEXT NOT NULL,
  PRIMARY KEY(id),
  CONSTRAINT s18_stock_dispatch_1 UNIQUE(posting_id),
  CONSTRAINT s18_stock_dispatch_2 UNIQUE(source_line_id),
  CONSTRAINT s18_stock_dispatch_3 UNIQUE(trace),
  CONSTRAINT s18_stock_dispatch_4 UNIQUE(reservation_id,version),
  FOREIGN KEY(id) REFERENCES doc_header(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY(org_id,project_id,source_line_id) REFERENCES doc_line(org_id,project_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY(org_id,project_id,warehouse_id,reservation_id) REFERENCES stock_reservation_request(org_id,project_id,warehouse_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY(org_id,project_id,posting_id) REFERENCES posting_event(org_id,project_id,id) DEFERRABLE INITIALLY DEFERRED,
  CHECK(length(request_hash)=64),
  CHECK(occurred_ms BETWEEN 946656000000 AND 253402185599999)
);

CREATE TRIGGER s18_stock_dispatch_update BEFORE UPDATE ON stock_dispatch WHEN TRUE
BEGIN SELECT RAISE(ABORT,'Invalid stock dispatch: stock_dispatch_update'); END;

CREATE TRIGGER s18_stock_dispatch_delete BEFORE DELETE ON stock_dispatch WHEN TRUE
BEGIN SELECT RAISE(ABORT,'Invalid stock dispatch: stock_dispatch_delete'); END;

CREATE TRIGGER s18_stock_dispatch_replace BEFORE INSERT ON stock_dispatch WHEN EXISTS(SELECT 1 FROM stock_dispatch x WHERE x.id=NEW.id) OR EXISTS(SELECT 1 FROM stock_dispatch x WHERE x.posting_id=NEW.posting_id) OR EXISTS(SELECT 1 FROM stock_dispatch x WHERE x.source_line_id=NEW.source_line_id) OR EXISTS(SELECT 1 FROM stock_dispatch x WHERE x.trace=NEW.trace) OR EXISTS(SELECT 1 FROM stock_dispatch x WHERE x.reservation_id=NEW.reservation_id AND x.version=NEW.version)
BEGIN SELECT RAISE(ABORT,'Invalid stock dispatch: stock_dispatch_replace'); END;

CREATE TABLE stock_out_move (
  id TEXT NOT NULL CHECK(length(id)=36 AND instr(id,char(0))=0 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
  dispatch_id TEXT NOT NULL CHECK(length(dispatch_id)=36 AND instr(dispatch_id,char(0))=0 AND substr(dispatch_id,9,1)='-' AND substr(dispatch_id,14,1)='-' AND substr(dispatch_id,19,1)='-' AND substr(dispatch_id,24,1)='-' AND length(replace(dispatch_id,'-',''))=32 AND replace(dispatch_id,'-','') NOT GLOB '*[^0-9a-f]*'),
  reservation_id TEXT NOT NULL CHECK(length(reservation_id)=36 AND instr(reservation_id,char(0))=0 AND substr(reservation_id,9,1)='-' AND substr(reservation_id,14,1)='-' AND substr(reservation_id,19,1)='-' AND substr(reservation_id,24,1)='-' AND length(replace(reservation_id,'-',''))=32 AND replace(reservation_id,'-','') NOT GLOB '*[^0-9a-f]*'),
  position INTEGER NOT NULL CHECK(typeof(position)='integer' AND position>=1),
  layer_id TEXT NOT NULL CHECK(length(layer_id)=36 AND instr(layer_id,char(0))=0 AND substr(layer_id,9,1)='-' AND substr(layer_id,14,1)='-' AND substr(layer_id,19,1)='-' AND substr(layer_id,24,1)='-' AND length(replace(layer_id,'-',''))=32 AND replace(layer_id,'-','') NOT GLOB '*[^0-9a-f]*'),
  lot_id TEXT NOT NULL CHECK(length(lot_id)=36 AND instr(lot_id,char(0))=0 AND substr(lot_id,9,1)='-' AND substr(lot_id,14,1)='-' AND substr(lot_id,19,1)='-' AND substr(lot_id,24,1)='-' AND length(replace(lot_id,'-',''))=32 AND replace(lot_id,'-','') NOT GLOB '*[^0-9a-f]*'),
  in_move_id TEXT NOT NULL CHECK(length(in_move_id)=36 AND instr(in_move_id,char(0))=0 AND substr(in_move_id,9,1)='-' AND substr(in_move_id,14,1)='-' AND substr(in_move_id,19,1)='-' AND substr(in_move_id,24,1)='-' AND length(replace(in_move_id,'-',''))=32 AND replace(in_move_id,'-','') NOT GLOB '*[^0-9a-f]*'),
  layer_seq BIGINT NOT NULL CHECK(typeof(layer_seq)='integer' AND layer_seq>=1),
  qty_e3 BIGINT NOT NULL CHECK(typeof(qty_e3)='integer' AND qty_e3>=1),
  before_qty BIGINT NOT NULL CHECK(typeof(before_qty)='integer' AND before_qty>=0),
  after_qty BIGINT NOT NULL CHECK(typeof(after_qty)='integer' AND after_qty>=1),
  before_cost BIGINT NOT NULL CHECK(typeof(before_cost)='integer' AND before_cost>=0),
  after_cost BIGINT NOT NULL CHECK(typeof(after_cost)='integer' AND after_cost>=0),
  cost_cents BIGINT NOT NULL CHECK(typeof(cost_cents)='integer' AND cost_cents>=0),
  PRIMARY KEY(id),
  CONSTRAINT s18_stock_out_move_1 UNIQUE(dispatch_id,position),
  CONSTRAINT s18_stock_out_move_2 UNIQUE(layer_id,layer_seq),
  FOREIGN KEY(dispatch_id) REFERENCES stock_dispatch(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY(reservation_id,position) REFERENCES stock_reservation_allocation(reservation_id,position) ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY(in_move_id) REFERENCES stock_move(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY(layer_id) REFERENCES cost_layer(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CHECK(position BETWEEN 1 AND 200),
  CHECK(after_qty>before_qty AND after_qty-before_qty=qty_e3),
  CHECK(after_cost>=before_cost AND after_cost-before_cost=cost_cents)
);

CREATE TRIGGER s18_stock_out_move_update BEFORE UPDATE ON stock_out_move WHEN TRUE
BEGIN SELECT RAISE(ABORT,'Invalid stock dispatch: stock_out_move_update'); END;

CREATE TRIGGER s18_stock_out_move_delete BEFORE DELETE ON stock_out_move WHEN TRUE
BEGIN SELECT RAISE(ABORT,'Invalid stock dispatch: stock_out_move_delete'); END;

CREATE TRIGGER s18_stock_out_move_replace BEFORE INSERT ON stock_out_move WHEN EXISTS(SELECT 1 FROM stock_out_move x WHERE x.id=NEW.id) OR EXISTS(SELECT 1 FROM stock_out_move x WHERE x.dispatch_id=NEW.dispatch_id AND x.position=NEW.position) OR EXISTS(SELECT 1 FROM stock_out_move x WHERE x.layer_id=NEW.layer_id AND x.layer_seq=NEW.layer_seq)
BEGIN SELECT RAISE(ABORT,'Invalid stock dispatch: stock_out_move_replace'); END;

CREATE TABLE transit_line (
  id TEXT NOT NULL CHECK(length(id)=36 AND instr(id,char(0))=0 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
  move_id TEXT NOT NULL CHECK(length(move_id)=36 AND instr(move_id,char(0))=0 AND substr(move_id,9,1)='-' AND substr(move_id,14,1)='-' AND substr(move_id,19,1)='-' AND substr(move_id,24,1)='-' AND length(replace(move_id,'-',''))=32 AND replace(move_id,'-','') NOT GLOB '*[^0-9a-f]*'),
  PRIMARY KEY(id),
  CONSTRAINT s18_transit_line_1 UNIQUE(move_id),
  FOREIGN KEY(move_id) REFERENCES stock_out_move(id) ON UPDATE RESTRICT ON DELETE RESTRICT
);

CREATE TRIGGER s18_transit_line_update BEFORE UPDATE ON transit_line WHEN TRUE
BEGIN SELECT RAISE(ABORT,'Invalid stock dispatch: transit_line_update'); END;

CREATE TRIGGER s18_transit_line_delete BEFORE DELETE ON transit_line WHEN TRUE
BEGIN SELECT RAISE(ABORT,'Invalid stock dispatch: transit_line_delete'); END;

CREATE TRIGGER s18_transit_line_replace BEFORE INSERT ON transit_line WHEN EXISTS(SELECT 1 FROM transit_line x WHERE x.id=NEW.id) OR EXISTS(SELECT 1 FROM transit_line x WHERE x.move_id=NEW.move_id)
BEGIN SELECT RAISE(ABORT,'Invalid stock dispatch: transit_line_replace'); END;

CREATE TABLE stock_dispatch_proof (
  move_id TEXT NOT NULL CHECK(length(move_id)=36 AND instr(move_id,char(0))=0 AND substr(move_id,9,1)='-' AND substr(move_id,14,1)='-' AND substr(move_id,19,1)='-' AND substr(move_id,24,1)='-' AND length(replace(move_id,'-',''))=32 AND replace(move_id,'-','') NOT GLOB '*[^0-9a-f]*'),
  slot TEXT NOT NULL,
  org_id TEXT NOT NULL CHECK(length(org_id)=36 AND instr(org_id,char(0))=0 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*'),
  project_id TEXT NOT NULL CHECK(length(project_id)=36 AND instr(project_id,char(0))=0 AND substr(project_id,9,1)='-' AND substr(project_id,14,1)='-' AND substr(project_id,19,1)='-' AND substr(project_id,24,1)='-' AND length(replace(project_id,'-',''))=32 AND replace(project_id,'-','') NOT GLOB '*[^0-9a-f]*'),
  attachment_id TEXT NOT NULL CHECK(length(attachment_id)=36 AND instr(attachment_id,char(0))=0 AND substr(attachment_id,9,1)='-' AND substr(attachment_id,14,1)='-' AND substr(attachment_id,19,1)='-' AND substr(attachment_id,24,1)='-' AND length(replace(attachment_id,'-',''))=32 AND replace(attachment_id,'-','') NOT GLOB '*[^0-9a-f]*'),
  uploader_id TEXT NOT NULL CHECK(length(uploader_id)=36 AND instr(uploader_id,char(0))=0 AND substr(uploader_id,9,1)='-' AND substr(uploader_id,14,1)='-' AND substr(uploader_id,19,1)='-' AND substr(uploader_id,24,1)='-' AND length(replace(uploader_id,'-',''))=32 AND replace(uploader_id,'-','') NOT GLOB '*[^0-9a-f]*'),
  content_hash TEXT NOT NULL,
  byte_length BIGINT NOT NULL CHECK(typeof(byte_length)='integer' AND byte_length>=1),
  record_id TEXT CHECK(length(record_id)=36 AND instr(record_id,char(0))=0 AND substr(record_id,9,1)='-' AND substr(record_id,14,1)='-' AND substr(record_id,19,1)='-' AND substr(record_id,24,1)='-' AND length(replace(record_id,'-',''))=32 AND replace(record_id,'-','') NOT GLOB '*[^0-9a-f]*'),
  evidence_version BIGINT CHECK(typeof(evidence_version)='integer' AND evidence_version>=1 OR evidence_version IS NULL),
  revision BIGINT CHECK(typeof(revision)='integer' AND revision>=1 OR revision IS NULL),
  PRIMARY KEY(move_id,slot),
  FOREIGN KEY(move_id) REFERENCES stock_out_move(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY(org_id,project_id,attachment_id,uploader_id) REFERENCES attachment(org_id,project_id,id,uploader_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CHECK(slot IN ('TITLE','SUPPLIER_BUSINESS_LICENSE','MANUFACTURER_BUSINESS_LICENSE','MANUFACTURER_SC_LICENSE','BATCH_INSPECTION_REPORT','BATCH_CONFORMITY_CERTIFICATE')),
  CHECK((slot='TITLE' AND record_id IS NULL AND evidence_version IS NULL AND revision IS NULL) OR (slot<>'TITLE' AND record_id IS NOT NULL AND evidence_version IS NOT NULL AND revision IS NOT NULL)),
  CHECK(length(content_hash)=64)
);

CREATE TRIGGER s18_stock_dispatch_proof_update BEFORE UPDATE ON stock_dispatch_proof WHEN TRUE
BEGIN SELECT RAISE(ABORT,'Invalid stock dispatch: stock_dispatch_proof_update'); END;

CREATE TRIGGER s18_stock_dispatch_proof_delete BEFORE DELETE ON stock_dispatch_proof WHEN TRUE
BEGIN SELECT RAISE(ABORT,'Invalid stock dispatch: stock_dispatch_proof_delete'); END;

CREATE TRIGGER s18_stock_dispatch_proof_replace BEFORE INSERT ON stock_dispatch_proof WHEN EXISTS(SELECT 1 FROM stock_dispatch_proof x WHERE x.move_id=NEW.move_id AND x.slot=NEW.slot)
BEGIN SELECT RAISE(ABORT,'Invalid stock dispatch: stock_dispatch_proof_replace'); END;

CREATE TRIGGER s18_existing_post BEFORE INSERT ON stock_dispatch WHEN EXISTS(SELECT 1 FROM posting_event p WHERE p.id=NEW.posting_id OR p.source_line_id=NEW.source_line_id)
BEGIN SELECT RAISE(ABORT,'Dispatch requires a new posting anchor'); END;

CREATE INDEX s18_scope ON stock_dispatch(org_id,project_id,warehouse_id,sku_id,id);

CREATE INDEX s18_out_res ON stock_out_move(reservation_id,position);

DROP TRIGGER guard_permission_insert;
DROP TRIGGER guard_role_permission_insert;

INSERT INTO permission(code) VALUES ('stock.dispatch.read');
INSERT INTO role_permission(role_code,permission_code) VALUES ('OWNER','stock.dispatch.read'),('FINANCE','stock.dispatch.read'),('WAREHOUSE','stock.dispatch.read'),('SALESPERSON','stock.dispatch.read');

CREATE TRIGGER guard_permission_insert BEFORE INSERT ON permission BEGIN SELECT RAISE(ABORT,'RBAC catalog is migration-owned'); END;
CREATE TRIGGER guard_role_permission_insert BEFORE INSERT ON role_permission BEGIN SELECT RAISE(ABORT,'RBAC catalog is migration-owned'); END;
UPDATE app_user SET auth_version=auth_version+1 WHERE EXISTS(SELECT 1 FROM user_role ur WHERE ur.org_id=app_user.org_id AND ur.user_id=app_user.id AND ur.role_code IN ('OWNER','FINANCE','WAREHOUSE','SALESPERSON'));

CREATE VIEW s18_quantity_facts AS
 SELECT r.org_id,r.project_id,r.warehouse_id,r.sku_id,e.trace,e.occurred_ms FROM stock_reservation_request r JOIN stock_reservation_event e ON r.id=e.reservation_id WHERE e.operation IN ('CONFIRMED','RELEASED','EXPIRED')
 UNION ALL SELECT h.org_id,h.project_id,h.warehouse_id,h.sku_id,h.trace,h.occurred_ms FROM stock_dispatch h JOIN posting_event p ON p.id=h.posting_id AND p.occurrence=h.id AND p.event_kind='STOCK_DISPATCH_POSTED';

DROP TRIGGER r17_event_guard;
ALTER TABLE stock_reservation_guard RENAME TO s18_legacy_guard;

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
  FOREIGN KEY(org_id,project_id,sku_id) REFERENCES project_sku(org_id,project_id,sku_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY(org_id,project_id,warehouse_id) REFERENCES project_warehouse(org_id,project_id,warehouse_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CHECK(generation BETWEEN 1 AND 9223372036854775807),
  CHECK(last_event_ms BETWEEN 946656000000 AND 253402185599999)
);

INSERT INTO stock_reservation_guard SELECT * FROM s18_legacy_guard;
DROP TABLE s18_legacy_guard;

CREATE TRIGGER r17_event_guard AFTER INSERT ON stock_reservation_event WHEN NEW.operation IN ('CONFIRMED','RELEASED','EXPIRED') BEGIN INSERT INTO stock_reservation_guard(org_id,project_id,warehouse_id,sku_id,generation,last_event_ms,last_trace)
 SELECT r.org_id,r.project_id,r.warehouse_id,r.sku_id,COALESCE((SELECT g.generation FROM stock_reservation_guard g WHERE r.org_id=g.org_id AND r.project_id=g.project_id AND r.warehouse_id=g.warehouse_id AND r.sku_id=g.sku_id),0)+1,NEW.occurred_ms,NEW.trace FROM stock_reservation_request r WHERE r.id=NEW.reservation_id
 ON CONFLICT(org_id,project_id,warehouse_id,sku_id) DO UPDATE SET generation=excluded.generation,last_event_ms=excluded.last_event_ms,last_trace=excluded.last_trace; END;

CREATE TRIGGER s18_quantity_guard_add BEFORE INSERT ON stock_reservation_guard WHEN (SELECT COUNT(*) FROM s18_quantity_facts f WHERE f.org_id=NEW.org_id AND f.project_id=NEW.project_id AND f.warehouse_id=NEW.warehouse_id AND f.sku_id=NEW.sku_id AND f.trace=NEW.last_trace AND f.occurred_ms=NEW.last_event_ms)<>1
 OR NEW.generation<>(SELECT COUNT(*) FROM s18_quantity_facts f WHERE f.org_id=NEW.org_id AND f.project_id=NEW.project_id AND f.warehouse_id=NEW.warehouse_id AND f.sku_id=NEW.sku_id)
 OR NEW.last_event_ms<>(SELECT MAX(f.occurred_ms) FROM s18_quantity_facts f WHERE f.org_id=NEW.org_id AND f.project_id=NEW.project_id AND f.warehouse_id=NEW.warehouse_id AND f.sku_id=NEW.sku_id) OR EXISTS(SELECT 1 FROM stock_reservation_guard f WHERE f.org_id=NEW.org_id AND f.project_id=NEW.project_id AND f.warehouse_id=NEW.warehouse_id AND f.sku_id=NEW.sku_id AND (NEW.generation<>f.generation+1 OR NEW.last_event_ms<f.last_event_ms))
BEGIN SELECT RAISE(ABORT,'Invalid stock dispatch: quantity_guard_add'); END;

CREATE TRIGGER s18_quantity_guard_update BEFORE UPDATE ON stock_reservation_guard WHEN (SELECT COUNT(*) FROM s18_quantity_facts f WHERE f.org_id=NEW.org_id AND f.project_id=NEW.project_id AND f.warehouse_id=NEW.warehouse_id AND f.sku_id=NEW.sku_id AND f.trace=NEW.last_trace AND f.occurred_ms=NEW.last_event_ms)<>1
 OR NEW.generation<>(SELECT COUNT(*) FROM s18_quantity_facts f WHERE f.org_id=NEW.org_id AND f.project_id=NEW.project_id AND f.warehouse_id=NEW.warehouse_id AND f.sku_id=NEW.sku_id)
 OR NEW.last_event_ms<>(SELECT MAX(f.occurred_ms) FROM s18_quantity_facts f WHERE f.org_id=NEW.org_id AND f.project_id=NEW.project_id AND f.warehouse_id=NEW.warehouse_id AND f.sku_id=NEW.sku_id) OR NOT (OLD.org_id=NEW.org_id AND OLD.project_id=NEW.project_id AND OLD.warehouse_id=NEW.warehouse_id AND OLD.sku_id=NEW.sku_id) OR NEW.generation<>OLD.generation+1 OR NEW.last_event_ms<OLD.last_event_ms OR NEW.last_trace=OLD.last_trace
BEGIN SELECT RAISE(ABORT,'Invalid stock dispatch: quantity_guard_update'); END;

CREATE TRIGGER s18_quantity_guard_delete BEFORE DELETE ON stock_reservation_guard WHEN TRUE
BEGIN SELECT RAISE(ABORT,'Invalid stock dispatch: quantity_guard_delete'); END;

CREATE TRIGGER s18_stock_out_move_sealed BEFORE INSERT ON stock_out_move WHEN EXISTS(SELECT 1 FROM stock_dispatch d JOIN posting_event p ON p.id=d.posting_id WHERE d.id=NEW.dispatch_id)
BEGIN SELECT RAISE(ABORT,'Invalid stock dispatch: stock_out_move_sealed'); END;

CREATE TRIGGER s18_transit_line_sealed BEFORE INSERT ON transit_line WHEN EXISTS(SELECT 1 FROM stock_out_move m JOIN stock_dispatch d ON d.id=m.dispatch_id JOIN posting_event p ON p.id=d.posting_id WHERE m.id=NEW.move_id)
BEGIN SELECT RAISE(ABORT,'Invalid stock dispatch: transit_line_sealed'); END;

CREATE TRIGGER s18_stock_dispatch_proof_sealed BEFORE INSERT ON stock_dispatch_proof WHEN EXISTS(SELECT 1 FROM stock_out_move m JOIN stock_dispatch d ON d.id=m.dispatch_id JOIN posting_event p ON p.id=d.posting_id WHERE m.id=NEW.move_id)
BEGIN SELECT RAISE(ABORT,'Invalid stock dispatch: stock_dispatch_proof_sealed'); END;

CREATE TRIGGER s18_late_journal BEFORE INSERT ON journal_event WHEN EXISTS(SELECT 1 FROM posting_event p WHERE p.id=NEW.posting_id AND p.event_kind='STOCK_DISPATCH_POSTED')
BEGIN SELECT RAISE(ABORT,'Invalid stock dispatch: late_journal'); END;

CREATE TRIGGER s18_late_journal_line BEFORE INSERT ON journal_line WHEN EXISTS(SELECT 1 FROM posting_event p WHERE p.id=NEW.posting_id AND p.event_kind='STOCK_DISPATCH_POSTED')
BEGIN SELECT RAISE(ABORT,'Invalid stock dispatch: late_journal_line'); END;

DROP TRIGGER seal_posting_event;

CREATE TRIGGER seal_posting_event BEFORE INSERT ON posting_event
WHEN NOT EXISTS (SELECT 1 FROM doc_line l JOIN doc_header h ON h.id=l.header_id AND h.org_id=l.org_id AND h.project_id=l.project_id WHERE l.id=NEW.source_line_id AND l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND h.status='APPROVED' AND h.maker_id<>NEW.actor_id AND h.approver_id<>NEW.actor_id) OR (NOT EXISTS (SELECT 1 FROM journal_event j WHERE j.posting_id=NEW.id AND j.org_id=NEW.org_id AND j.project_id=NEW.project_id) AND NOT (NEW.event_kind='STOCK_DISPATCH_POSTED' AND EXISTS(SELECT 1 FROM stock_dispatch d WHERE d.id=NEW.occurrence AND d.posting_id=NEW.id AND d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.qty_e3>0 AND d.cost_cents=0))) OR NOT EXISTS (SELECT 1 FROM idempotency i WHERE i.posting_id=NEW.id AND i.org_id=NEW.org_id AND i.project_id=NEW.project_id AND i.actor_id=NEW.actor_id AND i.operation=NEW.event_kind AND i.request_hash=NEW.request_hash) OR NOT EXISTS (SELECT 1 FROM outbox o WHERE o.posting_id=NEW.id AND o.org_id=NEW.org_id AND o.project_id=NEW.project_id)
BEGIN SELECT RAISE(ABORT,'posting requires approval, separate actor and complete children'); END;

-- Rebuild the full required set from original independent final evidence facts,
-- not from the references the dispatch writer happened to insert.
CREATE VIEW s18_expected_proofs AS
 SELECT m.id AS move_id,'TITLE' AS slot FROM stock_out_move m
 UNION ALL SELECT m.id,c.slot FROM stock_out_move m JOIN cost_layer l ON l.id=m.layer_id
 JOIN receipt_disposition_evidence_check c ON c.org_id=l.org_id AND c.project_id=l.project_id AND c.disposition_id=l.disposition_id AND c.operation='APPROVED';
CREATE VIEW s18_proof_manifest AS
 SELECT m.id AS move_id,d.id AS dispatch_id,d.org_id,d.project_id,d.warehouse_id,d.sku_id,m.layer_id,m.lot_id,l.disposition_id,t.id AS transit_id,slots.slot,
 f.record_id,f.evidence_version,f.revision,f.attachment_id,f.uploader_id,f.content_hash,f.byte_length,
 CASE WHEN t.id IS NOT NULL AND f.move_id IS NOT NULL AND a.id IS NOT NULL AND a.sha256=f.content_hash AND a.byte_length=f.byte_length AND
 ((slots.slot='TITLE' AND EXISTS(SELECT 1 FROM receipt_disposition_title_proof p WHERE p.org_id=d.org_id AND p.project_id=d.project_id AND p.disposition_id=l.disposition_id AND p.attachment_id=f.attachment_id AND p.uploader_id=f.uploader_id))
 OR (slots.slot<>'TITLE' AND EXISTS(SELECT 1 FROM receipt_disposition_evidence_check c JOIN evidence_event e ON e.org_id=c.org_id AND e.project_id=c.project_id AND e.record_id=c.record_id AND e.version=c.evidence_version AND e.revision=c.evidence_revision AND e.operation='APPROVED' AND e.after_state='APPROVED' JOIN evidence_version v ON v.org_id=e.org_id AND v.project_id=e.project_id AND v.record_id=e.record_id AND v.version=e.version AND v.attachment_id=f.attachment_id AND v.maker_id=f.uploader_id
 WHERE c.org_id=d.org_id AND c.project_id=d.project_id AND c.disposition_id=l.disposition_id AND c.operation='APPROVED' AND c.outcome='CURRENT_APPROVED_VERIFIED' AND c.slot=slots.slot AND c.record_id=f.record_id AND c.evidence_version=f.evidence_version AND c.evidence_revision=f.revision AND c.attachment_id=f.attachment_id AND c.uploader_id=f.uploader_id AND e.occurred_ms<=d.occurred_ms))) THEN 1 ELSE 0 END AS verified
 FROM (SELECT move_id,slot FROM s18_expected_proofs UNION SELECT move_id,slot FROM stock_dispatch_proof) slots
 JOIN stock_out_move m ON m.id=slots.move_id JOIN stock_dispatch d ON d.id=m.dispatch_id LEFT JOIN cost_layer l ON l.id=m.layer_id
 LEFT JOIN transit_line t ON t.move_id=m.id LEFT JOIN stock_dispatch_proof f ON f.move_id=m.id AND f.slot=slots.slot AND f.org_id=d.org_id AND f.project_id=d.project_id
 LEFT JOIN attachment a ON a.org_id=f.org_id AND a.project_id=f.project_id AND a.id=f.attachment_id AND a.uploader_id=f.uploader_id;

CREATE TRIGGER s18_typed_anchor BEFORE INSERT ON posting_event WHEN (NEW.event_kind='STOCK_DISPATCH_POSTED' OR EXISTS(SELECT 1 FROM stock_dispatch d WHERE d.posting_id=NEW.id) OR EXISTS(SELECT 1 FROM doc_line l JOIN doc_header h ON h.id=l.header_id WHERE l.id=NEW.source_line_id AND h.doc_type='STOCK_DISPATCH')) AND NOT EXISTS(
 SELECT 1 FROM stock_dispatch d JOIN doc_header h ON h.id=d.id JOIN doc_line l ON l.header_id=h.id AND l.id=d.source_line_id JOIN stock_reservation_request r ON r.id=d.reservation_id JOIN stock_reservation_event e ON e.reservation_id=r.id AND e.version=2 AND e.operation='CONFIRMED' JOIN doc_header sale ON sale.id=r.sale_id JOIN sales_order_revision sv ON sv.header_id=r.sale_id AND sv.content_version=r.sale_content_version
 JOIN app_user u ON u.org_id=d.org_id AND u.id=d.actor_id AND u.enabled=1 JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='WAREHOUSE'
 JOIN project_member pm ON pm.org_id=u.org_id AND pm.user_id=u.id AND pm.role_code=ur.role_code AND pm.project_id=d.project_id
 JOIN warehouse_member wm ON wm.org_id=u.org_id AND wm.user_id=u.id AND wm.role_code=ur.role_code AND wm.warehouse_id=d.warehouse_id
 WHERE NEW.event_kind='STOCK_DISPATCH_POSTED' AND d.id=NEW.occurrence AND d.posting_id=NEW.id AND NEW.source_line_id=d.source_line_id AND NEW.actor_id=d.actor_id AND NEW.request_hash=d.request_hash AND NEW.business_day=d.business_day AND NEW.org_id=d.org_id AND NEW.project_id=d.project_id
 AND h.doc_type='STOCK_DISPATCH' AND h.doc_no='DO-'||d.id AND h.org_id=d.org_id AND h.project_id=d.project_id AND h.status='APPROVED' AND h.maker_id=r.requester_id AND h.approver_id=e.actor_id AND d.actor_id NOT IN (r.requester_id,e.actor_id,sale.maker_id,sale.approver_id)
 AND r.sku_id=d.sku_id AND d.planned_day=sv.planned_delivery_date AND d.business_day<=d.planned_day AND d.occurred_ms>=e.occurred_ms AND d.occurred_ms<e.expires_ms AND NOT EXISTS(SELECT 1 FROM stock_reservation_event term WHERE term.reservation_id=r.id AND term.version=3)
 AND d.business_day=strftime('%Y-%m-%d',d.occurred_ms/1000,'unixepoch','+8 hours') AND NEW.posted_at=strftime('%Y-%m-%dT%H:%M:%S',d.occurred_ms/1000,'unixepoch')||printf('.%03dZ',d.occurred_ms%1000)
 AND h.version=1 AND l.line_no=1 AND l.org_id=d.org_id AND l.project_id=d.project_id AND l.header_id=d.id
 AND EXISTS(SELECT 1 FROM role_permission ro WHERE ro.role_code='WAREHOUSE' AND ro.permission_code='stock.dispatch')
 AND EXISTS(SELECT 1 FROM stock_reservation_policy_decision pd JOIN stock_reservation_policy_request pr ON pr.id=pd.request_id
 JOIN project_profile pp ON pp.org_id=pr.org_id AND pp.project_id=pr.project_id JOIN customer c ON c.org_id=pr.org_id AND c.id=pr.customer_id
 JOIN project_customer pc ON pc.org_id=c.org_id AND pc.customer_id=c.id AND pc.project_id=pr.project_id
 JOIN sku sk ON sk.org_id=pr.org_id AND sk.id=pr.sku_id JOIN project_sku ps ON ps.org_id=pr.org_id AND ps.sku_id=pr.sku_id AND ps.project_id=pr.project_id
 JOIN warehouse_profile wh ON wh.org_id=d.org_id AND wh.warehouse_id=d.warehouse_id JOIN project_warehouse pw ON pw.org_id=d.org_id AND pw.project_id=d.project_id AND pw.warehouse_id=d.warehouse_id
 WHERE pd.id=r.policy_decision_id AND pd.org_id=d.org_id AND pd.project_id=d.project_id AND pd.customer_id=r.customer_id AND pd.sku_id=r.sku_id AND pd.operation='APPROVED' AND pd.result_version=r.policy_version AND pd.decided_ms<=d.occurred_ms
 AND pr.state='ACTIVE' AND pr.valid_until_exclusive>d.planned_day AND NOT EXISTS(SELECT 1 FROM stock_reservation_policy_decision x WHERE x.org_id=pd.org_id AND x.project_id=pd.project_id AND x.customer_id=pd.customer_id AND x.sku_id=pd.sku_id AND x.result_version>pd.result_version)
 AND pp.kind='BUSINESS' AND pp.version=pr.project_version AND pc.version=pr.customer_link_version AND c.version=pr.customer_version AND sk.version=pr.sku_version AND ps.version=pr.sku_link_version
 AND pp.status='ACTIVE' AND pc.status='ACTIVE' AND ps.status='ACTIVE' AND sk.status='ACTIVE' AND c.status='ACTIVE' AND wh.status='ACTIVE' AND pw.status='ACTIVE'
 AND pp.valid_from<=d.business_day AND pc.valid_from<=d.business_day AND ps.valid_from<=d.business_day AND wh.valid_from<=d.business_day AND pw.valid_from<=d.business_day
 AND (pp.valid_until_exclusive IS NULL OR pp.valid_until_exclusive>d.planned_day) AND (pc.valid_until_exclusive IS NULL OR pc.valid_until_exclusive>d.planned_day) AND (ps.valid_until_exclusive IS NULL OR ps.valid_until_exclusive>d.planned_day)
 AND (wh.valid_until_exclusive IS NULL OR wh.valid_until_exclusive>d.planned_day) AND (pw.valid_until_exclusive IS NULL OR pw.valid_until_exclusive>d.planned_day)
 AND NOT EXISTS(SELECT 1 FROM stock_out_move m JOIN production_lot lot ON lot.id=m.lot_id WHERE m.dispatch_id=d.id AND (lot.expiry_exclusive<=d.planned_day OR (julianday(lot.expiry_exclusive)-julianday(d.planned_day))<pr.minimum_remaining_days)))
 AND NOT EXISTS(SELECT 1 FROM stock_dispatch_proof f JOIN stock_out_move m ON m.id=f.move_id WHERE m.dispatch_id=d.id AND f.slot<>'TITLE' AND EXISTS(SELECT 1 FROM evidence_event later WHERE later.org_id=d.org_id AND later.project_id=d.project_id AND later.record_id=f.record_id AND later.revision>f.revision))
 AND EXISTS(SELECT 1 FROM outbox o WHERE o.posting_id=d.posting_id AND o.topic='POSTING_RECORDED')
 AND d.version=1+(SELECT COUNT(*) FROM stock_dispatch prev JOIN posting_event pe ON pe.id=prev.posting_id WHERE prev.reservation_id=r.id)
 AND NOT EXISTS(SELECT 1 FROM stock_reservation_event x WHERE x.trace=d.trace)
 AND (SELECT COUNT(*) FROM stock_out_move m WHERE m.dispatch_id=d.id) BETWEEN 1 AND 200
 AND NOT EXISTS(SELECT 1 FROM s18_proof_manifest k WHERE k.dispatch_id=d.id AND k.verified<>1)
 AND d.qty_e3=(SELECT SUM(qty_e3) FROM stock_out_move WHERE dispatch_id=d.id) AND d.cost_cents=(SELECT SUM(cost_cents) FROM stock_out_move WHERE dispatch_id=d.id)
 AND NOT EXISTS(SELECT 1 FROM stock_out_move m WHERE m.dispatch_id=d.id AND (m.reservation_id<>r.id OR NOT EXISTS(SELECT 1 FROM transit_line t WHERE t.move_id=m.id) OR NOT EXISTS(SELECT 1 FROM stock_dispatch_proof proof WHERE proof.move_id=m.id AND proof.slot='TITLE')))
 AND ((d.cost_cents=0 AND NOT EXISTS(SELECT 1 FROM journal_event j WHERE j.posting_id=d.posting_id) AND NOT EXISTS(SELECT 1 FROM journal_line j WHERE j.posting_id=d.posting_id)) OR (d.cost_cents>0 AND EXISTS(SELECT 1 FROM journal_event j WHERE j.posting_id=d.posting_id AND j.line_count=2 AND j.total_cents=d.cost_cents) AND EXISTS(SELECT 1 FROM journal_line l WHERE l.posting_id=d.posting_id AND l.line_no=1 AND l.account_code='INVENTORY_IN_TRANSIT' AND l.debit_cents=d.cost_cents AND l.credit_cents=0) AND EXISTS(SELECT 1 FROM journal_line l WHERE l.posting_id=d.posting_id AND l.line_no=2 AND l.account_code='INVENTORY_ASSET' AND l.credit_cents=d.cost_cents AND l.debit_cents=0))))
BEGIN SELECT RAISE(ABORT,'Invalid stock dispatch: typed_anchor'); END;

CREATE TRIGGER s18_proof_binding BEFORE INSERT ON stock_dispatch_proof WHEN NOT EXISTS(SELECT 1 FROM stock_out_move m JOIN stock_dispatch d ON d.id=m.dispatch_id JOIN cost_layer c ON c.id=m.layer_id JOIN attachment a ON a.id=NEW.attachment_id AND a.org_id=d.org_id AND a.project_id=d.project_id
 WHERE m.id=NEW.move_id AND NEW.org_id=d.org_id AND NEW.project_id=d.project_id AND a.uploader_id=NEW.uploader_id AND a.sha256=NEW.content_hash AND a.byte_length=NEW.byte_length AND
 ((NEW.slot='TITLE' AND EXISTS(SELECT 1 FROM receipt_disposition_title_proof p WHERE p.disposition_id=c.disposition_id AND p.attachment_id=a.id AND p.uploader_id=a.uploader_id))
 OR (NEW.slot<>'TITLE' AND EXISTS(SELECT 1 FROM receipt_disposition_report_ref rr JOIN evidence_version v ON v.org_id=rr.org_id AND v.project_id=rr.project_id AND v.record_id=rr.record_id AND v.version=rr.evidence_version WHERE rr.disposition_id=c.disposition_id AND rr.slot=NEW.slot AND rr.record_id=NEW.record_id AND rr.evidence_version=NEW.evidence_version AND v.attachment_id=a.id))))
BEGIN SELECT RAISE(ABORT,'Invalid stock dispatch: proof_binding'); END;

CREATE TRIGGER s18_out_match BEFORE INSERT ON stock_out_move WHEN NOT EXISTS(SELECT 1 FROM stock_dispatch d JOIN stock_reservation_allocation a ON a.reservation_id=d.reservation_id AND a.position=NEW.position JOIN cost_layer c ON c.id=a.layer_id JOIN stock_move i ON i.id=NEW.in_move_id AND i.layer_id=c.id JOIN production_lot lot ON lot.id=c.lot_id
 WHERE d.id=NEW.dispatch_id AND d.reservation_id=NEW.reservation_id AND c.id=NEW.layer_id AND a.lot_id=NEW.lot_id AND lot.id=NEW.lot_id AND lot.expiry_exclusive>d.planned_day AND c.stock_project_id=d.project_id AND c.org_id=d.org_id AND c.warehouse_id=d.warehouse_id AND c.sku_id=d.sku_id AND c.bucket='QUALIFIED' AND i.direction='IN' AND i.posting_id=c.posting_id AND i.qty_e3=c.qty_e3 AND i.cost_cents=c.cost_cents
 AND NEW.layer_seq=1+(SELECT COUNT(*) FROM stock_out_move p WHERE p.layer_id=c.id)
 AND NEW.before_qty=COALESCE((SELECT p.after_qty FROM stock_out_move p WHERE p.layer_id=c.id ORDER BY p.layer_seq DESC LIMIT 1),0)
 AND NEW.before_cost=COALESCE((SELECT p.after_cost FROM stock_out_move p WHERE p.layer_id=c.id ORDER BY p.layer_seq DESC LIMIT 1),0)
 AND NEW.after_qty<=c.qty_e3 AND NEW.after_cost<=c.cost_cents
 AND NEW.qty_e3<=a.qty_e3-COALESCE((SELECT SUM(p.qty_e3) FROM stock_out_move p WHERE p.reservation_id=a.reservation_id AND p.position=a.position),0)
 AND NOT EXISTS(SELECT 1 FROM stock_reservation_allocation earlier WHERE earlier.reservation_id=a.reservation_id AND earlier.position<a.position AND earlier.qty_e3<>COALESCE((SELECT SUM(p.qty_e3) FROM stock_out_move p WHERE p.reservation_id=earlier.reservation_id AND p.position=earlier.position),0))
 AND EXISTS(WITH RECURSIVE gin(knd,c,x,d) AS (VALUES(0,c.cost_cents,NEW.before_qty,c.qty_e3),(1,c.cost_cents,NEW.after_qty,c.qty_e3)),
gc(knd,c,x,d,k,aq,ar,bq,br) AS (
 SELECT knd,c,x,d,x,0,0,0,c%d FROM gin
 UNION ALL SELECT knd,c,x,d,k/2,
  aq+CASE WHEN k%2=1 THEN bq+CASE WHEN ar>=d-br THEN 1 ELSE 0 END ELSE 0 END,
  CASE WHEN k%2=0 THEN ar WHEN ar>=d-br THEN ar-(d-br) ELSE ar+br END,
  CASE WHEN k>=2 THEN bq+bq+CASE WHEN br>=d-br THEN 1 ELSE 0 END ELSE bq END,
  CASE WHEN k>=2 THEN CASE WHEN br>=d-br THEN br-(d-br) ELSE br+br END ELSE br END
 FROM gc WHERE k>0),
 gc_end(knd,value) AS (SELECT knd,(c/d)*x+aq+CASE WHEN ar>=d/2+d%2 THEN 1 ELSE 0 END FROM gc WHERE k=0)
SELECT 1 FROM gc_end b JOIN gc_end a ON a.knd=1 WHERE b.knd=0 AND b.value=NEW.before_cost AND a.value=NEW.after_cost))
BEGIN SELECT RAISE(ABORT,'Invalid stock dispatch: out_match'); END;

CREATE TRIGGER s18_post_guard AFTER INSERT ON posting_event WHEN NEW.event_kind='STOCK_DISPATCH_POSTED' BEGIN
UPDATE stock_reservation_guard SET generation=generation+1,last_event_ms=(SELECT d.occurred_ms FROM stock_dispatch d WHERE d.id=NEW.occurrence),last_trace=(SELECT d.trace FROM stock_dispatch d WHERE d.id=NEW.occurrence)
 WHERE EXISTS(SELECT 1 FROM stock_dispatch d WHERE d.id=NEW.occurrence AND d.org_id=stock_reservation_guard.org_id AND d.project_id=stock_reservation_guard.project_id AND d.warehouse_id=stock_reservation_guard.warehouse_id AND d.sku_id=stock_reservation_guard.sku_id);
SELECT RAISE(ABORT,'Missing source guard') WHERE changes()<>1; END;

CREATE TRIGGER s18_remaining BEFORE INSERT ON stock_reservation_event WHEN (NEW.operation IN ('RELEASED','EXPIRED') AND EXISTS(SELECT 1 FROM stock_reservation_request r WHERE r.id=NEW.reservation_id AND r.requested_qty_e3<=COALESCE((SELECT SUM(m.qty_e3) FROM stock_out_move m WHERE m.reservation_id=r.id),0)))
 OR (NEW.operation='CONFIRMED' AND EXISTS(SELECT 1 FROM stock_reservation_request r JOIN sales_order_revision_line l ON l.header_id=r.sale_id AND l.content_version=r.sale_content_version AND l.line_id=r.sale_line_id
 WHERE r.id=NEW.reservation_id AND (
 r.requested_qty_e3>l.base_qty_e3-COALESCE((SELECT SUM(d.qty_e3) FROM stock_dispatch d JOIN stock_reservation_request x ON x.id=d.reservation_id WHERE x.sale_line_id=r.sale_line_id AND EXISTS(SELECT 1 FROM stock_reservation_event term WHERE term.reservation_id=x.id AND term.version=3)),0)-COALESCE((SELECT SUM(b.qty_e3) FROM stock_reservation_allocation b JOIN stock_reservation_request x ON x.id=b.reservation_id WHERE x.sale_line_id=r.sale_line_id AND EXISTS(SELECT 1 FROM stock_reservation_event e WHERE e.reservation_id=x.id AND e.operation='CONFIRMED') AND NOT EXISTS(SELECT 1 FROM stock_reservation_event e WHERE e.reservation_id=x.id AND e.version=3)),0)
 OR EXISTS(SELECT 1 FROM stock_reservation_allocation a JOIN cost_layer c ON c.id=a.layer_id WHERE a.reservation_id=r.id AND a.qty_e3>c.qty_e3-COALESCE((SELECT SUM(m.qty_e3) FROM stock_out_move m WHERE m.layer_id=c.id AND EXISTS(SELECT 1 FROM stock_reservation_event term WHERE term.reservation_id=m.reservation_id AND term.version=3)),0)-COALESCE((SELECT SUM(b.qty_e3) FROM stock_reservation_allocation b WHERE b.layer_id=c.id AND EXISTS(SELECT 1 FROM stock_reservation_event e WHERE e.reservation_id=b.reservation_id AND e.operation='CONFIRMED') AND NOT EXISTS(SELECT 1 FROM stock_reservation_event e WHERE e.reservation_id=b.reservation_id AND e.version=3)),0)))))
BEGIN SELECT RAISE(ABORT,'Invalid stock dispatch: remaining'); END;

COMMIT;
