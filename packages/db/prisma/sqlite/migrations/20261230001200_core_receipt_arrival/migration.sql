-- OA-013-D1: immutable physical arrival, scoped report references and company production identity. NO posting or food-safety approval.
PRAGMA recursive_triggers=ON;
BEGIN;
CREATE UNIQUE INDEX rda_src_plan_uk ON purchase_order_revision(org_id,project_id,header_id,content_version,supplier_id,warehouse_id);
CREATE UNIQUE INDEX rda_src_line_uk ON purchase_order_revision_line(org_id,project_id,header_id,content_version,line_id,supplier_id,sku_id,base_unit_id,base_unit_version);
CREATE TABLE receipt_arrival (
 id TEXT NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 doc_type TEXT NOT NULL CHECK(doc_type IN ('PURCHASE_RECEIPT')),
 maker_id TEXT NOT NULL,
 initial_header_version INTEGER NOT NULL CHECK(typeof(initial_header_version)='integer' AND initial_header_version BETWEEN 1 AND 1),
 po_id TEXT NOT NULL,
 po_content_version INTEGER NOT NULL CHECK(typeof(po_content_version)='integer' AND po_content_version BETWEEN 1 AND 2147483647),
 po_approval_version INTEGER NOT NULL CHECK(typeof(po_approval_version)='integer' AND po_approval_version BETWEEN 1 AND 2147483647),
 po_approval_operation TEXT NOT NULL CHECK(po_approval_operation IN ('APPROVE')),
 supplier_id TEXT NOT NULL,
 warehouse_id TEXT NOT NULL,
 capture_day TEXT NOT NULL CHECK(length(capture_day)=10 AND capture_day>='0001-01-01' AND capture_day<='9999-12-31' AND date(capture_day,'+0 days') IS NOT NULL AND date(capture_day,'+0 days')=capture_day),
 captured_ms BIGINT NOT NULL CHECK(typeof(captured_ms)='integer' AND captured_ms BETWEEN 0 AND 253402185599999),
 CONSTRAINT rda_receiptarrival_pk PRIMARY KEY(id),
 CONSTRAINT rda_id_scope_uk UNIQUE(org_id,project_id,id),
 CONSTRAINT rda_po_scope_uk UNIQUE(org_id,project_id,id,po_id,po_content_version,supplier_id),
 CHECK(capture_day = strftime('%Y-%m-%d',captured_ms/1000,'unixepoch','+8 hours')),
 CONSTRAINT rda_project_fk FOREIGN KEY(org_id,project_id) REFERENCES project_profile(org_id,project_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT rda_maker_fk FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT rda_head_fk FOREIGN KEY(org_id,project_id,id,doc_type,maker_id) REFERENCES doc_header(org_id,project_id,id,doc_type,maker_id) DEFERRABLE INITIALLY DEFERRED,
 CONSTRAINT rda_src_plan_fk FOREIGN KEY(org_id,project_id,po_id,po_content_version,supplier_id,warehouse_id) REFERENCES purchase_order_revision(org_id,project_id,header_id,content_version,supplier_id,warehouse_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT rda_src_approve_fk FOREIGN KEY(org_id,project_id,po_id,po_approval_version,po_content_version,po_approval_operation) REFERENCES purchase_order_event(org_id,project_id,header_id,header_version,content_version,operation) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT rda_initial_fk FOREIGN KEY(org_id,project_id,id,initial_header_version) REFERENCES receipt_arrival_event(org_id,project_id,header_id,header_version) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE receipt_arrival_revision (
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 header_id TEXT NOT NULL,
 content_version INTEGER NOT NULL CHECK(typeof(content_version)='integer' AND content_version BETWEEN 1 AND 2147483647),
 created_header_version INTEGER NOT NULL CHECK(typeof(created_header_version)='integer' AND created_header_version BETWEEN 1 AND 2147483647),
 creation_operation TEXT NOT NULL CHECK(creation_operation IN ('CREATED','REVISED')),
 revision_day TEXT NOT NULL CHECK(length(revision_day)=10 AND revision_day>='0001-01-01' AND revision_day<='9999-12-31' AND date(revision_day,'+0 days') IS NOT NULL AND date(revision_day,'+0 days')=revision_day),
 correction_reason TEXT CHECK(correction_reason IS NULL OR (correction_reason IN ('OBSERVATION_CORRECTION'))),
 line_count INTEGER NOT NULL CHECK(typeof(line_count)='integer' AND line_count BETWEEN 1 AND 200),
 CONSTRAINT rda_receiptarrivalrevision_pk PRIMARY KEY(org_id,project_id,header_id,content_version),
 CONSTRAINT rda_rev_created_uk UNIQUE(org_id,project_id,header_id,created_header_version),
 CHECK(((content_version=1 AND created_header_version=1 AND creation_operation='CREATED' AND correction_reason IS NULL) OR (content_version>1 AND created_header_version>=content_version AND creation_operation='REVISED'))),
 CONSTRAINT rda_rev_head_fk FOREIGN KEY(org_id,project_id,header_id) REFERENCES receipt_arrival(org_id,project_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT rda_rev_event_fk FOREIGN KEY(org_id,project_id,header_id,created_header_version,content_version,creation_operation) REFERENCES receipt_arrival_event(org_id,project_id,header_id,header_version,content_version,operation) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE receipt_arrival_revision_line (
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 header_id TEXT NOT NULL,
 content_version INTEGER NOT NULL CHECK(typeof(content_version)='integer' AND content_version BETWEEN 1 AND 2147483647),
 line_id TEXT NOT NULL,
 line_no INTEGER NOT NULL CHECK(typeof(line_no)='integer' AND line_no BETWEEN 1 AND 2147483647),
 position INTEGER NOT NULL CHECK(typeof(position)='integer' AND position BETWEEN 1 AND 200),
 po_id TEXT NOT NULL,
 po_content_version INTEGER NOT NULL CHECK(typeof(po_content_version)='integer' AND po_content_version BETWEEN 1 AND 2147483647),
 source_line_id TEXT NOT NULL,
 supplier_id TEXT NOT NULL,
 sku_id TEXT NOT NULL,
 base_unit_id TEXT NOT NULL,
 base_unit_version BIGINT NOT NULL CHECK(typeof(base_unit_version)='integer' AND base_unit_version BETWEEN 1 AND 9223372036854775807),
 arrived_base_qty_e3 BIGINT NOT NULL CHECK(typeof(arrived_base_qty_e3)='integer' AND arrived_base_qty_e3 BETWEEN 1 AND 9223372036854775807),
 rejected_base_qty_e3 BIGINT NOT NULL CHECK(typeof(rejected_base_qty_e3)='integer' AND rejected_base_qty_e3 BETWEEN 0 AND 9223372036854775807),
 custody_base_qty_e3 BIGINT NOT NULL CHECK(typeof(custody_base_qty_e3)='integer' AND custody_base_qty_e3 BETWEEN 0 AND 9223372036854775807),
 rejection_reason TEXT CHECK(rejection_reason IS NULL OR (rejection_reason IN ('DAMAGED_PACKAGING','TEMPERATURE_OR_CONDITION','EXPIRED','LABEL_OR_EVIDENCE_MISSING','MANUFACTURER_VARIATION','OTHER_REJECTION'))),
 actual_manufacturer_id TEXT,
 batch_no TEXT COLLATE BINARY CHECK(batch_no IS NULL OR (length(batch_no) BETWEEN 1 AND 128 AND trim(batch_no)=batch_no AND instr(batch_no,char(0))=0 AND instr(batch_no,char(1))=0 AND instr(batch_no,char(2))=0 AND instr(batch_no,char(3))=0 AND instr(batch_no,char(4))=0 AND instr(batch_no,char(5))=0 AND instr(batch_no,char(6))=0 AND instr(batch_no,char(7))=0 AND instr(batch_no,char(8))=0 AND instr(batch_no,char(9))=0 AND instr(batch_no,char(10))=0 AND instr(batch_no,char(11))=0 AND instr(batch_no,char(12))=0 AND instr(batch_no,char(13))=0 AND instr(batch_no,char(14))=0 AND instr(batch_no,char(15))=0 AND instr(batch_no,char(16))=0 AND instr(batch_no,char(17))=0 AND instr(batch_no,char(18))=0 AND instr(batch_no,char(19))=0 AND instr(batch_no,char(20))=0 AND instr(batch_no,char(21))=0 AND instr(batch_no,char(22))=0 AND instr(batch_no,char(23))=0 AND instr(batch_no,char(24))=0 AND instr(batch_no,char(25))=0 AND instr(batch_no,char(26))=0 AND instr(batch_no,char(27))=0 AND instr(batch_no,char(28))=0 AND instr(batch_no,char(29))=0 AND instr(batch_no,char(30))=0 AND instr(batch_no,char(31))=0 AND instr(batch_no,char(127))=0)),
 production_date TEXT CHECK(production_date IS NULL OR (length(production_date)=10 AND production_date>='0001-01-01' AND production_date<='9999-12-31' AND date(production_date,'+0 days') IS NOT NULL AND date(production_date,'+0 days')=production_date)),
 label_end_date TEXT CHECK(label_end_date IS NULL OR (length(label_end_date)=10 AND label_end_date>='0001-01-01' AND label_end_date<='9999-12-31' AND date(label_end_date,'+0 days') IS NOT NULL AND date(label_end_date,'+0 days')=label_end_date)),
 label_end_boundary TEXT CHECK(label_end_boundary IS NULL OR (label_end_boundary IN ('INCLUSIVE_DATE','EXCLUSIVE_DATE'))),
 expiry_exclusive TEXT CHECK(expiry_exclusive IS NULL OR (length(expiry_exclusive)=10 AND expiry_exclusive>='0001-01-01' AND expiry_exclusive<='9999-12-31' AND date(expiry_exclusive,'+0 days') IS NOT NULL AND date(expiry_exclusive,'+0 days')=expiry_exclusive)),
 CONSTRAINT rda_receiptarrivalrevisionline_pk PRIMARY KEY(org_id,project_id,header_id,content_version,line_id),
 CONSTRAINT rda_line_position_uk UNIQUE(org_id,project_id,header_id,content_version,position),
 CHECK(rejected_base_qty_e3<=arrived_base_qty_e3 AND custody_base_qty_e3=arrived_base_qty_e3-rejected_base_qty_e3),
 CHECK(((rejected_base_qty_e3=0 AND rejection_reason IS NULL) OR (rejected_base_qty_e3>0 AND rejection_reason IS NOT NULL))),
 CHECK((((label_end_date IS NULL OR label_end_boundary IS NULL) AND expiry_exclusive IS NULL) OR (label_end_date IS NOT NULL AND label_end_boundary IS NOT NULL AND expiry_exclusive IS NOT NULL AND ((label_end_boundary='EXCLUSIVE_DATE' AND expiry_exclusive=label_end_date) OR (label_end_boundary='INCLUSIVE_DATE' AND label_end_date<'9999-12-31' AND COALESCE(expiry_exclusive=date(label_end_date,'+1 day'),FALSE)))))),
 CONSTRAINT rda_line_rev_fk FOREIGN KEY(org_id,project_id,header_id,content_version) REFERENCES receipt_arrival_revision(org_id,project_id,header_id,content_version) DEFERRABLE INITIALLY DEFERRED,
 CONSTRAINT rda_line_src_head_fk FOREIGN KEY(org_id,project_id,header_id,po_id,po_content_version,supplier_id) REFERENCES receipt_arrival(org_id,project_id,id,po_id,po_content_version,supplier_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT rda_line_src_fk FOREIGN KEY(org_id,project_id,po_id,po_content_version,source_line_id,supplier_id,sku_id,base_unit_id,base_unit_version) REFERENCES purchase_order_revision_line(org_id,project_id,header_id,content_version,line_id,supplier_id,sku_id,base_unit_id,base_unit_version) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT rda_line_anchor_fk FOREIGN KEY(org_id,project_id,header_id,line_id,line_no) REFERENCES doc_line(org_id,project_id,header_id,id,line_no) DEFERRABLE INITIALLY DEFERRED,
 CONSTRAINT rda_line_mfr_fk FOREIGN KEY(org_id,actual_manufacturer_id) REFERENCES manufacturer(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE TABLE receipt_arrival_event (
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 header_id TEXT NOT NULL,
 header_version INTEGER NOT NULL CHECK(typeof(header_version)='integer' AND header_version BETWEEN 1 AND 2147483647),
 content_version INTEGER NOT NULL CHECK(typeof(content_version)='integer' AND content_version BETWEEN 1 AND 2147483647),
 actor_id TEXT NOT NULL,
 operation TEXT NOT NULL CHECK(operation IN ('CREATED','REVISED','SUBMIT','APPROVE','REVIEW_RETURN')),
 before_state TEXT NOT NULL CHECK(before_state IN ('NONE','DRAFT','SUBMITTED')),
 after_state TEXT NOT NULL CHECK(after_state IN ('DRAFT','SUBMITTED','APPROVED')),
 reason TEXT CHECK(reason IS NULL OR (reason IN ('SOURCE_OR_QUANTITY','IDENTITY_OR_DATE','DUPLICATE_OR_WRONG_OBSERVATION','OTHER_REVIEW','OBSERVATION_CORRECTION'))),
 recorder_eligibility_changed INTEGER NOT NULL CHECK(typeof(recorder_eligibility_changed)='integer' AND recorder_eligibility_changed BETWEEN 0 AND 1),
 request_id TEXT NOT NULL CHECK(length(request_id)=36 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*'),
 occurred_ms BIGINT NOT NULL CHECK(typeof(occurred_ms)='integer' AND occurred_ms BETWEEN 0 AND 253402185599999),
 CONSTRAINT rda_receiptarrivalevent_pk PRIMARY KEY(org_id,project_id,header_id,header_version),
 CONSTRAINT rda_event_req_uk UNIQUE(request_id),
 CONSTRAINT rda_event_content_uk UNIQUE(org_id,project_id,header_id,header_version,content_version,operation),
 CONSTRAINT rda_event_actor_uk UNIQUE(org_id,project_id,header_id,header_version,actor_id,operation),
 CHECK(((operation='CREATED' AND before_state='NONE' AND after_state='DRAFT' AND header_version=1 AND content_version=1 AND reason IS NULL) OR (operation='REVISED' AND before_state='DRAFT' AND after_state='DRAFT' AND header_version>1 AND (reason IS NULL OR reason='OBSERVATION_CORRECTION')) OR (operation='SUBMIT' AND before_state='DRAFT' AND after_state='SUBMITTED' AND reason IS NULL) OR (operation='APPROVE' AND before_state='SUBMITTED' AND after_state='APPROVED' AND reason IS NULL) OR (operation='REVIEW_RETURN' AND before_state='SUBMITTED' AND after_state='DRAFT' AND reason IS NOT NULL AND reason IN ('SOURCE_OR_QUANTITY','IDENTITY_OR_DATE','DUPLICATE_OR_WRONG_OBSERVATION','OTHER_REVIEW')))),
 CHECK(operation='APPROVE' OR recorder_eligibility_changed=0),
 CONSTRAINT rda_event_rev_fk FOREIGN KEY(org_id,project_id,header_id,content_version) REFERENCES receipt_arrival_revision(org_id,project_id,header_id,content_version) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT rda_event_actor_fk FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT rda_event_cmd_fk FOREIGN KEY(org_id,project_id,header_id,header_version) REFERENCES receipt_arrival_command(org_id,project_id,header_id,header_version) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE receipt_arrival_command (
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 header_id TEXT NOT NULL,
 header_version INTEGER NOT NULL CHECK(typeof(header_version)='integer' AND header_version BETWEEN 1 AND 2147483647),
 actor_id TEXT NOT NULL,
 operation TEXT NOT NULL CHECK(operation IN ('CREATED','REVISED','SUBMIT','APPROVE','REVIEW_RETURN')),
 idem_key TEXT NOT NULL CHECK(length(idem_key) BETWEEN 1 AND 128 AND substr(idem_key,1,1) GLOB '[A-Za-z0-9]' AND idem_key NOT GLOB '*[^A-Za-z0-9_.:-]*'),
 request_hash TEXT NOT NULL CHECK(length(request_hash)=64 AND request_hash NOT GLOB '*[^0-9a-f]*'),
 CONSTRAINT rda_receiptarrivalcommand_pk PRIMARY KEY(org_id,project_id,actor_id,operation,idem_key),
 CONSTRAINT rda_cmd_event_uk UNIQUE(org_id,project_id,header_id,header_version),
 CONSTRAINT rda_cmd_event_fk FOREIGN KEY(org_id,project_id,header_id,header_version,actor_id,operation) REFERENCES receipt_arrival_event(org_id,project_id,header_id,header_version,actor_id,operation) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE TABLE receipt_arrival_report_ref (
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 header_id TEXT NOT NULL,
 content_version INTEGER NOT NULL CHECK(typeof(content_version)='integer' AND content_version BETWEEN 1 AND 2147483647),
 line_id TEXT NOT NULL,
 type TEXT NOT NULL CHECK(type IN ('INSPECTION_REPORT','CONFORMITY_CERTIFICATE')),
 record_id TEXT NOT NULL,
 evidence_version BIGINT NOT NULL CHECK(typeof(evidence_version)='integer' AND evidence_version BETWEEN 1 AND 9223372036854775807),
 recorded_revision BIGINT NOT NULL CHECK(typeof(recorded_revision)='integer' AND recorded_revision BETWEEN 1 AND 9223372036854775807),
 recorded_review_state TEXT NOT NULL CHECK(recorded_review_state IN ('SUBMITTED','APPROVED','REJECTED','REVOKED')),
 CONSTRAINT rda_receiptarrivalreportref_pk PRIMARY KEY(org_id,project_id,header_id,content_version,line_id,type),
 CONSTRAINT rda_ref_line_fk FOREIGN KEY(org_id,project_id,header_id,content_version,line_id) REFERENCES receipt_arrival_revision_line(org_id,project_id,header_id,content_version,line_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT rda_ref_version_fk FOREIGN KEY(org_id,project_id,record_id,evidence_version) REFERENCES evidence_version(org_id,project_id,record_id,version) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT rda_ref_event_fk FOREIGN KEY(org_id,project_id,record_id,evidence_version,recorded_revision) REFERENCES evidence_event(org_id,project_id,record_id,version,revision) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE TABLE receipt_source_guard (
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 po_id TEXT NOT NULL,
 po_content_version INTEGER NOT NULL CHECK(typeof(po_content_version)='integer' AND po_content_version BETWEEN 1 AND 2147483647),
 source_line_id TEXT NOT NULL,
 generation BIGINT NOT NULL CHECK(typeof(generation)='integer' AND generation BETWEEN 1 AND 9223372036854775807),
 CONSTRAINT rda_receiptsourceguard_pk PRIMARY KEY(org_id,project_id,po_id,po_content_version,source_line_id),
 CONSTRAINT rda_guard_src_fk FOREIGN KEY(org_id,project_id,po_id,po_content_version,source_line_id) REFERENCES purchase_order_revision_line(org_id,project_id,header_id,content_version,line_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE TABLE production_lot (
 id TEXT NOT NULL CHECK(length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*'),
 org_id TEXT NOT NULL,
 manufacturer_id TEXT NOT NULL,
 sku_id TEXT NOT NULL,
 batch_no TEXT COLLATE BINARY NOT NULL CHECK(length(batch_no) BETWEEN 1 AND 128 AND trim(batch_no)=batch_no AND instr(batch_no,char(0))=0 AND instr(batch_no,char(1))=0 AND instr(batch_no,char(2))=0 AND instr(batch_no,char(3))=0 AND instr(batch_no,char(4))=0 AND instr(batch_no,char(5))=0 AND instr(batch_no,char(6))=0 AND instr(batch_no,char(7))=0 AND instr(batch_no,char(8))=0 AND instr(batch_no,char(9))=0 AND instr(batch_no,char(10))=0 AND instr(batch_no,char(11))=0 AND instr(batch_no,char(12))=0 AND instr(batch_no,char(13))=0 AND instr(batch_no,char(14))=0 AND instr(batch_no,char(15))=0 AND instr(batch_no,char(16))=0 AND instr(batch_no,char(17))=0 AND instr(batch_no,char(18))=0 AND instr(batch_no,char(19))=0 AND instr(batch_no,char(20))=0 AND instr(batch_no,char(21))=0 AND instr(batch_no,char(22))=0 AND instr(batch_no,char(23))=0 AND instr(batch_no,char(24))=0 AND instr(batch_no,char(25))=0 AND instr(batch_no,char(26))=0 AND instr(batch_no,char(27))=0 AND instr(batch_no,char(28))=0 AND instr(batch_no,char(29))=0 AND instr(batch_no,char(30))=0 AND instr(batch_no,char(31))=0 AND instr(batch_no,char(127))=0),
 production_date TEXT NOT NULL CHECK(length(production_date)=10 AND production_date>='0001-01-01' AND production_date<='9999-12-31' AND date(production_date,'+0 days') IS NOT NULL AND date(production_date,'+0 days')=production_date),
 expiry_exclusive TEXT NOT NULL CHECK(length(expiry_exclusive)=10 AND expiry_exclusive>='0001-01-01' AND expiry_exclusive<='9999-12-31' AND date(expiry_exclusive,'+0 days') IS NOT NULL AND date(expiry_exclusive,'+0 days')=expiry_exclusive),
 origin_project_id TEXT NOT NULL,
 origin_header_id TEXT NOT NULL,
 origin_content_version INTEGER NOT NULL CHECK(typeof(origin_content_version)='integer' AND origin_content_version BETWEEN 1 AND 2147483647),
 origin_line_id TEXT NOT NULL,
 CONSTRAINT rda_productionlot_pk PRIMARY KEY(id),
 CONSTRAINT rda_lot_org_id_uk UNIQUE(org_id,id),
 CONSTRAINT rda_lot_identity_uk UNIQUE(org_id,manufacturer_id,sku_id,batch_no),
 CHECK(expiry_exclusive>production_date),
 CONSTRAINT rda_lot_mfr_fk FOREIGN KEY(org_id,manufacturer_id) REFERENCES manufacturer(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT rda_lot_sku_fk FOREIGN KEY(org_id,sku_id) REFERENCES sku(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT rda_lot_origin_fk FOREIGN KEY(org_id,origin_project_id,origin_header_id,origin_content_version,origin_line_id,id) REFERENCES receipt_arrival_fact(org_id,project_id,header_id,content_version,line_id,lot_id) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE receipt_arrival_fact (
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 header_id TEXT NOT NULL,
 content_version INTEGER NOT NULL CHECK(typeof(content_version)='integer' AND content_version BETWEEN 1 AND 2147483647),
 line_id TEXT NOT NULL,
 approval_header_version INTEGER NOT NULL CHECK(typeof(approval_header_version)='integer' AND approval_header_version BETWEEN 1 AND 2147483647),
 approval_operation TEXT NOT NULL CHECK(approval_operation IN ('APPROVE')),
 lot_id TEXT,
 lot_identity_state TEXT NOT NULL CHECK(lot_identity_state IN ('MANUFACTURER_UNKNOWN','VARIATION_REQUIRED','CHANNEL_UNVERIFIED','BATCH_UNKNOWN','DATE_UNKNOWN','DATE_INCONSISTENT','LOT_CONFLICT','IDENTIFIED')),
 expiry_at_arrival TEXT NOT NULL CHECK(expiry_at_arrival IN ('UNKNOWN','INVALID','CURRENT_AT_ARRIVAL','EXPIRED_AT_ARRIVAL')),
 CONSTRAINT rda_receiptarrivalfact_pk PRIMARY KEY(org_id,project_id,header_id,content_version,line_id),
 CONSTRAINT rda_fact_lot_origin_uk UNIQUE(org_id,project_id,header_id,content_version,line_id,lot_id),
 CHECK(((lot_identity_state='IDENTIFIED' AND lot_id IS NOT NULL) OR (lot_identity_state<>'IDENTIFIED' AND lot_id IS NULL))),
 CONSTRAINT rda_fact_line_fk FOREIGN KEY(org_id,project_id,header_id,content_version,line_id) REFERENCES receipt_arrival_revision_line(org_id,project_id,header_id,content_version,line_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT rda_fact_approve_fk FOREIGN KEY(org_id,project_id,header_id,approval_header_version,content_version,approval_operation) REFERENCES receipt_arrival_event(org_id,project_id,header_id,header_version,content_version,operation) DEFERRABLE INITIALLY DEFERRED,
 CONSTRAINT rda_fact_lot_fk FOREIGN KEY(org_id,lot_id) REFERENCES production_lot(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX rda_project_warehouse_idx ON receipt_arrival(org_id,project_id,warehouse_id,id);
CREATE INDEX rda_line_source_idx ON receipt_arrival_revision_line(org_id,project_id,po_id,po_content_version,source_line_id);
CREATE INDEX rda_refs_record_idx ON receipt_arrival_report_ref(org_id,project_id,record_id,evidence_version);
CREATE TRIGGER rda_immutable_obj_u BEFORE UPDATE ON receipt_arrival BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE TRUE;
 
END;

CREATE TRIGGER rda_immutable_obj_d BEFORE DELETE ON receipt_arrival BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE TRUE;
 
END;

CREATE TRIGGER rda_no_replace_obj BEFORE INSERT ON receipt_arrival BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE EXISTS(SELECT 1 FROM receipt_arrival x WHERE (x.id=NEW.id) OR (x.org_id=NEW.org_id AND x.project_id=NEW.project_id AND x.id=NEW.id) OR (x.org_id=NEW.org_id AND x.project_id=NEW.project_id AND x.id=NEW.id AND x.po_id=NEW.po_id AND x.po_content_version=NEW.po_content_version AND x.supplier_id=NEW.supplier_id));
 
END;

CREATE TRIGGER rda_immutable_rev_u BEFORE UPDATE ON receipt_arrival_revision BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE TRUE;
 
END;

CREATE TRIGGER rda_immutable_rev_d BEFORE DELETE ON receipt_arrival_revision BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE TRUE;
 
END;

CREATE TRIGGER rda_no_replace_rev BEFORE INSERT ON receipt_arrival_revision BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE EXISTS(SELECT 1 FROM receipt_arrival_revision x WHERE (x.org_id=NEW.org_id AND x.project_id=NEW.project_id AND x.header_id=NEW.header_id AND x.content_version=NEW.content_version) OR (x.org_id=NEW.org_id AND x.project_id=NEW.project_id AND x.header_id=NEW.header_id AND x.created_header_version=NEW.created_header_version));
 
END;

CREATE TRIGGER rda_immutable_line_u BEFORE UPDATE ON receipt_arrival_revision_line BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE TRUE;
 
END;

CREATE TRIGGER rda_immutable_line_d BEFORE DELETE ON receipt_arrival_revision_line BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE TRUE;
 
END;

CREATE TRIGGER rda_no_replace_line BEFORE INSERT ON receipt_arrival_revision_line BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE EXISTS(SELECT 1 FROM receipt_arrival_revision_line x WHERE (x.org_id=NEW.org_id AND x.project_id=NEW.project_id AND x.header_id=NEW.header_id AND x.content_version=NEW.content_version AND x.line_id=NEW.line_id) OR (x.org_id=NEW.org_id AND x.project_id=NEW.project_id AND x.header_id=NEW.header_id AND x.content_version=NEW.content_version AND x.position=NEW.position));
 
END;

CREATE TRIGGER rda_immutable_ev_u BEFORE UPDATE ON receipt_arrival_event BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE TRUE;
 
END;

CREATE TRIGGER rda_immutable_ev_d BEFORE DELETE ON receipt_arrival_event BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE TRUE;
 
END;

CREATE TRIGGER rda_no_replace_ev BEFORE INSERT ON receipt_arrival_event BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE EXISTS(SELECT 1 FROM receipt_arrival_event x WHERE (x.org_id=NEW.org_id AND x.project_id=NEW.project_id AND x.header_id=NEW.header_id AND x.header_version=NEW.header_version) OR (x.request_id=NEW.request_id) OR (x.org_id=NEW.org_id AND x.project_id=NEW.project_id AND x.header_id=NEW.header_id AND x.header_version=NEW.header_version AND x.content_version=NEW.content_version AND x.operation=NEW.operation) OR (x.org_id=NEW.org_id AND x.project_id=NEW.project_id AND x.header_id=NEW.header_id AND x.header_version=NEW.header_version AND x.actor_id=NEW.actor_id AND x.operation=NEW.operation));
 
END;

CREATE TRIGGER rda_immutable_cmd_u BEFORE UPDATE ON receipt_arrival_command BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE TRUE;
 
END;

CREATE TRIGGER rda_immutable_cmd_d BEFORE DELETE ON receipt_arrival_command BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE TRUE;
 
END;

CREATE TRIGGER rda_no_replace_cmd BEFORE INSERT ON receipt_arrival_command BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE EXISTS(SELECT 1 FROM receipt_arrival_command x WHERE (x.org_id=NEW.org_id AND x.project_id=NEW.project_id AND x.actor_id=NEW.actor_id AND x.operation=NEW.operation AND x.idem_key=NEW.idem_key) OR (x.org_id=NEW.org_id AND x.project_id=NEW.project_id AND x.header_id=NEW.header_id AND x.header_version=NEW.header_version));
 
END;

CREATE TRIGGER rda_immutable_ref_u BEFORE UPDATE ON receipt_arrival_report_ref BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE TRUE;
 
END;

CREATE TRIGGER rda_immutable_ref_d BEFORE DELETE ON receipt_arrival_report_ref BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE TRUE;
 
END;

CREATE TRIGGER rda_no_replace_ref BEFORE INSERT ON receipt_arrival_report_ref BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE EXISTS(SELECT 1 FROM receipt_arrival_report_ref x WHERE (x.org_id=NEW.org_id AND x.project_id=NEW.project_id AND x.header_id=NEW.header_id AND x.content_version=NEW.content_version AND x.line_id=NEW.line_id AND x.type=NEW.type));
 
END;

CREATE TRIGGER rda_immutable_lot_u BEFORE UPDATE ON production_lot BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE TRUE;
 
END;

CREATE TRIGGER rda_immutable_lot_d BEFORE DELETE ON production_lot BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE TRUE;
 
END;

CREATE TRIGGER rda_no_replace_lot BEFORE INSERT ON production_lot BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE EXISTS(SELECT 1 FROM production_lot x WHERE (x.id=NEW.id) OR (x.org_id=NEW.org_id AND x.id=NEW.id) OR (x.org_id=NEW.org_id AND x.manufacturer_id=NEW.manufacturer_id AND x.sku_id=NEW.sku_id AND x.batch_no=NEW.batch_no));
 
END;

CREATE TRIGGER rda_immutable_fact_u BEFORE UPDATE ON receipt_arrival_fact BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE TRUE;
 
END;

CREATE TRIGGER rda_immutable_fact_d BEFORE DELETE ON receipt_arrival_fact BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE TRUE;
 
END;

CREATE TRIGGER rda_no_replace_fact BEFORE INSERT ON receipt_arrival_fact BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE EXISTS(SELECT 1 FROM receipt_arrival_fact x WHERE (x.org_id=NEW.org_id AND x.project_id=NEW.project_id AND x.header_id=NEW.header_id AND x.content_version=NEW.content_version AND x.line_id=NEW.line_id) OR (x.org_id=NEW.org_id AND x.project_id=NEW.project_id AND x.header_id=NEW.header_id AND x.content_version=NEW.content_version AND x.line_id=NEW.line_id AND x.lot_id=NEW.lot_id));
 
END;

CREATE TRIGGER rda_obj_insert BEFORE INSERT ON receipt_arrival BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE EXISTS(SELECT 1 FROM doc_header h WHERE h.id=NEW.id) OR NOT EXISTS(SELECT 1 FROM purchase_order p JOIN doc_header h ON h.org_id=p.org_id AND h.project_id=p.project_id AND h.id=p.id AND h.doc_type=p.doc_type AND h.maker_id=p.maker_id JOIN purchase_order_event e ON e.org_id=h.org_id AND e.project_id=h.project_id AND e.header_id=h.id AND e.header_version=h.version WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.id=NEW.po_id AND h.status='APPROVED' AND e.operation='APPROVE' AND e.content_version=NEW.po_content_version AND h.version=NEW.po_approval_version) OR NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='WAREHOUSE'
 JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='receipt.record'
 JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id
 JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=NEW.warehouse_id
 WHERE u.org_id=NEW.org_id AND u.id=NEW.maker_id AND u.enabled=1);
 
END;

CREATE TRIGGER rda_head_insert BEFORE INSERT ON doc_header BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE EXISTS(SELECT 1 FROM receipt_arrival a WHERE a.id=NEW.id OR (a.org_id=NEW.org_id AND NEW.doc_type='PURCHASE_RECEIPT' AND NEW.doc_no='RCP-'||a.id)) AND (EXISTS(SELECT 1 FROM doc_header h WHERE h.id=NEW.id OR (h.org_id=NEW.org_id AND h.doc_type=NEW.doc_type AND h.doc_no=NEW.doc_no)) OR NOT EXISTS(SELECT 1 FROM receipt_arrival a WHERE a.id=NEW.id AND a.org_id=NEW.org_id AND a.project_id=NEW.project_id AND a.doc_type=NEW.doc_type AND a.maker_id=NEW.maker_id AND NEW.doc_no='RCP-'||a.id AND NEW.status='DRAFT' AND NEW.version=1 AND NEW.approver_id IS NULL));
 
END;

CREATE TRIGGER rda_head_update BEFORE UPDATE ON doc_header BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE EXISTS(SELECT 1 FROM receipt_arrival a WHERE a.id=OLD.id OR a.id=NEW.id) AND (NOT (NEW.id=OLD.id AND NEW.org_id=OLD.org_id AND NEW.project_id=OLD.project_id AND NEW.doc_type=OLD.doc_type AND NEW.doc_no=OLD.doc_no AND NEW.maker_id=OLD.maker_id AND NEW.version=OLD.version+1) OR NOT EXISTS(SELECT 1 FROM receipt_arrival_event e WHERE e.org_id=OLD.org_id AND e.project_id=OLD.project_id AND e.header_id=OLD.id AND e.header_version=NEW.version AND e.before_state=OLD.status AND e.after_state=NEW.status AND ((e.operation='APPROVE' AND NEW.approver_id=e.actor_id) OR (e.operation<>'APPROVE' AND NEW.approver_id IS NULL))));
 
END;

CREATE TRIGGER rda_head_delete BEFORE DELETE ON doc_header BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE EXISTS(SELECT 1 FROM receipt_arrival a WHERE a.id=OLD.id);
 
END;

CREATE TRIGGER rda_anchor_insert BEFORE INSERT ON doc_line BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE (EXISTS(SELECT 1 FROM receipt_arrival a WHERE a.id=NEW.header_id) AND (NOT EXISTS(SELECT 1 FROM doc_header h JOIN receipt_arrival a ON a.org_id=h.org_id AND a.project_id=h.project_id AND a.id=h.id WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.id=NEW.header_id AND h.status='DRAFT') OR NEW.line_no<>(SELECT COALESCE(MAX(l.line_no),0) FROM doc_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id)+1 OR NOT EXISTS(SELECT 1 FROM receipt_arrival_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.line_id=NEW.id AND l.line_no=NEW.line_no AND l.content_version=(SELECT COALESCE(MAX(r.content_version),0) FROM receipt_arrival_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id)+1))) OR EXISTS(SELECT 1 FROM doc_line l JOIN receipt_arrival a ON a.id=l.header_id WHERE l.id=NEW.id OR (l.header_id=NEW.header_id AND l.line_no=NEW.line_no));
 
END;

CREATE TRIGGER rda_anchor_update BEFORE UPDATE ON doc_line BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE EXISTS(SELECT 1 FROM receipt_arrival a WHERE a.id=OLD.header_id OR a.id=NEW.header_id);
 
END;

CREATE TRIGGER rda_anchor_delete BEFORE DELETE ON doc_line BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE EXISTS(SELECT 1 FROM receipt_arrival a WHERE a.id=OLD.header_id);
 
END;

CREATE TRIGGER rda_line_insert BEFORE INSERT ON receipt_arrival_revision_line BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE NOT EXISTS(SELECT 1 FROM doc_header h JOIN receipt_arrival a ON a.org_id=h.org_id AND a.project_id=h.project_id AND a.id=h.id WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.id=NEW.header_id AND h.status='DRAFT') OR NEW.content_version<>(SELECT COALESCE(MAX(r.content_version),0) FROM receipt_arrival_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id)+1 OR (EXISTS(SELECT 1 FROM doc_line a WHERE a.id=NEW.line_id) AND NOT EXISTS(SELECT 1 FROM receipt_arrival_revision_line l JOIN doc_line a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.header_id=l.header_id AND a.id=l.line_id AND a.line_no=l.line_no WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=(SELECT COALESCE(MAX(r.content_version),0) FROM receipt_arrival_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id) AND l.line_id=NEW.line_id AND l.line_no=NEW.line_no AND l.source_line_id=NEW.source_line_id AND l.sku_id=NEW.sku_id AND l.base_unit_id=NEW.base_unit_id AND l.base_unit_version=NEW.base_unit_version)) OR (NOT EXISTS(SELECT 1 FROM doc_line a WHERE a.id=NEW.line_id) AND NEW.line_no<>(SELECT COALESCE(MAX(l.line_no),0) FROM doc_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id)+1);
 
END;

CREATE TRIGGER rda_ref_insert BEFORE INSERT ON receipt_arrival_report_ref BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE NOT EXISTS(SELECT 1 FROM doc_header h JOIN receipt_arrival a ON a.org_id=h.org_id AND a.project_id=h.project_id AND a.id=h.id WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.id=NEW.header_id AND h.status='DRAFT') OR NEW.content_version<>(SELECT COALESCE(MAX(r.content_version),0) FROM receipt_arrival_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id)+1 OR NOT EXISTS(SELECT 1 FROM receipt_arrival_revision_line l JOIN evidence_record r ON r.org_id=l.org_id AND r.project_id=l.project_id AND r.source_supplier_id=l.supplier_id AND r.manufacturer_id=l.actual_manufacturer_id AND r.sku_id=l.sku_id AND r.batch_no=l.batch_no AND r.production_date=l.production_date AND r.scope_kind='PRODUCTION_BATCH'
 JOIN evidence_event e ON e.org_id=r.org_id AND e.project_id=r.project_id AND e.record_id=r.id AND e.version=NEW.evidence_version
 WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id AND r.id=NEW.record_id AND r.type=NEW.type AND e.revision=NEW.recorded_revision AND e.after_state=NEW.recorded_review_state AND e.after_state<>'DRAFT'
 AND e.revision=(SELECT MAX(x.revision) FROM evidence_event x WHERE x.org_id=e.org_id AND x.project_id=e.project_id AND x.record_id=e.record_id AND x.version=e.version));
 
END;

CREATE TRIGGER rda_rev_seal BEFORE INSERT ON receipt_arrival_revision BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE NOT EXISTS(SELECT 1 FROM doc_header h JOIN receipt_arrival a ON a.org_id=h.org_id AND a.project_id=h.project_id AND a.id=h.id WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.id=NEW.header_id AND h.status='DRAFT' AND ((NEW.content_version=1 AND NEW.created_header_version=1 AND h.version=1 AND NEW.revision_day=a.capture_day) OR (NEW.content_version>1 AND NEW.created_header_version=h.version+1))) OR NEW.content_version<>(SELECT COALESCE(MAX(r.content_version),0) FROM receipt_arrival_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id)+1 OR NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='WAREHOUSE'
 JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='receipt.record'
 JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id
 JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=(SELECT a.warehouse_id FROM receipt_arrival a WHERE a.org_id=NEW.org_id AND a.project_id=NEW.project_id AND a.id=NEW.header_id)
 WHERE u.org_id=NEW.org_id AND u.id=(SELECT a.maker_id FROM receipt_arrival a WHERE a.org_id=NEW.org_id AND a.project_id=NEW.project_id AND a.id=NEW.header_id) AND u.enabled=1) OR (SELECT COUNT(*) FROM receipt_arrival_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version)<>NEW.line_count OR (SELECT MIN(l.position) FROM receipt_arrival_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version)<>1 OR (SELECT MAX(l.position) FROM receipt_arrival_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version)<>NEW.line_count OR NEW.revision_day<(SELECT a.capture_day FROM receipt_arrival a WHERE a.org_id=NEW.org_id AND a.project_id=NEW.project_id AND a.id=NEW.header_id) OR (NEW.revision_day>(SELECT a.capture_day FROM receipt_arrival a WHERE a.org_id=NEW.org_id AND a.project_id=NEW.project_id AND a.id=NEW.header_id) AND (NEW.correction_reason IS NULL OR NEW.correction_reason<>'OBSERVATION_CORRECTION'
 OR (SELECT COUNT(*) FROM receipt_arrival_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version-1)<>NEW.line_count
 OR EXISTS(SELECT 1 FROM receipt_arrival_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND NOT EXISTS(SELECT 1 FROM receipt_arrival_revision_line p WHERE p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.header_id AND p.content_version=l.content_version-1 AND p.line_id=l.line_id)))) OR EXISTS(SELECT 1 FROM receipt_arrival_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND NOT EXISTS(SELECT 1 FROM doc_line a WHERE a.org_id=l.org_id AND a.project_id=l.project_id AND a.header_id=l.header_id AND a.id=l.line_id AND a.line_no=l.line_no));
 
END;

CREATE TRIGGER rda_guard_insert BEFORE INSERT ON receipt_source_guard BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE NEW.generation<>1 OR NOT EXISTS(SELECT 1 FROM purchase_order p JOIN doc_header h ON h.org_id=p.org_id AND h.project_id=p.project_id AND h.id=p.id AND h.doc_type=p.doc_type AND h.maker_id=p.maker_id JOIN purchase_order_event e ON e.org_id=h.org_id AND e.project_id=h.project_id AND e.header_id=h.id AND e.header_version=h.version WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.id=NEW.po_id AND h.status='APPROVED' AND e.operation='APPROVE' AND e.content_version=NEW.po_content_version) OR EXISTS(SELECT 1 FROM receipt_source_guard g WHERE g.org_id=NEW.org_id AND g.project_id=NEW.project_id AND g.po_id=NEW.po_id AND g.po_content_version=NEW.po_content_version AND g.source_line_id=NEW.source_line_id);
 
END;

CREATE TRIGGER rda_guard_update BEFORE UPDATE ON receipt_source_guard BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE NOT (OLD.org_id=NEW.org_id AND OLD.project_id=NEW.project_id AND OLD.po_id=NEW.po_id AND OLD.po_content_version=NEW.po_content_version AND OLD.source_line_id=NEW.source_line_id AND NEW.generation=OLD.generation+1);
 
END;

CREATE TRIGGER rda_guard_delete BEFORE DELETE ON receipt_source_guard BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE TRUE;
 
END;

CREATE TRIGGER rda_fact_insert BEFORE INSERT ON receipt_arrival_fact BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE NOT EXISTS(SELECT 1 FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id AND h.status='SUBMITTED' AND NEW.approval_header_version=h.version+1 AND l.content_version=(SELECT MAX(r.content_version) FROM receipt_arrival_revision r WHERE r.org_id=l.org_id AND r.project_id=l.project_id AND r.header_id=l.header_id));
 UPDATE receipt_source_guard SET generation=generation+1 WHERE receipt_source_guard.org_id=(SELECT l.org_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id) AND receipt_source_guard.project_id=(SELECT l.project_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id) AND receipt_source_guard.po_id=(SELECT l.po_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id) AND receipt_source_guard.po_content_version=(SELECT l.po_content_version FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id) AND receipt_source_guard.source_line_id=(SELECT l.source_line_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id);
 INSERT INTO receipt_source_guard(org_id,project_id,po_id,po_content_version,source_line_id,generation) SELECT (SELECT l.org_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id),(SELECT l.project_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id),(SELECT l.po_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id),(SELECT l.po_content_version FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id),(SELECT l.source_line_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id),1 WHERE NOT EXISTS(SELECT 1 FROM receipt_source_guard WHERE receipt_source_guard.org_id=(SELECT l.org_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id) AND receipt_source_guard.project_id=(SELECT l.project_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id) AND receipt_source_guard.po_id=(SELECT l.po_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id) AND receipt_source_guard.po_content_version=(SELECT l.po_content_version FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id) AND receipt_source_guard.source_line_id=(SELECT l.source_line_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id));
 SELECT RAISE(ABORT,'Receipt arrival allowance exceeded') WHERE (SELECT COALESCE(SUM(x.arrived_base_qty_e3),0) FROM receipt_arrival_fact f JOIN receipt_arrival_revision_line x ON f.org_id=x.org_id AND f.project_id=x.project_id AND f.header_id=x.header_id AND f.content_version=x.content_version AND f.line_id=x.line_id WHERE x.org_id=(SELECT l.org_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id) AND x.project_id=(SELECT l.project_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id) AND x.po_id=(SELECT l.po_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id) AND x.po_content_version=(SELECT l.po_content_version FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id) AND x.source_line_id=(SELECT l.source_line_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id))>(SELECT p.base_qty_e3 FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id) OR (SELECT l.arrived_base_qty_e3 FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id)>(SELECT p.base_qty_e3 FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id)-(SELECT COALESCE(SUM(x.arrived_base_qty_e3),0) FROM receipt_arrival_fact f JOIN receipt_arrival_revision_line x ON f.org_id=x.org_id AND f.project_id=x.project_id AND f.header_id=x.header_id AND f.content_version=x.content_version AND f.line_id=x.line_id WHERE x.org_id=(SELECT l.org_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id) AND x.project_id=(SELECT l.project_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id) AND x.po_id=(SELECT l.po_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id) AND x.po_content_version=(SELECT l.po_content_version FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id) AND x.source_line_id=(SELECT l.source_line_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id));
END;

CREATE TRIGGER rda_lot_insert BEFORE INSERT ON production_lot BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE NOT EXISTS(SELECT 1 FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id
 WHERE l.org_id=NEW.org_id AND l.project_id=NEW.origin_project_id AND l.header_id=NEW.origin_header_id AND l.content_version=NEW.origin_content_version AND l.line_id=NEW.origin_line_id
 AND h.status='SUBMITTED' AND l.sku_id=NEW.sku_id AND l.actual_manufacturer_id=NEW.manufacturer_id AND l.batch_no=NEW.batch_no AND l.production_date=NEW.production_date AND l.expiry_exclusive=NEW.expiry_exclusive AND l.production_date<=a.capture_day);
 
END;

CREATE TRIGGER rda_event_insert BEFORE INSERT ON receipt_arrival_event BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE NEW.header_version<>(SELECT COALESCE(MAX(e.header_version),0) FROM receipt_arrival_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.header_id=NEW.header_id)+1 OR NEW.content_version<>(SELECT COALESCE(MAX(r.content_version),0) FROM receipt_arrival_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id) OR NEW.occurred_ms<(SELECT a.captured_ms FROM receipt_arrival a WHERE a.org_id=NEW.org_id AND a.project_id=NEW.project_id AND a.id=NEW.header_id) OR NEW.occurred_ms<(SELECT COALESCE(MAX(x.occurred_ms),0) FROM receipt_arrival_event x WHERE x.org_id=NEW.org_id AND x.project_id=NEW.project_id AND x.header_id=NEW.header_id) OR NOT EXISTS(SELECT 1 FROM doc_header h JOIN receipt_arrival a ON a.org_id=h.org_id AND a.project_id=h.project_id AND a.id=h.id WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.id=NEW.header_id AND ((NEW.operation='CREATED' AND h.status='DRAFT' AND h.version=1 AND NEW.occurred_ms=a.captured_ms) OR (NEW.operation<>'CREATED' AND h.status=NEW.before_state AND h.version=NEW.header_version-1)))
 OR (NEW.operation IN ('CREATED','REVISED','SUBMIT') AND (NEW.actor_id<>(SELECT a.maker_id FROM receipt_arrival a WHERE a.org_id=NEW.org_id AND a.project_id=NEW.project_id AND a.id=NEW.header_id) OR NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='WAREHOUSE'
 JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='receipt.record'
 JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id
 JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=(SELECT a.warehouse_id FROM receipt_arrival a WHERE a.org_id=NEW.org_id AND a.project_id=NEW.project_id AND a.id=NEW.header_id)
 WHERE u.org_id=NEW.org_id AND u.id=(SELECT a.maker_id FROM receipt_arrival a WHERE a.org_id=NEW.org_id AND a.project_id=NEW.project_id AND a.id=NEW.header_id) AND u.enabled=1)))
 OR (NEW.operation IN ('APPROVE','REVIEW_RETURN') AND (NEW.actor_id=(SELECT a.maker_id FROM receipt_arrival a WHERE a.org_id=NEW.org_id AND a.project_id=NEW.project_id AND a.id=NEW.header_id) OR NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='OWNER' JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='receipt.approve' WHERE u.org_id=NEW.org_id AND u.id=NEW.actor_id AND u.enabled=1)))
 OR (NEW.operation IN ('CREATED','REVISED') AND NOT EXISTS(SELECT 1 FROM receipt_arrival_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id AND r.content_version=NEW.content_version AND r.created_header_version=NEW.header_version AND r.creation_operation=NEW.operation AND r.revision_day=strftime('%Y-%m-%d',NEW.occurred_ms/1000,'unixepoch','+8 hours') AND COALESCE(r.correction_reason,'')=COALESCE(NEW.reason,'')))
 OR (NEW.operation='APPROVE' AND (NEW.recorder_eligibility_changed<>CASE WHEN EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='WAREHOUSE'
 JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='receipt.record'
 JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id
 JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=(SELECT a.warehouse_id FROM receipt_arrival a WHERE a.org_id=NEW.org_id AND a.project_id=NEW.project_id AND a.id=NEW.header_id)
 WHERE u.org_id=NEW.org_id AND u.id=(SELECT a.maker_id FROM receipt_arrival a WHERE a.org_id=NEW.org_id AND a.project_id=NEW.project_id AND a.id=NEW.header_id) AND u.enabled=1) THEN 0 ELSE 1 END OR (SELECT COUNT(*) FROM receipt_arrival_fact f WHERE f.org_id=NEW.org_id AND f.project_id=NEW.project_id AND f.header_id=NEW.header_id AND f.content_version=NEW.content_version)<>(SELECT r.line_count FROM receipt_arrival_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id AND r.content_version=NEW.content_version) OR EXISTS(SELECT 1 FROM receipt_arrival_fact f JOIN receipt_arrival_revision_line l ON f.org_id=l.org_id AND f.project_id=l.project_id AND f.header_id=l.header_id AND f.content_version=l.content_version AND f.line_id=l.line_id JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id
 WHERE f.org_id=NEW.org_id AND f.project_id=NEW.project_id AND f.header_id=NEW.header_id AND f.content_version=NEW.content_version AND (f.approval_header_version<>NEW.header_version OR f.lot_identity_state<>(CASE WHEN l.actual_manufacturer_id IS NULL THEN 'MANUFACTURER_UNKNOWN'
 WHEN p.expected_manufacturer_id IS NOT NULL AND l.actual_manufacturer_id<>p.expected_manufacturer_id THEN 'VARIATION_REQUIRED'
 WHEN NOT EXISTS(SELECT 1 FROM supplier_manufacturer ch JOIN manufacturer mf ON mf.org_id=ch.org_id AND mf.id=ch.manufacturer_id
 JOIN supplier sp ON sp.org_id=ch.org_id AND sp.id=ch.supplier_id JOIN project_supplier ps ON ps.org_id=sp.org_id AND ps.supplier_id=sp.id AND ps.project_id=l.project_id
 JOIN project_sku sk ON sk.org_id=l.org_id AND sk.project_id=l.project_id AND sk.sku_id=l.sku_id
 JOIN sku k ON k.org_id=sk.org_id AND k.id=sk.sku_id
 JOIN project_profile pr ON pr.org_id=l.org_id AND pr.project_id=l.project_id
 WHERE ch.org_id=l.org_id AND ch.supplier_id=l.supplier_id AND ch.manufacturer_id=l.actual_manufacturer_id AND mf.status='ACTIVE' AND sp.status='ACTIVE' AND k.status='ACTIVE' AND ch.status='ACTIVE' AND ch.valid_from<=strftime('%Y-%m-%d',NEW.occurred_ms/1000,'unixepoch','+8 hours') AND (ch.valid_until_exclusive IS NULL OR ch.valid_until_exclusive>strftime('%Y-%m-%d',NEW.occurred_ms/1000,'unixepoch','+8 hours')) AND ps.status='ACTIVE' AND ps.valid_from<=strftime('%Y-%m-%d',NEW.occurred_ms/1000,'unixepoch','+8 hours') AND (ps.valid_until_exclusive IS NULL OR ps.valid_until_exclusive>strftime('%Y-%m-%d',NEW.occurred_ms/1000,'unixepoch','+8 hours')) AND sk.status='ACTIVE' AND sk.valid_from<=strftime('%Y-%m-%d',NEW.occurred_ms/1000,'unixepoch','+8 hours') AND (sk.valid_until_exclusive IS NULL OR sk.valid_until_exclusive>strftime('%Y-%m-%d',NEW.occurred_ms/1000,'unixepoch','+8 hours')) AND pr.status='ACTIVE' AND pr.valid_from<=strftime('%Y-%m-%d',NEW.occurred_ms/1000,'unixepoch','+8 hours') AND (pr.valid_until_exclusive IS NULL OR pr.valid_until_exclusive>strftime('%Y-%m-%d',NEW.occurred_ms/1000,'unixepoch','+8 hours'))) THEN 'CHANNEL_UNVERIFIED'
 WHEN l.batch_no IS NULL THEN 'BATCH_UNKNOWN'
 WHEN l.production_date IS NULL OR l.expiry_exclusive IS NULL THEN 'DATE_UNKNOWN'
 WHEN (l.production_date>a.capture_day OR l.expiry_exclusive<=l.production_date) THEN 'DATE_INCONSISTENT'
 WHEN EXISTS(SELECT 1 FROM production_lot k WHERE k.org_id=l.org_id AND k.manufacturer_id=l.actual_manufacturer_id AND k.sku_id=l.sku_id AND k.batch_no=l.batch_no AND (k.production_date<>l.production_date OR k.expiry_exclusive<>l.expiry_exclusive)) THEN 'LOT_CONFLICT'
 ELSE 'IDENTIFIED' END) OR f.expiry_at_arrival<>(CASE WHEN (l.production_date>a.capture_day OR l.expiry_exclusive<=l.production_date) THEN 'INVALID' WHEN l.expiry_exclusive IS NULL THEN 'UNKNOWN' WHEN a.capture_day>=l.expiry_exclusive THEN 'EXPIRED_AT_ARRIVAL' ELSE 'CURRENT_AT_ARRIVAL' END)
 OR (f.lot_identity_state='IDENTIFIED' AND NOT EXISTS(SELECT 1 FROM production_lot k WHERE k.id=f.lot_id AND k.org_id=l.org_id AND k.manufacturer_id=l.actual_manufacturer_id AND k.sku_id=l.sku_id AND k.batch_no=l.batch_no AND k.production_date=l.production_date AND k.expiry_exclusive=l.expiry_exclusive))))));
 
END;

CREATE TRIGGER rda_event_advance AFTER INSERT ON receipt_arrival_event BEGIN
 UPDATE doc_header SET status=NEW.after_state,version=NEW.header_version,approver_id=CASE WHEN NEW.operation='APPROVE' THEN NEW.actor_id ELSE NULL END WHERE id=NEW.header_id AND org_id=NEW.org_id AND project_id=NEW.project_id AND NEW.operation<>'CREATED';
END;

CREATE TRIGGER rda_no_posting BEFORE INSERT ON posting_event BEGIN
 SELECT RAISE(ABORT,'Invalid receipt arrival invariant') WHERE EXISTS(SELECT 1 FROM doc_line l JOIN receipt_arrival a ON a.id=l.header_id AND a.org_id=l.org_id AND a.project_id=l.project_id WHERE l.id=NEW.source_line_id AND l.org_id=NEW.org_id AND l.project_id=NEW.project_id);
 
END;
COMMIT;
