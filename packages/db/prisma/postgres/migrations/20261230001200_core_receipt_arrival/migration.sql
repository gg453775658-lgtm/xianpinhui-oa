-- OA-013-D1: immutable physical arrival, scoped report references and company production identity. NO posting or food-safety approval.

BEGIN;
CREATE UNIQUE INDEX rda_src_plan_uk ON purchase_order_revision(org_id,project_id,header_id,content_version,supplier_id,warehouse_id);
CREATE UNIQUE INDEX rda_src_line_uk ON purchase_order_revision_line(org_id,project_id,header_id,content_version,line_id,supplier_id,sku_id,base_unit_id,base_unit_version);
CREATE TABLE receipt_arrival (
 id TEXT NOT NULL CHECK(id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 doc_type TEXT NOT NULL CHECK(doc_type IN ('PURCHASE_RECEIPT')),
 maker_id TEXT NOT NULL,
 initial_header_version INTEGER NOT NULL CHECK(initial_header_version BETWEEN 1 AND 1),
 po_id TEXT NOT NULL,
 po_content_version INTEGER NOT NULL CHECK(po_content_version BETWEEN 1 AND 2147483647),
 po_approval_version INTEGER NOT NULL CHECK(po_approval_version BETWEEN 1 AND 2147483647),
 po_approval_operation TEXT NOT NULL CHECK(po_approval_operation IN ('APPROVE')),
 supplier_id TEXT NOT NULL,
 warehouse_id TEXT NOT NULL,
 capture_day TEXT NOT NULL CHECK(length(capture_day)=10 AND capture_day>='0001-01-01' AND capture_day<='9999-12-31' AND capture_day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND to_char(capture_day::date,'YYYY-MM-DD')=capture_day),
 captured_ms BIGINT NOT NULL CHECK(captured_ms BETWEEN 0 AND 253402185599999),
 CONSTRAINT rda_receiptarrival_pk PRIMARY KEY(id),
 CONSTRAINT rda_id_scope_uk UNIQUE(org_id,project_id,id),
 CONSTRAINT rda_po_scope_uk UNIQUE(org_id,project_id,id,po_id,po_content_version,supplier_id),
 CHECK(capture_day = to_char(to_timestamp(captured_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD'))
);
CREATE TABLE receipt_arrival_revision (
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 header_id TEXT NOT NULL,
 content_version INTEGER NOT NULL CHECK(content_version BETWEEN 1 AND 2147483647),
 created_header_version INTEGER NOT NULL CHECK(created_header_version BETWEEN 1 AND 2147483647),
 creation_operation TEXT NOT NULL CHECK(creation_operation IN ('CREATED','REVISED')),
 revision_day TEXT NOT NULL CHECK(length(revision_day)=10 AND revision_day>='0001-01-01' AND revision_day<='9999-12-31' AND revision_day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND to_char(revision_day::date,'YYYY-MM-DD')=revision_day),
 correction_reason TEXT CHECK(correction_reason IS NULL OR (correction_reason IN ('OBSERVATION_CORRECTION'))),
 line_count INTEGER NOT NULL CHECK(line_count BETWEEN 1 AND 200),
 CONSTRAINT rda_receiptarrivalrevision_pk PRIMARY KEY(org_id,project_id,header_id,content_version),
 CONSTRAINT rda_rev_created_uk UNIQUE(org_id,project_id,header_id,created_header_version),
 CHECK(((content_version=1 AND created_header_version=1 AND creation_operation='CREATED' AND correction_reason IS NULL) OR (content_version>1 AND created_header_version>=content_version AND creation_operation='REVISED')))
);
CREATE TABLE receipt_arrival_revision_line (
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 header_id TEXT NOT NULL,
 content_version INTEGER NOT NULL CHECK(content_version BETWEEN 1 AND 2147483647),
 line_id TEXT NOT NULL,
 line_no INTEGER NOT NULL CHECK(line_no BETWEEN 1 AND 2147483647),
 position INTEGER NOT NULL CHECK(position BETWEEN 1 AND 200),
 po_id TEXT NOT NULL,
 po_content_version INTEGER NOT NULL CHECK(po_content_version BETWEEN 1 AND 2147483647),
 source_line_id TEXT NOT NULL,
 supplier_id TEXT NOT NULL,
 sku_id TEXT NOT NULL,
 base_unit_id TEXT NOT NULL,
 base_unit_version BIGINT NOT NULL CHECK(base_unit_version BETWEEN 1 AND 9223372036854775807),
 arrived_base_qty_e3 BIGINT NOT NULL CHECK(arrived_base_qty_e3 BETWEEN 1 AND 9223372036854775807),
 rejected_base_qty_e3 BIGINT NOT NULL CHECK(rejected_base_qty_e3 BETWEEN 0 AND 9223372036854775807),
 custody_base_qty_e3 BIGINT NOT NULL CHECK(custody_base_qty_e3 BETWEEN 0 AND 9223372036854775807),
 rejection_reason TEXT CHECK(rejection_reason IS NULL OR (rejection_reason IN ('DAMAGED_PACKAGING','TEMPERATURE_OR_CONDITION','EXPIRED','LABEL_OR_EVIDENCE_MISSING','MANUFACTURER_VARIATION','OTHER_REJECTION'))),
 actual_manufacturer_id TEXT,
 batch_no TEXT COLLATE "C" CHECK(batch_no IS NULL OR (length(batch_no) BETWEEN 1 AND 128 AND btrim(batch_no)=batch_no AND batch_no !~ '[[:cntrl:]]' AND normalize(batch_no,NFC)=batch_no)),
 production_date TEXT CHECK(production_date IS NULL OR (length(production_date)=10 AND production_date>='0001-01-01' AND production_date<='9999-12-31' AND production_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND to_char(production_date::date,'YYYY-MM-DD')=production_date)),
 label_end_date TEXT CHECK(label_end_date IS NULL OR (length(label_end_date)=10 AND label_end_date>='0001-01-01' AND label_end_date<='9999-12-31' AND label_end_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND to_char(label_end_date::date,'YYYY-MM-DD')=label_end_date)),
 label_end_boundary TEXT CHECK(label_end_boundary IS NULL OR (label_end_boundary IN ('INCLUSIVE_DATE','EXCLUSIVE_DATE'))),
 expiry_exclusive TEXT CHECK(expiry_exclusive IS NULL OR (length(expiry_exclusive)=10 AND expiry_exclusive>='0001-01-01' AND expiry_exclusive<='9999-12-31' AND expiry_exclusive ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND to_char(expiry_exclusive::date,'YYYY-MM-DD')=expiry_exclusive)),
 CONSTRAINT rda_receiptarrivalrevisionline_pk PRIMARY KEY(org_id,project_id,header_id,content_version,line_id),
 CONSTRAINT rda_line_position_uk UNIQUE(org_id,project_id,header_id,content_version,position),
 CHECK(rejected_base_qty_e3<=arrived_base_qty_e3 AND custody_base_qty_e3=arrived_base_qty_e3-rejected_base_qty_e3),
 CHECK(((rejected_base_qty_e3=0 AND rejection_reason IS NULL) OR (rejected_base_qty_e3>0 AND rejection_reason IS NOT NULL))),
 CHECK((((label_end_date IS NULL OR label_end_boundary IS NULL) AND expiry_exclusive IS NULL) OR (label_end_date IS NOT NULL AND label_end_boundary IS NOT NULL AND expiry_exclusive IS NOT NULL AND ((label_end_boundary='EXCLUSIVE_DATE' AND expiry_exclusive=label_end_date) OR (label_end_boundary='INCLUSIVE_DATE' AND label_end_date<'9999-12-31' AND COALESCE(expiry_exclusive=CASE WHEN label_end_date<'9999-12-31' THEN to_char(label_end_date::date+1,'YYYY-MM-DD') ELSE NULL END,FALSE))))))
);
CREATE TABLE receipt_arrival_event (
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 header_id TEXT NOT NULL,
 header_version INTEGER NOT NULL CHECK(header_version BETWEEN 1 AND 2147483647),
 content_version INTEGER NOT NULL CHECK(content_version BETWEEN 1 AND 2147483647),
 actor_id TEXT NOT NULL,
 operation TEXT NOT NULL CHECK(operation IN ('CREATED','REVISED','SUBMIT','APPROVE','REVIEW_RETURN')),
 before_state TEXT NOT NULL CHECK(before_state IN ('NONE','DRAFT','SUBMITTED')),
 after_state TEXT NOT NULL CHECK(after_state IN ('DRAFT','SUBMITTED','APPROVED')),
 reason TEXT CHECK(reason IS NULL OR (reason IN ('SOURCE_OR_QUANTITY','IDENTITY_OR_DATE','DUPLICATE_OR_WRONG_OBSERVATION','OTHER_REVIEW','OBSERVATION_CORRECTION'))),
 recorder_eligibility_changed INTEGER NOT NULL CHECK(recorder_eligibility_changed BETWEEN 0 AND 1),
 request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 occurred_ms BIGINT NOT NULL CHECK(occurred_ms BETWEEN 0 AND 253402185599999),
 CONSTRAINT rda_receiptarrivalevent_pk PRIMARY KEY(org_id,project_id,header_id,header_version),
 CONSTRAINT rda_event_req_uk UNIQUE(request_id),
 CONSTRAINT rda_event_content_uk UNIQUE(org_id,project_id,header_id,header_version,content_version,operation),
 CONSTRAINT rda_event_actor_uk UNIQUE(org_id,project_id,header_id,header_version,actor_id,operation),
 CHECK(((operation='CREATED' AND before_state='NONE' AND after_state='DRAFT' AND header_version=1 AND content_version=1 AND reason IS NULL) OR (operation='REVISED' AND before_state='DRAFT' AND after_state='DRAFT' AND header_version>1 AND (reason IS NULL OR reason='OBSERVATION_CORRECTION')) OR (operation='SUBMIT' AND before_state='DRAFT' AND after_state='SUBMITTED' AND reason IS NULL) OR (operation='APPROVE' AND before_state='SUBMITTED' AND after_state='APPROVED' AND reason IS NULL) OR (operation='REVIEW_RETURN' AND before_state='SUBMITTED' AND after_state='DRAFT' AND reason IS NOT NULL AND reason IN ('SOURCE_OR_QUANTITY','IDENTITY_OR_DATE','DUPLICATE_OR_WRONG_OBSERVATION','OTHER_REVIEW')))),
 CHECK(operation='APPROVE' OR recorder_eligibility_changed=0)
);
CREATE TABLE receipt_arrival_command (
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 header_id TEXT NOT NULL,
 header_version INTEGER NOT NULL CHECK(header_version BETWEEN 1 AND 2147483647),
 actor_id TEXT NOT NULL,
 operation TEXT NOT NULL CHECK(operation IN ('CREATED','REVISED','SUBMIT','APPROVE','REVIEW_RETURN')),
 idem_key TEXT NOT NULL CHECK(idem_key ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$'),
 request_hash TEXT NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 CONSTRAINT rda_receiptarrivalcommand_pk PRIMARY KEY(org_id,project_id,actor_id,operation,idem_key),
 CONSTRAINT rda_cmd_event_uk UNIQUE(org_id,project_id,header_id,header_version)
);
CREATE TABLE receipt_arrival_report_ref (
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 header_id TEXT NOT NULL,
 content_version INTEGER NOT NULL CHECK(content_version BETWEEN 1 AND 2147483647),
 line_id TEXT NOT NULL,
 type TEXT NOT NULL CHECK(type IN ('INSPECTION_REPORT','CONFORMITY_CERTIFICATE')),
 record_id TEXT NOT NULL,
 evidence_version BIGINT NOT NULL CHECK(evidence_version BETWEEN 1 AND 9223372036854775807),
 recorded_revision BIGINT NOT NULL CHECK(recorded_revision BETWEEN 1 AND 9223372036854775807),
 recorded_review_state TEXT NOT NULL CHECK(recorded_review_state IN ('SUBMITTED','APPROVED','REJECTED','REVOKED')),
 CONSTRAINT rda_receiptarrivalreportref_pk PRIMARY KEY(org_id,project_id,header_id,content_version,line_id,type)
);
CREATE TABLE receipt_source_guard (
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 po_id TEXT NOT NULL,
 po_content_version INTEGER NOT NULL CHECK(po_content_version BETWEEN 1 AND 2147483647),
 source_line_id TEXT NOT NULL,
 generation BIGINT NOT NULL CHECK(generation BETWEEN 1 AND 9223372036854775807),
 CONSTRAINT rda_receiptsourceguard_pk PRIMARY KEY(org_id,project_id,po_id,po_content_version,source_line_id)
);
CREATE TABLE production_lot (
 id TEXT NOT NULL CHECK(id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 org_id TEXT NOT NULL,
 manufacturer_id TEXT NOT NULL,
 sku_id TEXT NOT NULL,
 batch_no TEXT COLLATE "C" NOT NULL CHECK(length(batch_no) BETWEEN 1 AND 128 AND btrim(batch_no)=batch_no AND batch_no !~ '[[:cntrl:]]' AND normalize(batch_no,NFC)=batch_no),
 production_date TEXT NOT NULL CHECK(length(production_date)=10 AND production_date>='0001-01-01' AND production_date<='9999-12-31' AND production_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND to_char(production_date::date,'YYYY-MM-DD')=production_date),
 expiry_exclusive TEXT NOT NULL CHECK(length(expiry_exclusive)=10 AND expiry_exclusive>='0001-01-01' AND expiry_exclusive<='9999-12-31' AND expiry_exclusive ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND to_char(expiry_exclusive::date,'YYYY-MM-DD')=expiry_exclusive),
 origin_project_id TEXT NOT NULL,
 origin_header_id TEXT NOT NULL,
 origin_content_version INTEGER NOT NULL CHECK(origin_content_version BETWEEN 1 AND 2147483647),
 origin_line_id TEXT NOT NULL,
 CONSTRAINT rda_productionlot_pk PRIMARY KEY(id),
 CONSTRAINT rda_lot_org_id_uk UNIQUE(org_id,id),
 CONSTRAINT rda_lot_identity_uk UNIQUE(org_id,manufacturer_id,sku_id,batch_no),
 CHECK(expiry_exclusive>production_date)
);
CREATE TABLE receipt_arrival_fact (
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 header_id TEXT NOT NULL,
 content_version INTEGER NOT NULL CHECK(content_version BETWEEN 1 AND 2147483647),
 line_id TEXT NOT NULL,
 approval_header_version INTEGER NOT NULL CHECK(approval_header_version BETWEEN 1 AND 2147483647),
 approval_operation TEXT NOT NULL CHECK(approval_operation IN ('APPROVE')),
 lot_id TEXT,
 lot_identity_state TEXT NOT NULL CHECK(lot_identity_state IN ('MANUFACTURER_UNKNOWN','VARIATION_REQUIRED','CHANNEL_UNVERIFIED','BATCH_UNKNOWN','DATE_UNKNOWN','DATE_INCONSISTENT','LOT_CONFLICT','IDENTIFIED')),
 expiry_at_arrival TEXT NOT NULL CHECK(expiry_at_arrival IN ('UNKNOWN','INVALID','CURRENT_AT_ARRIVAL','EXPIRED_AT_ARRIVAL')),
 CONSTRAINT rda_receiptarrivalfact_pk PRIMARY KEY(org_id,project_id,header_id,content_version,line_id),
 CONSTRAINT rda_fact_lot_origin_uk UNIQUE(org_id,project_id,header_id,content_version,line_id,lot_id),
 CHECK(((lot_identity_state='IDENTIFIED' AND lot_id IS NOT NULL) OR (lot_identity_state<>'IDENTIFIED' AND lot_id IS NULL)))
);
ALTER TABLE receipt_arrival ADD CONSTRAINT rda_project_fk FOREIGN KEY(org_id,project_id) REFERENCES project_profile(org_id,project_id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE receipt_arrival ADD CONSTRAINT rda_maker_fk FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE receipt_arrival ADD CONSTRAINT rda_head_fk FOREIGN KEY(org_id,project_id,id,doc_type,maker_id) REFERENCES doc_header(org_id,project_id,id,doc_type,maker_id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE receipt_arrival ADD CONSTRAINT rda_src_plan_fk FOREIGN KEY(org_id,project_id,po_id,po_content_version,supplier_id,warehouse_id) REFERENCES purchase_order_revision(org_id,project_id,header_id,content_version,supplier_id,warehouse_id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE receipt_arrival ADD CONSTRAINT rda_src_approve_fk FOREIGN KEY(org_id,project_id,po_id,po_approval_version,po_content_version,po_approval_operation) REFERENCES purchase_order_event(org_id,project_id,header_id,header_version,content_version,operation) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE receipt_arrival ADD CONSTRAINT rda_initial_fk FOREIGN KEY(org_id,project_id,id,initial_header_version) REFERENCES receipt_arrival_event(org_id,project_id,header_id,header_version) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE receipt_arrival_revision ADD CONSTRAINT rda_rev_head_fk FOREIGN KEY(org_id,project_id,header_id) REFERENCES receipt_arrival(org_id,project_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE receipt_arrival_revision ADD CONSTRAINT rda_rev_event_fk FOREIGN KEY(org_id,project_id,header_id,created_header_version,content_version,creation_operation) REFERENCES receipt_arrival_event(org_id,project_id,header_id,header_version,content_version,operation) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE receipt_arrival_revision_line ADD CONSTRAINT rda_line_rev_fk FOREIGN KEY(org_id,project_id,header_id,content_version) REFERENCES receipt_arrival_revision(org_id,project_id,header_id,content_version) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE receipt_arrival_revision_line ADD CONSTRAINT rda_line_src_head_fk FOREIGN KEY(org_id,project_id,header_id,po_id,po_content_version,supplier_id) REFERENCES receipt_arrival(org_id,project_id,id,po_id,po_content_version,supplier_id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE receipt_arrival_revision_line ADD CONSTRAINT rda_line_src_fk FOREIGN KEY(org_id,project_id,po_id,po_content_version,source_line_id,supplier_id,sku_id,base_unit_id,base_unit_version) REFERENCES purchase_order_revision_line(org_id,project_id,header_id,content_version,line_id,supplier_id,sku_id,base_unit_id,base_unit_version) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE receipt_arrival_revision_line ADD CONSTRAINT rda_line_anchor_fk FOREIGN KEY(org_id,project_id,header_id,line_id,line_no) REFERENCES doc_line(org_id,project_id,header_id,id,line_no) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE receipt_arrival_revision_line ADD CONSTRAINT rda_line_mfr_fk FOREIGN KEY(org_id,actual_manufacturer_id) REFERENCES manufacturer(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE receipt_arrival_event ADD CONSTRAINT rda_event_rev_fk FOREIGN KEY(org_id,project_id,header_id,content_version) REFERENCES receipt_arrival_revision(org_id,project_id,header_id,content_version) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE receipt_arrival_event ADD CONSTRAINT rda_event_actor_fk FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE receipt_arrival_event ADD CONSTRAINT rda_event_cmd_fk FOREIGN KEY(org_id,project_id,header_id,header_version) REFERENCES receipt_arrival_command(org_id,project_id,header_id,header_version) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE receipt_arrival_command ADD CONSTRAINT rda_cmd_event_fk FOREIGN KEY(org_id,project_id,header_id,header_version,actor_id,operation) REFERENCES receipt_arrival_event(org_id,project_id,header_id,header_version,actor_id,operation) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE receipt_arrival_report_ref ADD CONSTRAINT rda_ref_line_fk FOREIGN KEY(org_id,project_id,header_id,content_version,line_id) REFERENCES receipt_arrival_revision_line(org_id,project_id,header_id,content_version,line_id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE receipt_arrival_report_ref ADD CONSTRAINT rda_ref_version_fk FOREIGN KEY(org_id,project_id,record_id,evidence_version) REFERENCES evidence_version(org_id,project_id,record_id,version) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE receipt_arrival_report_ref ADD CONSTRAINT rda_ref_event_fk FOREIGN KEY(org_id,project_id,record_id,evidence_version,recorded_revision) REFERENCES evidence_event(org_id,project_id,record_id,version,revision) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE receipt_source_guard ADD CONSTRAINT rda_guard_src_fk FOREIGN KEY(org_id,project_id,po_id,po_content_version,source_line_id) REFERENCES purchase_order_revision_line(org_id,project_id,header_id,content_version,line_id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE production_lot ADD CONSTRAINT rda_lot_mfr_fk FOREIGN KEY(org_id,manufacturer_id) REFERENCES manufacturer(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE production_lot ADD CONSTRAINT rda_lot_sku_fk FOREIGN KEY(org_id,sku_id) REFERENCES sku(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE production_lot ADD CONSTRAINT rda_lot_origin_fk FOREIGN KEY(org_id,origin_project_id,origin_header_id,origin_content_version,origin_line_id,id) REFERENCES receipt_arrival_fact(org_id,project_id,header_id,content_version,line_id,lot_id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE receipt_arrival_fact ADD CONSTRAINT rda_fact_line_fk FOREIGN KEY(org_id,project_id,header_id,content_version,line_id) REFERENCES receipt_arrival_revision_line(org_id,project_id,header_id,content_version,line_id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE receipt_arrival_fact ADD CONSTRAINT rda_fact_approve_fk FOREIGN KEY(org_id,project_id,header_id,approval_header_version,content_version,approval_operation) REFERENCES receipt_arrival_event(org_id,project_id,header_id,header_version,content_version,operation) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE receipt_arrival_fact ADD CONSTRAINT rda_fact_lot_fk FOREIGN KEY(org_id,lot_id) REFERENCES production_lot(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX rda_project_warehouse_idx ON receipt_arrival(org_id,project_id,warehouse_id,id);
CREATE INDEX rda_line_source_idx ON receipt_arrival_revision_line(org_id,project_id,po_id,po_content_version,source_line_id);
CREATE INDEX rda_refs_record_idx ON receipt_arrival_report_ref(org_id,project_id,record_id,evidence_version);
CREATE FUNCTION rda_immutable_obj_u_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rda_immutable_obj_u BEFORE UPDATE ON receipt_arrival FOR EACH ROW EXECUTE FUNCTION rda_immutable_obj_u_fn();

CREATE FUNCTION rda_immutable_obj_d_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN OLD;
END; $$;
CREATE TRIGGER rda_immutable_obj_d BEFORE DELETE ON receipt_arrival FOR EACH ROW EXECUTE FUNCTION rda_immutable_obj_d_fn();

CREATE FUNCTION rda_immutable_rev_u_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rda_immutable_rev_u BEFORE UPDATE ON receipt_arrival_revision FOR EACH ROW EXECUTE FUNCTION rda_immutable_rev_u_fn();

CREATE FUNCTION rda_immutable_rev_d_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN OLD;
END; $$;
CREATE TRIGGER rda_immutable_rev_d BEFORE DELETE ON receipt_arrival_revision FOR EACH ROW EXECUTE FUNCTION rda_immutable_rev_d_fn();

CREATE FUNCTION rda_immutable_line_u_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rda_immutable_line_u BEFORE UPDATE ON receipt_arrival_revision_line FOR EACH ROW EXECUTE FUNCTION rda_immutable_line_u_fn();

CREATE FUNCTION rda_immutable_line_d_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN OLD;
END; $$;
CREATE TRIGGER rda_immutable_line_d BEFORE DELETE ON receipt_arrival_revision_line FOR EACH ROW EXECUTE FUNCTION rda_immutable_line_d_fn();

CREATE FUNCTION rda_immutable_ev_u_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rda_immutable_ev_u BEFORE UPDATE ON receipt_arrival_event FOR EACH ROW EXECUTE FUNCTION rda_immutable_ev_u_fn();

CREATE FUNCTION rda_immutable_ev_d_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN OLD;
END; $$;
CREATE TRIGGER rda_immutable_ev_d BEFORE DELETE ON receipt_arrival_event FOR EACH ROW EXECUTE FUNCTION rda_immutable_ev_d_fn();

CREATE FUNCTION rda_immutable_cmd_u_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rda_immutable_cmd_u BEFORE UPDATE ON receipt_arrival_command FOR EACH ROW EXECUTE FUNCTION rda_immutable_cmd_u_fn();

CREATE FUNCTION rda_immutable_cmd_d_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN OLD;
END; $$;
CREATE TRIGGER rda_immutable_cmd_d BEFORE DELETE ON receipt_arrival_command FOR EACH ROW EXECUTE FUNCTION rda_immutable_cmd_d_fn();

CREATE FUNCTION rda_immutable_ref_u_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rda_immutable_ref_u BEFORE UPDATE ON receipt_arrival_report_ref FOR EACH ROW EXECUTE FUNCTION rda_immutable_ref_u_fn();

CREATE FUNCTION rda_immutable_ref_d_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN OLD;
END; $$;
CREATE TRIGGER rda_immutable_ref_d BEFORE DELETE ON receipt_arrival_report_ref FOR EACH ROW EXECUTE FUNCTION rda_immutable_ref_d_fn();

CREATE FUNCTION rda_immutable_lot_u_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rda_immutable_lot_u BEFORE UPDATE ON production_lot FOR EACH ROW EXECUTE FUNCTION rda_immutable_lot_u_fn();

CREATE FUNCTION rda_immutable_lot_d_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN OLD;
END; $$;
CREATE TRIGGER rda_immutable_lot_d BEFORE DELETE ON production_lot FOR EACH ROW EXECUTE FUNCTION rda_immutable_lot_d_fn();

CREATE FUNCTION rda_immutable_fact_u_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rda_immutable_fact_u BEFORE UPDATE ON receipt_arrival_fact FOR EACH ROW EXECUTE FUNCTION rda_immutable_fact_u_fn();

CREATE FUNCTION rda_immutable_fact_d_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN OLD;
END; $$;
CREATE TRIGGER rda_immutable_fact_d BEFORE DELETE ON receipt_arrival_fact FOR EACH ROW EXECUTE FUNCTION rda_immutable_fact_d_fn();

CREATE FUNCTION rda_obj_insert_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM doc_header h WHERE h.id=NEW.id) OR NOT EXISTS(SELECT 1 FROM purchase_order p JOIN doc_header h ON h.org_id=p.org_id AND h.project_id=p.project_id AND h.id=p.id AND h.doc_type=p.doc_type AND h.maker_id=p.maker_id JOIN purchase_order_event e ON e.org_id=h.org_id AND e.project_id=h.project_id AND e.header_id=h.id AND e.header_version=h.version WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.id=NEW.po_id AND h.status='APPROVED' AND e.operation='APPROVE' AND e.content_version=NEW.po_content_version AND h.version=NEW.po_approval_version) OR NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='WAREHOUSE'
 JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='receipt.record'
 JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id
 JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=NEW.warehouse_id
 WHERE u.org_id=NEW.org_id AND u.id=NEW.maker_id AND u.enabled=1) THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rda_obj_insert BEFORE INSERT ON receipt_arrival FOR EACH ROW EXECUTE FUNCTION rda_obj_insert_fn();

CREATE FUNCTION rda_head_insert_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM receipt_arrival a WHERE a.id=NEW.id OR (a.org_id=NEW.org_id AND NEW.doc_type='PURCHASE_RECEIPT' AND NEW.doc_no='RCP-'||a.id)) AND (EXISTS(SELECT 1 FROM doc_header h WHERE h.id=NEW.id OR (h.org_id=NEW.org_id AND h.doc_type=NEW.doc_type AND h.doc_no=NEW.doc_no)) OR NOT EXISTS(SELECT 1 FROM receipt_arrival a WHERE a.id=NEW.id AND a.org_id=NEW.org_id AND a.project_id=NEW.project_id AND a.doc_type=NEW.doc_type AND a.maker_id=NEW.maker_id AND NEW.doc_no='RCP-'||a.id AND NEW.status='DRAFT' AND NEW.version=1 AND NEW.approver_id IS NULL)) THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rda_head_insert BEFORE INSERT ON doc_header FOR EACH ROW EXECUTE FUNCTION rda_head_insert_fn();

CREATE FUNCTION rda_head_update_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM receipt_arrival a WHERE a.id=OLD.id OR a.id=NEW.id) AND (NOT (NEW.id=OLD.id AND NEW.org_id=OLD.org_id AND NEW.project_id=OLD.project_id AND NEW.doc_type=OLD.doc_type AND NEW.doc_no=OLD.doc_no AND NEW.maker_id=OLD.maker_id AND NEW.version=OLD.version+1) OR NOT EXISTS(SELECT 1 FROM receipt_arrival_event e WHERE e.org_id=OLD.org_id AND e.project_id=OLD.project_id AND e.header_id=OLD.id AND e.header_version=NEW.version AND e.before_state=OLD.status AND e.after_state=NEW.status AND ((e.operation='APPROVE' AND NEW.approver_id=e.actor_id) OR (e.operation<>'APPROVE' AND NEW.approver_id IS NULL)))) THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rda_head_update BEFORE UPDATE ON doc_header FOR EACH ROW EXECUTE FUNCTION rda_head_update_fn();

CREATE FUNCTION rda_head_delete_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM receipt_arrival a WHERE a.id=OLD.id) THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN OLD;
END; $$;
CREATE TRIGGER rda_head_delete BEFORE DELETE ON doc_header FOR EACH ROW EXECUTE FUNCTION rda_head_delete_fn();

CREATE FUNCTION rda_anchor_insert_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF (EXISTS(SELECT 1 FROM receipt_arrival a WHERE a.id=NEW.header_id) AND (NOT EXISTS(SELECT 1 FROM doc_header h JOIN receipt_arrival a ON a.org_id=h.org_id AND a.project_id=h.project_id AND a.id=h.id WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.id=NEW.header_id AND h.status='DRAFT') OR NEW.line_no<>(SELECT COALESCE(MAX(l.line_no),0) FROM doc_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id)+1 OR NOT EXISTS(SELECT 1 FROM receipt_arrival_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.line_id=NEW.id AND l.line_no=NEW.line_no AND l.content_version=(SELECT COALESCE(MAX(r.content_version),0) FROM receipt_arrival_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id)+1))) OR EXISTS(SELECT 1 FROM doc_line l JOIN receipt_arrival a ON a.id=l.header_id WHERE l.id=NEW.id OR (l.header_id=NEW.header_id AND l.line_no=NEW.line_no)) THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rda_anchor_insert BEFORE INSERT ON doc_line FOR EACH ROW EXECUTE FUNCTION rda_anchor_insert_fn();

CREATE FUNCTION rda_anchor_update_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM receipt_arrival a WHERE a.id=OLD.header_id OR a.id=NEW.header_id) THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rda_anchor_update BEFORE UPDATE ON doc_line FOR EACH ROW EXECUTE FUNCTION rda_anchor_update_fn();

CREATE FUNCTION rda_anchor_delete_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM receipt_arrival a WHERE a.id=OLD.header_id) THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN OLD;
END; $$;
CREATE TRIGGER rda_anchor_delete BEFORE DELETE ON doc_line FOR EACH ROW EXECUTE FUNCTION rda_anchor_delete_fn();

CREATE FUNCTION rda_line_insert_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM doc_header h JOIN receipt_arrival a ON a.org_id=h.org_id AND a.project_id=h.project_id AND a.id=h.id WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.id=NEW.header_id AND h.status='DRAFT') OR NEW.content_version<>(SELECT COALESCE(MAX(r.content_version),0) FROM receipt_arrival_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id)+1 OR (EXISTS(SELECT 1 FROM doc_line a WHERE a.id=NEW.line_id) AND NOT EXISTS(SELECT 1 FROM receipt_arrival_revision_line l JOIN doc_line a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.header_id=l.header_id AND a.id=l.line_id AND a.line_no=l.line_no WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=(SELECT COALESCE(MAX(r.content_version),0) FROM receipt_arrival_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id) AND l.line_id=NEW.line_id AND l.line_no=NEW.line_no AND l.source_line_id=NEW.source_line_id AND l.sku_id=NEW.sku_id AND l.base_unit_id=NEW.base_unit_id AND l.base_unit_version=NEW.base_unit_version)) OR (NOT EXISTS(SELECT 1 FROM doc_line a WHERE a.id=NEW.line_id) AND NEW.line_no<>(SELECT COALESCE(MAX(l.line_no),0) FROM doc_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id)+1) THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rda_line_insert BEFORE INSERT ON receipt_arrival_revision_line FOR EACH ROW EXECUTE FUNCTION rda_line_insert_fn();

CREATE FUNCTION rda_ref_insert_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM doc_header h JOIN receipt_arrival a ON a.org_id=h.org_id AND a.project_id=h.project_id AND a.id=h.id WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.id=NEW.header_id AND h.status='DRAFT') OR NEW.content_version<>(SELECT COALESCE(MAX(r.content_version),0) FROM receipt_arrival_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id)+1 OR NOT EXISTS(SELECT 1 FROM receipt_arrival_revision_line l JOIN evidence_record r ON r.org_id=l.org_id AND r.project_id=l.project_id AND r.source_supplier_id=l.supplier_id AND r.manufacturer_id=l.actual_manufacturer_id AND r.sku_id=l.sku_id AND r.batch_no=l.batch_no AND r.production_date=l.production_date AND r.scope_kind='PRODUCTION_BATCH'
 JOIN evidence_event e ON e.org_id=r.org_id AND e.project_id=r.project_id AND e.record_id=r.id AND e.version=NEW.evidence_version
 WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id AND r.id=NEW.record_id AND r.type=NEW.type AND e.revision=NEW.recorded_revision AND e.after_state=NEW.recorded_review_state AND e.after_state<>'DRAFT'
 AND e.revision=(SELECT MAX(x.revision) FROM evidence_event x WHERE x.org_id=e.org_id AND x.project_id=e.project_id AND x.record_id=e.record_id AND x.version=e.version)) THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rda_ref_insert BEFORE INSERT ON receipt_arrival_report_ref FOR EACH ROW EXECUTE FUNCTION rda_ref_insert_fn();

CREATE FUNCTION rda_rev_seal_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM doc_header h JOIN receipt_arrival a ON a.org_id=h.org_id AND a.project_id=h.project_id AND a.id=h.id WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.id=NEW.header_id AND h.status='DRAFT' AND ((NEW.content_version=1 AND NEW.created_header_version=1 AND h.version=1 AND NEW.revision_day=a.capture_day) OR (NEW.content_version>1 AND NEW.created_header_version=h.version+1))) OR NEW.content_version<>(SELECT COALESCE(MAX(r.content_version),0) FROM receipt_arrival_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id)+1 OR NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='WAREHOUSE'
 JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='receipt.record'
 JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id
 JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=(SELECT a.warehouse_id FROM receipt_arrival a WHERE a.org_id=NEW.org_id AND a.project_id=NEW.project_id AND a.id=NEW.header_id)
 WHERE u.org_id=NEW.org_id AND u.id=(SELECT a.maker_id FROM receipt_arrival a WHERE a.org_id=NEW.org_id AND a.project_id=NEW.project_id AND a.id=NEW.header_id) AND u.enabled=1) OR (SELECT COUNT(*) FROM receipt_arrival_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version)<>NEW.line_count OR (SELECT MIN(l.position) FROM receipt_arrival_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version)<>1 OR (SELECT MAX(l.position) FROM receipt_arrival_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version)<>NEW.line_count OR NEW.revision_day<(SELECT a.capture_day FROM receipt_arrival a WHERE a.org_id=NEW.org_id AND a.project_id=NEW.project_id AND a.id=NEW.header_id) OR (NEW.revision_day>(SELECT a.capture_day FROM receipt_arrival a WHERE a.org_id=NEW.org_id AND a.project_id=NEW.project_id AND a.id=NEW.header_id) AND (NEW.correction_reason IS NULL OR NEW.correction_reason<>'OBSERVATION_CORRECTION'
 OR (SELECT COUNT(*) FROM receipt_arrival_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version-1)<>NEW.line_count
 OR EXISTS(SELECT 1 FROM receipt_arrival_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND NOT EXISTS(SELECT 1 FROM receipt_arrival_revision_line p WHERE p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.header_id AND p.content_version=l.content_version-1 AND p.line_id=l.line_id)))) OR EXISTS(SELECT 1 FROM receipt_arrival_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND NOT EXISTS(SELECT 1 FROM doc_line a WHERE a.org_id=l.org_id AND a.project_id=l.project_id AND a.header_id=l.header_id AND a.id=l.line_id AND a.line_no=l.line_no)) THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rda_rev_seal BEFORE INSERT ON receipt_arrival_revision FOR EACH ROW EXECUTE FUNCTION rda_rev_seal_fn();

CREATE FUNCTION rda_guard_insert_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW.generation<>1 OR NOT EXISTS(SELECT 1 FROM purchase_order p JOIN doc_header h ON h.org_id=p.org_id AND h.project_id=p.project_id AND h.id=p.id AND h.doc_type=p.doc_type AND h.maker_id=p.maker_id JOIN purchase_order_event e ON e.org_id=h.org_id AND e.project_id=h.project_id AND e.header_id=h.id AND e.header_version=h.version WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.id=NEW.po_id AND h.status='APPROVED' AND e.operation='APPROVE' AND e.content_version=NEW.po_content_version) THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rda_guard_insert BEFORE INSERT ON receipt_source_guard FOR EACH ROW EXECUTE FUNCTION rda_guard_insert_fn();

CREATE FUNCTION rda_guard_update_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NOT (OLD.org_id=NEW.org_id AND OLD.project_id=NEW.project_id AND OLD.po_id=NEW.po_id AND OLD.po_content_version=NEW.po_content_version AND OLD.source_line_id=NEW.source_line_id AND NEW.generation=OLD.generation+1) THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rda_guard_update BEFORE UPDATE ON receipt_source_guard FOR EACH ROW EXECUTE FUNCTION rda_guard_update_fn();

CREATE FUNCTION rda_guard_delete_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN OLD;
END; $$;
CREATE TRIGGER rda_guard_delete BEFORE DELETE ON receipt_source_guard FOR EACH ROW EXECUTE FUNCTION rda_guard_delete_fn();

CREATE FUNCTION rda_fact_insert_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id AND h.status='SUBMITTED' AND NEW.approval_header_version=h.version+1 AND l.content_version=(SELECT MAX(r.content_version) FROM receipt_arrival_revision r WHERE r.org_id=l.org_id AND r.project_id=l.project_id AND r.header_id=l.header_id)) THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 INSERT INTO receipt_source_guard(org_id,project_id,po_id,po_content_version,source_line_id,generation) SELECT (SELECT l.org_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id),(SELECT l.project_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id),(SELECT l.po_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id),(SELECT l.po_content_version FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id),(SELECT l.source_line_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id),1 ON CONFLICT(org_id,project_id,po_id,po_content_version,source_line_id) DO UPDATE SET generation=receipt_source_guard.generation+1;
 IF (SELECT COALESCE(SUM(x.arrived_base_qty_e3),0) FROM receipt_arrival_fact f JOIN receipt_arrival_revision_line x ON f.org_id=x.org_id AND f.project_id=x.project_id AND f.header_id=x.header_id AND f.content_version=x.content_version AND f.line_id=x.line_id WHERE x.org_id=(SELECT l.org_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id) AND x.project_id=(SELECT l.project_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id) AND x.po_id=(SELECT l.po_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id) AND x.po_content_version=(SELECT l.po_content_version FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id) AND x.source_line_id=(SELECT l.source_line_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id))>(SELECT p.base_qty_e3 FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id) OR (SELECT l.arrived_base_qty_e3 FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id)>(SELECT p.base_qty_e3 FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id)-(SELECT COALESCE(SUM(x.arrived_base_qty_e3),0) FROM receipt_arrival_fact f JOIN receipt_arrival_revision_line x ON f.org_id=x.org_id AND f.project_id=x.project_id AND f.header_id=x.header_id AND f.content_version=x.content_version AND f.line_id=x.line_id WHERE x.org_id=(SELECT l.org_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id) AND x.project_id=(SELECT l.project_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id) AND x.po_id=(SELECT l.po_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id) AND x.po_content_version=(SELECT l.po_content_version FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id) AND x.source_line_id=(SELECT l.source_line_id FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id JOIN purchase_order_revision_line p ON p.org_id=l.org_id AND p.project_id=l.project_id AND p.header_id=l.po_id AND p.content_version=l.po_content_version AND p.line_id=l.source_line_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.header_id AND l.content_version=NEW.content_version AND l.line_id=NEW.line_id)) THEN RAISE EXCEPTION 'Receipt arrival allowance exceeded'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER rda_fact_insert BEFORE INSERT ON receipt_arrival_fact FOR EACH ROW EXECUTE FUNCTION rda_fact_insert_fn();

CREATE FUNCTION rda_lot_insert_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM receipt_arrival_revision_line l JOIN receipt_arrival a ON a.org_id=l.org_id AND a.project_id=l.project_id AND a.id=l.header_id JOIN doc_header h ON h.org_id=a.org_id AND h.project_id=a.project_id AND h.id=a.id
 WHERE l.org_id=NEW.org_id AND l.project_id=NEW.origin_project_id AND l.header_id=NEW.origin_header_id AND l.content_version=NEW.origin_content_version AND l.line_id=NEW.origin_line_id
 AND h.status='SUBMITTED' AND l.sku_id=NEW.sku_id AND l.actual_manufacturer_id=NEW.manufacturer_id AND l.batch_no=NEW.batch_no AND l.production_date=NEW.production_date AND l.expiry_exclusive=NEW.expiry_exclusive AND l.production_date<=a.capture_day) THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rda_lot_insert BEFORE INSERT ON production_lot FOR EACH ROW EXECUTE FUNCTION rda_lot_insert_fn();

CREATE FUNCTION rda_event_insert_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW.header_version<>(SELECT COALESCE(MAX(e.header_version),0) FROM receipt_arrival_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.header_id=NEW.header_id)+1 OR NEW.content_version<>(SELECT COALESCE(MAX(r.content_version),0) FROM receipt_arrival_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id) OR NEW.occurred_ms<(SELECT a.captured_ms FROM receipt_arrival a WHERE a.org_id=NEW.org_id AND a.project_id=NEW.project_id AND a.id=NEW.header_id) OR NEW.occurred_ms<(SELECT COALESCE(MAX(x.occurred_ms),0) FROM receipt_arrival_event x WHERE x.org_id=NEW.org_id AND x.project_id=NEW.project_id AND x.header_id=NEW.header_id) OR NOT EXISTS(SELECT 1 FROM doc_header h JOIN receipt_arrival a ON a.org_id=h.org_id AND a.project_id=h.project_id AND a.id=h.id WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.id=NEW.header_id AND ((NEW.operation='CREATED' AND h.status='DRAFT' AND h.version=1 AND NEW.occurred_ms=a.captured_ms) OR (NEW.operation<>'CREATED' AND h.status=NEW.before_state AND h.version=NEW.header_version-1)))
 OR (NEW.operation IN ('CREATED','REVISED','SUBMIT') AND (NEW.actor_id<>(SELECT a.maker_id FROM receipt_arrival a WHERE a.org_id=NEW.org_id AND a.project_id=NEW.project_id AND a.id=NEW.header_id) OR NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='WAREHOUSE'
 JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='receipt.record'
 JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id
 JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=(SELECT a.warehouse_id FROM receipt_arrival a WHERE a.org_id=NEW.org_id AND a.project_id=NEW.project_id AND a.id=NEW.header_id)
 WHERE u.org_id=NEW.org_id AND u.id=(SELECT a.maker_id FROM receipt_arrival a WHERE a.org_id=NEW.org_id AND a.project_id=NEW.project_id AND a.id=NEW.header_id) AND u.enabled=1)))
 OR (NEW.operation IN ('APPROVE','REVIEW_RETURN') AND (NEW.actor_id=(SELECT a.maker_id FROM receipt_arrival a WHERE a.org_id=NEW.org_id AND a.project_id=NEW.project_id AND a.id=NEW.header_id) OR NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='OWNER' JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='receipt.approve' WHERE u.org_id=NEW.org_id AND u.id=NEW.actor_id AND u.enabled=1)))
 OR (NEW.operation IN ('CREATED','REVISED') AND NOT EXISTS(SELECT 1 FROM receipt_arrival_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.header_id=NEW.header_id AND r.content_version=NEW.content_version AND r.created_header_version=NEW.header_version AND r.creation_operation=NEW.operation AND r.revision_day=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND COALESCE(r.correction_reason,'')=COALESCE(NEW.reason,'')))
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
 WHERE ch.org_id=l.org_id AND ch.supplier_id=l.supplier_id AND ch.manufacturer_id=l.actual_manufacturer_id AND mf.status='ACTIVE' AND sp.status='ACTIVE' AND k.status='ACTIVE' AND ch.status='ACTIVE' AND ch.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (ch.valid_until_exclusive IS NULL OR ch.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND ps.status='ACTIVE' AND ps.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (ps.valid_until_exclusive IS NULL OR ps.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND sk.status='ACTIVE' AND sk.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (sk.valid_until_exclusive IS NULL OR sk.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND pr.status='ACTIVE' AND pr.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (pr.valid_until_exclusive IS NULL OR pr.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD'))) THEN 'CHANNEL_UNVERIFIED'
 WHEN l.batch_no IS NULL THEN 'BATCH_UNKNOWN'
 WHEN l.production_date IS NULL OR l.expiry_exclusive IS NULL THEN 'DATE_UNKNOWN'
 WHEN (l.production_date>a.capture_day OR l.expiry_exclusive<=l.production_date) THEN 'DATE_INCONSISTENT'
 WHEN EXISTS(SELECT 1 FROM production_lot k WHERE k.org_id=l.org_id AND k.manufacturer_id=l.actual_manufacturer_id AND k.sku_id=l.sku_id AND k.batch_no=l.batch_no AND (k.production_date<>l.production_date OR k.expiry_exclusive<>l.expiry_exclusive)) THEN 'LOT_CONFLICT'
 ELSE 'IDENTIFIED' END) OR f.expiry_at_arrival<>(CASE WHEN (l.production_date>a.capture_day OR l.expiry_exclusive<=l.production_date) THEN 'INVALID' WHEN l.expiry_exclusive IS NULL THEN 'UNKNOWN' WHEN a.capture_day>=l.expiry_exclusive THEN 'EXPIRED_AT_ARRIVAL' ELSE 'CURRENT_AT_ARRIVAL' END)
 OR (f.lot_identity_state='IDENTIFIED' AND NOT EXISTS(SELECT 1 FROM production_lot k WHERE k.id=f.lot_id AND k.org_id=l.org_id AND k.manufacturer_id=l.actual_manufacturer_id AND k.sku_id=l.sku_id AND k.batch_no=l.batch_no AND k.production_date=l.production_date AND k.expiry_exclusive=l.expiry_exclusive)))))) THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rda_event_insert BEFORE INSERT ON receipt_arrival_event FOR EACH ROW EXECUTE FUNCTION rda_event_insert_fn();

CREATE FUNCTION rda_event_advance_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 
 IF NEW.operation<>'CREATED' THEN UPDATE doc_header SET status=NEW.after_state,version=NEW.header_version,approver_id=CASE WHEN NEW.operation='APPROVE' THEN NEW.actor_id ELSE NULL END WHERE id=NEW.header_id AND org_id=NEW.org_id AND project_id=NEW.project_id; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER rda_event_advance AFTER INSERT ON receipt_arrival_event FOR EACH ROW EXECUTE FUNCTION rda_event_advance_fn();

CREATE FUNCTION rda_no_posting_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM doc_line l JOIN receipt_arrival a ON a.id=l.header_id AND a.org_id=l.org_id AND a.project_id=l.project_id WHERE l.id=NEW.source_line_id AND l.org_id=NEW.org_id AND l.project_id=NEW.project_id) THEN RAISE EXCEPTION 'Invalid receipt arrival invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rda_no_posting BEFORE INSERT ON posting_event FOR EACH ROW EXECUTE FUNCTION rda_no_posting_fn();
-- R2: preserve all nine physical-arrival history/technical tables across maintenance statements.
CREATE FUNCTION rda_no_truncate_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Immutable receipt arrival history'; END; $$;
CREATE TRIGGER rda_obj_no_truncate BEFORE TRUNCATE ON receipt_arrival FOR EACH STATEMENT EXECUTE FUNCTION rda_no_truncate_fn();
CREATE TRIGGER rda_rev_no_truncate BEFORE TRUNCATE ON receipt_arrival_revision FOR EACH STATEMENT EXECUTE FUNCTION rda_no_truncate_fn();
CREATE TRIGGER rda_line_no_truncate BEFORE TRUNCATE ON receipt_arrival_revision_line FOR EACH STATEMENT EXECUTE FUNCTION rda_no_truncate_fn();
CREATE TRIGGER rda_ev_no_truncate BEFORE TRUNCATE ON receipt_arrival_event FOR EACH STATEMENT EXECUTE FUNCTION rda_no_truncate_fn();
CREATE TRIGGER rda_cmd_no_truncate BEFORE TRUNCATE ON receipt_arrival_command FOR EACH STATEMENT EXECUTE FUNCTION rda_no_truncate_fn();
CREATE TRIGGER rda_ref_no_truncate BEFORE TRUNCATE ON receipt_arrival_report_ref FOR EACH STATEMENT EXECUTE FUNCTION rda_no_truncate_fn();
CREATE TRIGGER rda_guard_no_truncate BEFORE TRUNCATE ON receipt_source_guard FOR EACH STATEMENT EXECUTE FUNCTION rda_no_truncate_fn();
CREATE TRIGGER rda_lot_no_truncate BEFORE TRUNCATE ON production_lot FOR EACH STATEMENT EXECUTE FUNCTION rda_no_truncate_fn();
CREATE TRIGGER rda_fact_no_truncate BEFORE TRUNCATE ON receipt_arrival_fact FOR EACH STATEMENT EXECUTE FUNCTION rda_no_truncate_fn();
COMMIT;
