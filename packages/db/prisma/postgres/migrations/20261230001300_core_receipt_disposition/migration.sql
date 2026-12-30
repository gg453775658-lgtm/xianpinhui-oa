-- OA-013-D2: isolated explicit compliance policy and independent physical custody disposition. No posting, actual inventory/AP or payment.

BEGIN;
CREATE UNIQUE INDEX rdp_arrival_wh_uk ON receipt_arrival(org_id,project_id,id,warehouse_id);
CREATE UNIQUE INDEX rdp_arrival_sku_uk ON receipt_arrival_revision_line(org_id,project_id,header_id,content_version,line_id,sku_id);
CREATE TABLE compliance_rule_request (
 id TEXT NOT NULL CHECK(id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 sku_id TEXT NOT NULL,
 expected_version BIGINT NOT NULL CHECK(expected_version BETWEEN 0 AND 9223372036854775806),
 maker_id TEXT NOT NULL,
 created_ms BIGINT NOT NULL CHECK(created_ms BETWEEN 0 AND 253402185599999),
 request_operation TEXT NOT NULL CHECK(request_operation IN ('REQUESTED')),
 event_id TEXT NOT NULL CHECK(event_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 state TEXT NOT NULL CHECK(state IN ('ACTIVE','DISABLED')),
 require_supplier_license INTEGER CHECK(require_supplier_license IS NULL OR (require_supplier_license BETWEEN 0 AND 1)),
 require_manufacturer_license INTEGER CHECK(require_manufacturer_license IS NULL OR (require_manufacturer_license BETWEEN 0 AND 1)),
 require_manufacturer_sc INTEGER CHECK(require_manufacturer_sc IS NULL OR (require_manufacturer_sc BETWEEN 0 AND 1)),
 require_batch_inspection INTEGER CHECK(require_batch_inspection IS NULL OR (require_batch_inspection BETWEEN 0 AND 1)),
 require_batch_conformity INTEGER CHECK(require_batch_conformity IS NULL OR (require_batch_conformity BETWEEN 0 AND 1)),
 minimum_remaining_days INTEGER CHECK(minimum_remaining_days IS NULL OR (minimum_remaining_days BETWEEN 0 AND 3660)),
 valid_until_exclusive TEXT CHECK(valid_until_exclusive IS NULL OR (length(valid_until_exclusive)=10 AND valid_until_exclusive>='0001-01-01' AND valid_until_exclusive<='9999-12-31' AND valid_until_exclusive ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND to_char(valid_until_exclusive::date,'YYYY-MM-DD')=valid_until_exclusive)),
 allow_owned_quarantine INTEGER CHECK(allow_owned_quarantine IS NULL OR (allow_owned_quarantine BETWEEN 0 AND 1)),
 cost_basis TEXT CHECK(cost_basis IS NULL OR (cost_basis IN ('GROSS_CENTS','NET_CENTS'))),
 CONSTRAINT d2_compliancerulerequest_pk PRIMARY KEY(id),
 CONSTRAINT cr_req_scope_uk UNIQUE(org_id,project_id,sku_id,id),
 CONSTRAINT cr_req_version_uk UNIQUE(org_id,project_id,sku_id,id,expected_version,maker_id),
 CHECK(((state='DISABLED' AND require_supplier_license IS NULL AND require_manufacturer_license IS NULL AND require_manufacturer_sc IS NULL AND require_batch_inspection IS NULL AND require_batch_conformity IS NULL AND minimum_remaining_days IS NULL AND valid_until_exclusive IS NULL AND allow_owned_quarantine IS NULL AND cost_basis IS NULL) OR (state='ACTIVE' AND require_supplier_license IS NOT NULL AND require_manufacturer_license IS NOT NULL AND require_manufacturer_sc IS NOT NULL AND require_batch_inspection IS NOT NULL AND require_batch_conformity IS NOT NULL AND minimum_remaining_days IS NOT NULL AND valid_until_exclusive IS NOT NULL AND allow_owned_quarantine IS NOT NULL AND cost_basis IS NOT NULL AND require_supplier_license=1 AND require_manufacturer_license+require_manufacturer_sc>=1 AND require_batch_inspection+require_batch_conformity>=1)))
);
CREATE TABLE compliance_rule_decision (
 id TEXT NOT NULL CHECK(id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 sku_id TEXT NOT NULL,
 request_id TEXT NOT NULL,
 expected_version BIGINT NOT NULL CHECK(expected_version BETWEEN 0 AND 9223372036854775806),
 maker_id TEXT NOT NULL,
 reviewer_id TEXT NOT NULL,
 operation TEXT NOT NULL CHECK(operation IN ('APPROVED','REJECTED')),
 result_version BIGINT CHECK(result_version IS NULL OR (result_version BETWEEN 1 AND 9223372036854775807)),
 reason TEXT CHECK(reason IS NULL OR (reason IN ('STALE_VERSION','POLICY_NOT_ACCEPTABLE','REQUEST_NOT_NEEDED'))),
 occurred_ms BIGINT NOT NULL CHECK(occurred_ms BETWEEN 0 AND 253402185599999),
 event_id TEXT NOT NULL CHECK(event_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 CONSTRAINT d2_complianceruledecision_pk PRIMARY KEY(id),
 CONSTRAINT cr_dec_req_uk UNIQUE(org_id,project_id,sku_id,request_id),
 CONSTRAINT cr_dec_id_uk UNIQUE(org_id,project_id,sku_id,request_id,id),
 CONSTRAINT cr_dec_result_uk UNIQUE(org_id,project_id,sku_id,request_id,id,result_version),
 CHECK(maker_id<>reviewer_id),
 CHECK(((operation='APPROVED' AND result_version IS NOT NULL AND result_version=expected_version+1 AND reason IS NULL) OR (operation='REJECTED' AND result_version IS NULL AND reason IS NOT NULL)))
);
CREATE TABLE compliance_rule_revision (
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 sku_id TEXT NOT NULL,
 version BIGINT NOT NULL CHECK(version BETWEEN 1 AND 9223372036854775807),
 request_id TEXT NOT NULL,
 decision_id TEXT NOT NULL,
 CONSTRAINT d2_compliancerulerevision_pk PRIMARY KEY(org_id,project_id,sku_id,version),
 CONSTRAINT cr_rev_dec_uk UNIQUE(org_id,project_id,sku_id,version,request_id,decision_id)
);
CREATE TABLE compliance_rule (
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 sku_id TEXT NOT NULL,
 version BIGINT NOT NULL CHECK(version BETWEEN 1 AND 9223372036854775807),
 CONSTRAINT d2_compliancerule_pk PRIMARY KEY(org_id,project_id,sku_id)
);
CREATE TABLE compliance_rule_event (
 id TEXT NOT NULL CHECK(id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 sku_id TEXT NOT NULL,
 request_id TEXT NOT NULL,
 actor_id TEXT NOT NULL,
 operation TEXT NOT NULL CHECK(operation IN ('REQUESTED','APPROVED','REJECTED')),
 expected_version BIGINT NOT NULL CHECK(expected_version BETWEEN 0 AND 9223372036854775806),
 result_version BIGINT CHECK(result_version IS NULL OR (result_version BETWEEN 1 AND 9223372036854775807)),
 decision_id TEXT,
 occurred_ms BIGINT NOT NULL CHECK(occurred_ms BETWEEN 0 AND 253402185599999),
 CONSTRAINT d2_complianceruleevent_pk PRIMARY KEY(id),
 CONSTRAINT cr_event_obj_uk UNIQUE(org_id,project_id,sku_id,request_id,actor_id,operation,id),
 CONSTRAINT cr_event_op_uk UNIQUE(org_id,project_id,sku_id,request_id,operation),
 CHECK(((operation='REQUESTED' AND result_version IS NULL AND decision_id IS NULL) OR (operation='APPROVED' AND result_version IS NOT NULL AND result_version=expected_version+1 AND decision_id IS NOT NULL) OR (operation='REJECTED' AND result_version IS NULL AND decision_id IS NOT NULL)))
);
CREATE TABLE compliance_rule_command (
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 sku_id TEXT NOT NULL,
 request_id TEXT NOT NULL,
 actor_id TEXT NOT NULL,
 operation TEXT NOT NULL CHECK(operation IN ('REQUESTED','APPROVED','REJECTED')),
 idem_key TEXT NOT NULL CHECK(idem_key ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$'),
 request_hash TEXT NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 event_id TEXT NOT NULL,
 CONSTRAINT d2_compliancerulecommand_pk PRIMARY KEY(org_id,project_id,actor_id,operation,idem_key),
 CONSTRAINT cr_cmd_event_uk UNIQUE(event_id)
);
CREATE TABLE receipt_disposition (
 id TEXT NOT NULL CHECK(id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 warehouse_id TEXT NOT NULL,
 receipt_id TEXT NOT NULL,
 receipt_content_version INTEGER NOT NULL CHECK(receipt_content_version BETWEEN 1 AND 2147483647),
 split_id TEXT NOT NULL,
 sku_id TEXT NOT NULL,
 maker_id TEXT NOT NULL,
 qty_e3 BIGINT NOT NULL CHECK(qty_e3 BETWEEN 1 AND 9223372036854775807),
 target TEXT NOT NULL CHECK(target IN ('REJECTED','READY_OWNED_QUARANTINE','READY_OWNED_QUALIFIED')),
 policy_version BIGINT CHECK(policy_version IS NULL OR (policy_version BETWEEN 1 AND 9223372036854775807)),
 rejection_reason TEXT CHECK(rejection_reason IS NULL OR (rejection_reason IN ('QUALITY_FAILED','TITLE_NOT_CONFIRMED','SOURCE_OR_POLICY_NOT_ACCEPTABLE','OTHER_REJECTION'))),
 created_ms BIGINT NOT NULL CHECK(created_ms BETWEEN 0 AND 253402185599999),
 initial_version BIGINT NOT NULL CHECK(initial_version BETWEEN 1 AND 1),
 initial_operation TEXT NOT NULL CHECK(initial_operation IN ('SUBMITTED')),
 CONSTRAINT d2_receiptdisposition_pk PRIMARY KEY(id),
 CONSTRAINT rdp_obj_scope_uk UNIQUE(org_id,project_id,id),
 CHECK(((target='REJECTED' AND policy_version IS NULL AND rejection_reason IS NOT NULL) OR (target IN ('READY_OWNED_QUARANTINE','READY_OWNED_QUALIFIED') AND policy_version IS NOT NULL AND rejection_reason IS NULL)))
);
CREATE TABLE receipt_disposition_event (
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 disposition_id TEXT NOT NULL,
 event_version BIGINT NOT NULL CHECK(event_version BETWEEN 1 AND 9223372036854775807),
 actor_id TEXT NOT NULL,
 operation TEXT NOT NULL CHECK(operation IN ('SUBMITTED','QUALITY_REVIEWED','FINANCE_REVIEWED','APPROVED','REJECTED')),
 reason TEXT CHECK(reason IS NULL OR (reason IN ('QUALITY_FAILED','TITLE_NOT_CONFIRMED','SOURCE_OR_POLICY_NOT_ACCEPTABLE','OTHER_REJECTION'))),
 physical_check TEXT CHECK(physical_check IS NULL OR (physical_check IN ('CHECKED_NO_BLOCKING_PHYSICAL_DEFECT'))),
 hold_batch INTEGER CHECK(hold_batch IS NULL OR (hold_batch BETWEEN 0 AND 1)),
 hold_days INTEGER CHECK(hold_days IS NULL OR (hold_days BETWEEN 0 AND 1)),
 occurred_ms BIGINT NOT NULL CHECK(occurred_ms BETWEEN 0 AND 253402185599999),
 request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 CONSTRAINT d2_receiptdispositionevent_pk PRIMARY KEY(org_id,project_id,disposition_id,event_version),
 CONSTRAINT rdp_event_op_uk UNIQUE(org_id,project_id,disposition_id,operation),
 CONSTRAINT rdp_event_actor_uk UNIQUE(org_id,project_id,disposition_id,event_version,actor_id,operation),
 CONSTRAINT rdp_event_request_uk UNIQUE(request_id),
 CHECK(((operation='REJECTED' AND reason IS NOT NULL) OR (operation<>'REJECTED' AND reason IS NULL))),
 CHECK(((operation='QUALITY_REVIEWED' AND physical_check IS NOT NULL AND hold_batch IS NOT NULL AND hold_days IS NOT NULL) OR (operation='APPROVED' AND physical_check IS NULL AND ((hold_batch IS NULL AND hold_days IS NULL) OR (hold_batch IS NOT NULL AND hold_days IS NOT NULL))) OR (operation NOT IN ('QUALITY_REVIEWED','APPROVED') AND physical_check IS NULL AND hold_batch IS NULL AND hold_days IS NULL)))
);
CREATE TABLE receipt_disposition_command (
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 disposition_id TEXT NOT NULL,
 event_version BIGINT NOT NULL CHECK(event_version BETWEEN 1 AND 9223372036854775807),
 actor_id TEXT NOT NULL,
 operation TEXT NOT NULL CHECK(operation IN ('SUBMITTED','QUALITY_REVIEWED','FINANCE_REVIEWED','APPROVED','REJECTED')),
 idem_key TEXT NOT NULL CHECK(idem_key ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$'),
 request_hash TEXT NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 CONSTRAINT d2_receiptdispositioncommand_pk PRIMARY KEY(org_id,project_id,actor_id,operation,idem_key),
 CONSTRAINT rdp_cmd_event_uk UNIQUE(org_id,project_id,disposition_id,event_version)
);
CREATE TABLE receipt_disposition_report_ref (
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 disposition_id TEXT NOT NULL,
 slot TEXT NOT NULL CHECK(slot IN ('SUPPLIER_BUSINESS_LICENSE','MANUFACTURER_BUSINESS_LICENSE','MANUFACTURER_SC_LICENSE','BATCH_INSPECTION_REPORT','BATCH_CONFORMITY_CERTIFICATE')),
 record_id TEXT NOT NULL,
 evidence_version BIGINT NOT NULL CHECK(evidence_version BETWEEN 1 AND 9223372036854775807),
 CONSTRAINT d2_receiptdispositionreportref_pk PRIMARY KEY(org_id,project_id,disposition_id,slot)
);
CREATE TABLE receipt_disposition_evidence_check (
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 disposition_id TEXT NOT NULL,
 event_version BIGINT NOT NULL CHECK(event_version BETWEEN 1 AND 9223372036854775807),
 slot TEXT NOT NULL CHECK(slot IN ('SUPPLIER_BUSINESS_LICENSE','MANUFACTURER_BUSINESS_LICENSE','MANUFACTURER_SC_LICENSE','BATCH_INSPECTION_REPORT','BATCH_CONFORMITY_CERTIFICATE')),
 actor_id TEXT NOT NULL,
 operation TEXT NOT NULL CHECK(operation IN ('QUALITY_REVIEWED','APPROVED')),
 outcome TEXT NOT NULL CHECK(outcome IN ('CURRENT_APPROVED_VERIFIED','BATCH_REPORT_MISSING_OR_NOT_CURRENT_APPROVED')),
 checked_day TEXT NOT NULL CHECK(length(checked_day)=10 AND checked_day>='0001-01-01' AND checked_day<='9999-12-31' AND checked_day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND to_char(checked_day::date,'YYYY-MM-DD')=checked_day),
 record_id TEXT,
 evidence_version BIGINT CHECK(evidence_version IS NULL OR (evidence_version BETWEEN 1 AND 9223372036854775807)),
 evidence_revision BIGINT CHECK(evidence_revision IS NULL OR (evidence_revision BETWEEN 1 AND 9223372036854775807)),
 attachment_id TEXT,
 uploader_id TEXT,
 CONSTRAINT d2_receiptdispositionevidencecheck_pk PRIMARY KEY(org_id,project_id,disposition_id,event_version,slot),
 CHECK(((outcome='CURRENT_APPROVED_VERIFIED' AND record_id IS NOT NULL AND evidence_version IS NOT NULL AND evidence_revision IS NOT NULL AND attachment_id IS NOT NULL AND uploader_id IS NOT NULL) OR (outcome='BATCH_REPORT_MISSING_OR_NOT_CURRENT_APPROVED' AND slot IN ('BATCH_INSPECTION_REPORT','BATCH_CONFORMITY_CERTIFICATE') AND record_id IS NULL AND evidence_version IS NULL AND evidence_revision IS NULL AND attachment_id IS NULL AND uploader_id IS NULL)))
);
CREATE TABLE receipt_disposition_title_proof (
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 disposition_id TEXT NOT NULL,
 event_version BIGINT NOT NULL CHECK(event_version BETWEEN 1 AND 9223372036854775807),
 actor_id TEXT NOT NULL,
 operation TEXT NOT NULL CHECK(operation IN ('FINANCE_REVIEWED')),
 proof_kind TEXT NOT NULL CHECK(proof_kind IN ('PURCHASE_CONTRACT_TITLE_TRANSFER','SIGNED_DELIVERY_ACCEPTANCE')),
 proof_ref TEXT NOT NULL CHECK(proof_ref ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$'),
 attachment_id TEXT NOT NULL,
 uploader_id TEXT NOT NULL,
 cost_basis TEXT NOT NULL CHECK(cost_basis IN ('GROSS_CENTS','NET_CENTS')),
 confirmed INTEGER NOT NULL CHECK(confirmed BETWEEN 1 AND 1),
 CONSTRAINT d2_receiptdispositiontitleproof_pk PRIMARY KEY(org_id,project_id,disposition_id,event_version),
 CONSTRAINT rdp_title_dispo_uk UNIQUE(org_id,project_id,disposition_id)
);
CREATE TABLE receipt_disposition_source_guard (
 org_id TEXT NOT NULL,
 project_id TEXT NOT NULL,
 receipt_id TEXT NOT NULL,
 receipt_content_version INTEGER NOT NULL CHECK(receipt_content_version BETWEEN 1 AND 2147483647),
 split_id TEXT NOT NULL,
 generation BIGINT NOT NULL CHECK(generation BETWEEN 1 AND 9223372036854775807),
 CONSTRAINT d2_receiptdispositionsourceguard_pk PRIMARY KEY(org_id,project_id,receipt_id,receipt_content_version,split_id)
);
ALTER TABLE compliance_rule_request ADD CONSTRAINT cr_req_sku_fk FOREIGN KEY(org_id,project_id,sku_id) REFERENCES project_sku(org_id,project_id,sku_id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE compliance_rule_request ADD CONSTRAINT cr_req_maker_fk FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE compliance_rule_request ADD CONSTRAINT cr_req_event_fk FOREIGN KEY(org_id,project_id,sku_id,id,maker_id,request_operation,event_id) REFERENCES compliance_rule_event(org_id,project_id,sku_id,request_id,actor_id,operation,id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE compliance_rule_decision ADD CONSTRAINT cr_dec_req_fk FOREIGN KEY(org_id,project_id,sku_id,request_id,expected_version,maker_id) REFERENCES compliance_rule_request(org_id,project_id,sku_id,id,expected_version,maker_id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE compliance_rule_decision ADD CONSTRAINT cr_dec_reviewer_fk FOREIGN KEY(org_id,reviewer_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE compliance_rule_decision ADD CONSTRAINT cr_dec_event_fk FOREIGN KEY(org_id,project_id,sku_id,request_id,reviewer_id,operation,event_id) REFERENCES compliance_rule_event(org_id,project_id,sku_id,request_id,actor_id,operation,id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE compliance_rule_decision ADD CONSTRAINT cr_dec_rev_fk FOREIGN KEY(org_id,project_id,sku_id,result_version,request_id,id) REFERENCES compliance_rule_revision(org_id,project_id,sku_id,version,request_id,decision_id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE compliance_rule_revision ADD CONSTRAINT cr_rev_decision_fk FOREIGN KEY(org_id,project_id,sku_id,request_id,decision_id,version) REFERENCES compliance_rule_decision(org_id,project_id,sku_id,request_id,id,result_version) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE compliance_rule ADD CONSTRAINT cr_head_rev_fk FOREIGN KEY(org_id,project_id,sku_id,version) REFERENCES compliance_rule_revision(org_id,project_id,sku_id,version) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE compliance_rule_event ADD CONSTRAINT cr_ev_req_fk FOREIGN KEY(org_id,project_id,sku_id,request_id) REFERENCES compliance_rule_request(org_id,project_id,sku_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE compliance_rule_event ADD CONSTRAINT cr_ev_actor_fk FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE compliance_rule_event ADD CONSTRAINT cr_ev_dec_fk FOREIGN KEY(org_id,project_id,sku_id,request_id,decision_id) REFERENCES compliance_rule_decision(org_id,project_id,sku_id,request_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE compliance_rule_event ADD CONSTRAINT cr_ev_command_fk FOREIGN KEY(id) REFERENCES compliance_rule_command(event_id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE compliance_rule_command ADD CONSTRAINT cr_cmd_event_fk FOREIGN KEY(org_id,project_id,sku_id,request_id,actor_id,operation,event_id) REFERENCES compliance_rule_event(org_id,project_id,sku_id,request_id,actor_id,operation,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE receipt_disposition ADD CONSTRAINT rdp_arrival_wh_fk FOREIGN KEY(org_id,project_id,receipt_id,warehouse_id) REFERENCES receipt_arrival(org_id,project_id,id,warehouse_id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE receipt_disposition ADD CONSTRAINT rdp_source_fact_fk FOREIGN KEY(org_id,project_id,receipt_id,receipt_content_version,split_id) REFERENCES receipt_arrival_fact(org_id,project_id,header_id,content_version,line_id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE receipt_disposition ADD CONSTRAINT rdp_source_sku_fk FOREIGN KEY(org_id,project_id,receipt_id,receipt_content_version,split_id,sku_id) REFERENCES receipt_arrival_revision_line(org_id,project_id,header_id,content_version,line_id,sku_id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE receipt_disposition ADD CONSTRAINT rdp_policy_fk FOREIGN KEY(org_id,project_id,sku_id,policy_version) REFERENCES compliance_rule_revision(org_id,project_id,sku_id,version) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE receipt_disposition ADD CONSTRAINT rdp_maker_fk FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE receipt_disposition ADD CONSTRAINT rdp_initial_event_fk FOREIGN KEY(org_id,project_id,id,initial_version,maker_id,initial_operation) REFERENCES receipt_disposition_event(org_id,project_id,disposition_id,event_version,actor_id,operation) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE receipt_disposition_event ADD CONSTRAINT rdp_event_parent_fk FOREIGN KEY(org_id,project_id,disposition_id) REFERENCES receipt_disposition(org_id,project_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE receipt_disposition_event ADD CONSTRAINT rdp_event_actor_fk FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE receipt_disposition_event ADD CONSTRAINT rdp_event_cmd_fk FOREIGN KEY(org_id,project_id,disposition_id,event_version) REFERENCES receipt_disposition_command(org_id,project_id,disposition_id,event_version) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE receipt_disposition_command ADD CONSTRAINT rdp_cmd_event_fk FOREIGN KEY(org_id,project_id,disposition_id,event_version,actor_id,operation) REFERENCES receipt_disposition_event(org_id,project_id,disposition_id,event_version,actor_id,operation) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE receipt_disposition_report_ref ADD CONSTRAINT rdp_ref_obj_fk FOREIGN KEY(org_id,project_id,disposition_id) REFERENCES receipt_disposition(org_id,project_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE receipt_disposition_report_ref ADD CONSTRAINT rdp_ref_version_fk FOREIGN KEY(org_id,project_id,record_id,evidence_version) REFERENCES evidence_version(org_id,project_id,record_id,version) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE receipt_disposition_evidence_check ADD CONSTRAINT rdp_chk_event_fk FOREIGN KEY(org_id,project_id,disposition_id,event_version,actor_id,operation) REFERENCES receipt_disposition_event(org_id,project_id,disposition_id,event_version,actor_id,operation) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE receipt_disposition_evidence_check ADD CONSTRAINT rdp_chk_evidence_fk FOREIGN KEY(org_id,project_id,record_id,evidence_version,attachment_id) REFERENCES evidence_version(org_id,project_id,record_id,version,attachment_id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE receipt_disposition_evidence_check ADD CONSTRAINT rdp_chk_revision_fk FOREIGN KEY(org_id,project_id,record_id,evidence_version,evidence_revision) REFERENCES evidence_event(org_id,project_id,record_id,version,revision) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE receipt_disposition_evidence_check ADD CONSTRAINT rdp_chk_attachment_fk FOREIGN KEY(org_id,project_id,attachment_id,uploader_id) REFERENCES attachment(org_id,project_id,id,uploader_id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE receipt_disposition_title_proof ADD CONSTRAINT rdp_title_event_fk FOREIGN KEY(org_id,project_id,disposition_id,event_version,actor_id,operation) REFERENCES receipt_disposition_event(org_id,project_id,disposition_id,event_version,actor_id,operation) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE receipt_disposition_title_proof ADD CONSTRAINT rdp_title_attachment_fk FOREIGN KEY(org_id,project_id,attachment_id,uploader_id) REFERENCES attachment(org_id,project_id,id,uploader_id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE receipt_disposition_source_guard ADD CONSTRAINT rdp_guard_fact_fk FOREIGN KEY(org_id,project_id,receipt_id,receipt_content_version,split_id) REFERENCES receipt_arrival_fact(org_id,project_id,header_id,content_version,line_id) ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX cr_request_scope_idx ON compliance_rule_request(org_id,project_id,sku_id,id);
CREATE INDEX rdp_obj_scope_idx ON receipt_disposition(org_id,project_id,warehouse_id,id);
CREATE INDEX rdp_source_idx ON receipt_disposition(org_id,project_id,receipt_id,receipt_content_version,split_id);
DROP TRIGGER guard_permission_catalog ON permission;
DROP TRIGGER guard_role_permission_catalog ON role_permission;
INSERT INTO permission(code) VALUES ('compliance.policy.read'),('compliance.policy.request'),('compliance.policy.review'),('receipt.disposition.read'),('receipt.disposition.quality.review'),('receipt.disposition.finance.review');
INSERT INTO role_permission(role_code,permission_code) VALUES ('OWNER','compliance.policy.read'),('OWNER','compliance.policy.request'),('OWNER','compliance.policy.review'),('OWNER','receipt.disposition.read'),('FINANCE','receipt.disposition.read'),('ADMIN','receipt.disposition.read'),('WAREHOUSE','receipt.disposition.read'),('PURCHASER','receipt.disposition.read'),('ADMIN','receipt.disposition.quality.review'),('FINANCE','receipt.disposition.finance.review');
CREATE TRIGGER guard_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();
CREATE TRIGGER guard_role_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON role_permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();
UPDATE app_user SET auth_version=auth_version+1 WHERE EXISTS(SELECT 1 FROM user_role ur WHERE ur.org_id=app_user.org_id AND ur.user_id=app_user.id AND ur.role_code IN ('OWNER','FINANCE','ADMIN','WAREHOUSE','PURCHASER'));
CREATE FUNCTION cr_req_immutable_u_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER cr_req_immutable_u BEFORE UPDATE ON compliance_rule_request FOR EACH ROW EXECUTE FUNCTION cr_req_immutable_u_fn();

CREATE FUNCTION cr_req_immutable_d_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN OLD;
END; $$;
CREATE TRIGGER cr_req_immutable_d BEFORE DELETE ON compliance_rule_request FOR EACH ROW EXECUTE FUNCTION cr_req_immutable_d_fn();

CREATE FUNCTION cr_dec_immutable_u_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER cr_dec_immutable_u BEFORE UPDATE ON compliance_rule_decision FOR EACH ROW EXECUTE FUNCTION cr_dec_immutable_u_fn();

CREATE FUNCTION cr_dec_immutable_d_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN OLD;
END; $$;
CREATE TRIGGER cr_dec_immutable_d BEFORE DELETE ON compliance_rule_decision FOR EACH ROW EXECUTE FUNCTION cr_dec_immutable_d_fn();

CREATE FUNCTION cr_rev_immutable_u_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER cr_rev_immutable_u BEFORE UPDATE ON compliance_rule_revision FOR EACH ROW EXECUTE FUNCTION cr_rev_immutable_u_fn();

CREATE FUNCTION cr_rev_immutable_d_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN OLD;
END; $$;
CREATE TRIGGER cr_rev_immutable_d BEFORE DELETE ON compliance_rule_revision FOR EACH ROW EXECUTE FUNCTION cr_rev_immutable_d_fn();

CREATE FUNCTION cr_head_immutable_d_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN OLD;
END; $$;
CREATE TRIGGER cr_head_immutable_d BEFORE DELETE ON compliance_rule FOR EACH ROW EXECUTE FUNCTION cr_head_immutable_d_fn();

CREATE FUNCTION cr_ev_immutable_u_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER cr_ev_immutable_u BEFORE UPDATE ON compliance_rule_event FOR EACH ROW EXECUTE FUNCTION cr_ev_immutable_u_fn();

CREATE FUNCTION cr_ev_immutable_d_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN OLD;
END; $$;
CREATE TRIGGER cr_ev_immutable_d BEFORE DELETE ON compliance_rule_event FOR EACH ROW EXECUTE FUNCTION cr_ev_immutable_d_fn();

CREATE FUNCTION cr_cmd_immutable_u_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER cr_cmd_immutable_u BEFORE UPDATE ON compliance_rule_command FOR EACH ROW EXECUTE FUNCTION cr_cmd_immutable_u_fn();

CREATE FUNCTION cr_cmd_immutable_d_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN OLD;
END; $$;
CREATE TRIGGER cr_cmd_immutable_d BEFORE DELETE ON compliance_rule_command FOR EACH ROW EXECUTE FUNCTION cr_cmd_immutable_d_fn();

CREATE FUNCTION rdp_obj_immutable_u_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rdp_obj_immutable_u BEFORE UPDATE ON receipt_disposition FOR EACH ROW EXECUTE FUNCTION rdp_obj_immutable_u_fn();

CREATE FUNCTION rdp_obj_immutable_d_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN OLD;
END; $$;
CREATE TRIGGER rdp_obj_immutable_d BEFORE DELETE ON receipt_disposition FOR EACH ROW EXECUTE FUNCTION rdp_obj_immutable_d_fn();

CREATE FUNCTION rdp_ev_immutable_u_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rdp_ev_immutable_u BEFORE UPDATE ON receipt_disposition_event FOR EACH ROW EXECUTE FUNCTION rdp_ev_immutable_u_fn();

CREATE FUNCTION rdp_ev_immutable_d_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN OLD;
END; $$;
CREATE TRIGGER rdp_ev_immutable_d BEFORE DELETE ON receipt_disposition_event FOR EACH ROW EXECUTE FUNCTION rdp_ev_immutable_d_fn();

CREATE FUNCTION rdp_cmd_immutable_u_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rdp_cmd_immutable_u BEFORE UPDATE ON receipt_disposition_command FOR EACH ROW EXECUTE FUNCTION rdp_cmd_immutable_u_fn();

CREATE FUNCTION rdp_cmd_immutable_d_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN OLD;
END; $$;
CREATE TRIGGER rdp_cmd_immutable_d BEFORE DELETE ON receipt_disposition_command FOR EACH ROW EXECUTE FUNCTION rdp_cmd_immutable_d_fn();

CREATE FUNCTION rdp_ref_immutable_u_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rdp_ref_immutable_u BEFORE UPDATE ON receipt_disposition_report_ref FOR EACH ROW EXECUTE FUNCTION rdp_ref_immutable_u_fn();

CREATE FUNCTION rdp_ref_immutable_d_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN OLD;
END; $$;
CREATE TRIGGER rdp_ref_immutable_d BEFORE DELETE ON receipt_disposition_report_ref FOR EACH ROW EXECUTE FUNCTION rdp_ref_immutable_d_fn();

CREATE FUNCTION rdp_chk_immutable_u_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rdp_chk_immutable_u BEFORE UPDATE ON receipt_disposition_evidence_check FOR EACH ROW EXECUTE FUNCTION rdp_chk_immutable_u_fn();

CREATE FUNCTION rdp_chk_immutable_d_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN OLD;
END; $$;
CREATE TRIGGER rdp_chk_immutable_d BEFORE DELETE ON receipt_disposition_evidence_check FOR EACH ROW EXECUTE FUNCTION rdp_chk_immutable_d_fn();

CREATE FUNCTION rdp_title_immutable_u_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rdp_title_immutable_u BEFORE UPDATE ON receipt_disposition_title_proof FOR EACH ROW EXECUTE FUNCTION rdp_title_immutable_u_fn();

CREATE FUNCTION rdp_title_immutable_d_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN OLD;
END; $$;
CREATE TRIGGER rdp_title_immutable_d BEFORE DELETE ON receipt_disposition_title_proof FOR EACH ROW EXECUTE FUNCTION rdp_title_immutable_d_fn();

CREATE FUNCTION rdp_guard_immutable_d_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TRUE THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN OLD;
END; $$;
CREATE TRIGGER rdp_guard_immutable_d BEFORE DELETE ON receipt_disposition_source_guard FOR EACH ROW EXECUTE FUNCTION rdp_guard_immutable_d_fn();

CREATE FUNCTION cr_request_insert_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM project_profile pr JOIN project_sku ps ON ps.org_id=pr.org_id AND ps.project_id=pr.project_id JOIN sku sk ON sk.org_id=ps.org_id AND sk.id=ps.sku_id WHERE pr.org_id=NEW.org_id AND pr.project_id=NEW.project_id AND ps.sku_id=NEW.sku_id AND pr.kind IN ('BUSINESS','COMMON_POOL')) OR NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='OWNER' JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='compliance.policy.request' WHERE u.org_id=NEW.org_id AND u.id=NEW.maker_id AND u.enabled=1) OR NEW.expected_version<>(SELECT COALESCE(MAX(h.version),0) FROM compliance_rule h WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.sku_id=NEW.sku_id) OR NOT NOT EXISTS(SELECT 1 FROM compliance_rule h JOIN compliance_rule_revision v ON v.org_id=h.org_id AND v.project_id=h.project_id AND v.sku_id=h.sku_id AND v.version=h.version JOIN compliance_rule_decision dc ON dc.org_id=v.org_id AND dc.project_id=v.project_id AND dc.sku_id=v.sku_id AND dc.request_id=v.request_id AND dc.id=v.decision_id AND dc.result_version=v.version AND dc.operation='APPROVED'
 WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.sku_id=NEW.sku_id AND (dc.occurred_ms>NEW.created_ms OR to_char(to_timestamp(dc.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')>to_char(to_timestamp(NEW.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD'))) OR (NEW.state='ACTIVE' AND (NEW.valid_until_exclusive<=to_char(to_timestamp(NEW.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') OR NOT EXISTS(SELECT 1 FROM project_profile pr JOIN project_sku ps ON ps.org_id=pr.org_id AND ps.project_id=pr.project_id JOIN sku sk ON sk.org_id=ps.org_id AND sk.id=ps.sku_id WHERE pr.org_id=NEW.org_id AND pr.project_id=NEW.project_id AND ps.sku_id=NEW.sku_id AND pr.kind IN ('BUSINESS','COMMON_POOL') AND pr.status='ACTIVE' AND pr.valid_from<=to_char(to_timestamp(NEW.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (pr.valid_until_exclusive IS NULL OR pr.valid_until_exclusive>to_char(to_timestamp(NEW.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND ps.status='ACTIVE' AND ps.valid_from<=to_char(to_timestamp(NEW.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (ps.valid_until_exclusive IS NULL OR ps.valid_until_exclusive>to_char(to_timestamp(NEW.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND sk.status='ACTIVE'))) THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER cr_request_insert BEFORE INSERT ON compliance_rule_request FOR EACH ROW EXECUTE FUNCTION cr_request_insert_fn();

CREATE FUNCTION cr_decision_insert_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM compliance_rule_request r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.sku_id=NEW.sku_id AND r.id=NEW.request_id AND r.expected_version=NEW.expected_version AND r.maker_id=NEW.maker_id AND r.created_ms<=NEW.occurred_ms) OR NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='OWNER' JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='compliance.policy.review' WHERE u.org_id=NEW.org_id AND u.id=NEW.reviewer_id AND u.enabled=1) OR (NEW.operation='APPROVED' AND (NEW.expected_version<>(SELECT COALESCE(MAX(h.version),0) FROM compliance_rule h WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.sku_id=NEW.sku_id) OR NOT NOT EXISTS(SELECT 1 FROM compliance_rule h JOIN compliance_rule_revision v ON v.org_id=h.org_id AND v.project_id=h.project_id AND v.sku_id=h.sku_id AND v.version=h.version JOIN compliance_rule_decision dc ON dc.org_id=v.org_id AND dc.project_id=v.project_id AND dc.sku_id=v.sku_id AND dc.request_id=v.request_id AND dc.id=v.decision_id AND dc.result_version=v.version AND dc.operation='APPROVED'
 WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.sku_id=NEW.sku_id AND (dc.occurred_ms>NEW.occurred_ms OR to_char(to_timestamp(dc.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD'))) OR NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='OWNER' JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='compliance.policy.request' WHERE u.org_id=NEW.org_id AND u.id=NEW.maker_id AND u.enabled=1) OR ((SELECT r.state FROM compliance_rule_request r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.sku_id=NEW.sku_id AND r.id=NEW.request_id)='ACTIVE' AND ((SELECT r.valid_until_exclusive FROM compliance_rule_request r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.sku_id=NEW.sku_id AND r.id=NEW.request_id)<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') OR NOT EXISTS(SELECT 1 FROM project_profile pr JOIN project_sku ps ON ps.org_id=pr.org_id AND ps.project_id=pr.project_id JOIN sku sk ON sk.org_id=ps.org_id AND sk.id=ps.sku_id WHERE pr.org_id=NEW.org_id AND pr.project_id=NEW.project_id AND ps.sku_id=NEW.sku_id AND pr.kind IN ('BUSINESS','COMMON_POOL') AND pr.status='ACTIVE' AND pr.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (pr.valid_until_exclusive IS NULL OR pr.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND ps.status='ACTIVE' AND ps.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (ps.valid_until_exclusive IS NULL OR ps.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND sk.status='ACTIVE'))))) THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER cr_decision_insert BEFORE INSERT ON compliance_rule_decision FOR EACH ROW EXECUTE FUNCTION cr_decision_insert_fn();

CREATE FUNCTION cr_revision_insert_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW.version<>(SELECT COALESCE(MAX(h.version),0) FROM compliance_rule h WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.sku_id=NEW.sku_id)+1 OR NOT EXISTS(SELECT 1 FROM compliance_rule_decision d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.sku_id=NEW.sku_id AND d.request_id=NEW.request_id AND d.id=NEW.decision_id AND d.operation='APPROVED' AND d.result_version=NEW.version) THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER cr_revision_insert BEFORE INSERT ON compliance_rule_revision FOR EACH ROW EXECUTE FUNCTION cr_revision_insert_fn();

CREATE FUNCTION cr_head_insert_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW.version<>(SELECT COALESCE(MAX(h.version),0) FROM compliance_rule h WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.sku_id=NEW.sku_id)+1 OR NOT EXISTS(SELECT 1 FROM compliance_rule_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.sku_id=NEW.sku_id AND r.version=NEW.version) THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER cr_head_insert BEFORE INSERT ON compliance_rule FOR EACH ROW EXECUTE FUNCTION cr_head_insert_fn();

CREATE FUNCTION cr_head_update_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NOT (OLD.org_id=NEW.org_id AND OLD.project_id=NEW.project_id AND OLD.sku_id=NEW.sku_id AND NEW.version=OLD.version+1) OR NOT EXISTS(SELECT 1 FROM compliance_rule_revision r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.sku_id=NEW.sku_id AND r.version=NEW.version) THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER cr_head_update BEFORE UPDATE ON compliance_rule FOR EACH ROW EXECUTE FUNCTION cr_head_update_fn();

CREATE FUNCTION cr_revision_advance_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 
 INSERT INTO compliance_rule(org_id,project_id,sku_id,version) VALUES(NEW.org_id,NEW.project_id,NEW.sku_id,NEW.version) ON CONFLICT(org_id,project_id,sku_id) DO UPDATE SET version=EXCLUDED.version;
 RETURN NEW;
END; $$;
CREATE TRIGGER cr_revision_advance AFTER INSERT ON compliance_rule_revision FOR EACH ROW EXECUTE FUNCTION cr_revision_advance_fn();

CREATE FUNCTION cr_event_insert_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM compliance_rule_request r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.sku_id=NEW.sku_id AND r.id=NEW.request_id AND r.expected_version=NEW.expected_version AND ((NEW.operation='REQUESTED' AND r.event_id=NEW.id AND r.maker_id=NEW.actor_id AND r.created_ms=NEW.occurred_ms) OR
 (NEW.operation<>'REQUESTED' AND EXISTS(SELECT 1 FROM compliance_rule_decision d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.sku_id=NEW.sku_id AND d.request_id=NEW.request_id AND d.id=NEW.decision_id AND d.event_id=NEW.id AND d.reviewer_id=NEW.actor_id AND d.operation=NEW.operation AND d.expected_version=NEW.expected_version AND COALESCE(d.result_version,0)=COALESCE(NEW.result_version,0) AND d.occurred_ms=NEW.occurred_ms)))) THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER cr_event_insert BEFORE INSERT ON compliance_rule_event FOR EACH ROW EXECUTE FUNCTION cr_event_insert_fn();

CREATE FUNCTION rdp_request_insert_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM receipt_arrival a JOIN receipt_arrival_revision_line l ON l.org_id=a.org_id AND l.project_id=a.project_id AND l.header_id=a.id
 JOIN receipt_arrival_fact f ON f.org_id=l.org_id AND f.project_id=l.project_id AND f.header_id=l.header_id AND f.content_version=l.content_version AND f.line_id=l.line_id JOIN receipt_arrival_event ae ON ae.org_id=f.org_id AND ae.project_id=f.project_id AND ae.header_id=f.header_id AND ae.content_version=f.content_version AND ae.header_version=f.approval_header_version AND ae.operation=f.approval_operation AND ae.operation='APPROVE'
 WHERE a.org_id=NEW.org_id AND a.project_id=NEW.project_id AND a.id=NEW.receipt_id AND a.warehouse_id=NEW.warehouse_id AND l.content_version=NEW.receipt_content_version AND l.line_id=NEW.split_id AND l.sku_id=NEW.sku_id AND NEW.qty_e3<=l.custody_base_qty_e3 AND ae.occurred_ms<=NEW.created_ms AND to_char(to_timestamp(ae.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')<=to_char(to_timestamp(NEW.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) OR NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='WAREHOUSE'
 JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='receipt.record'
 JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id
 JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=NEW.warehouse_id
 WHERE u.org_id=NEW.org_id AND u.id=NEW.maker_id AND u.enabled=1)
 OR NEW.qty_e3>(SELECT l.custody_base_qty_e3 FROM receipt_arrival_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=NEW.receipt_id AND l.content_version=NEW.receipt_content_version AND l.line_id=NEW.split_id)-(SELECT COALESCE(SUM(d.qty_e3),0) FROM receipt_disposition d JOIN receipt_disposition_event e ON e.org_id=d.org_id AND e.project_id=d.project_id AND e.disposition_id=d.id AND e.operation='APPROVED' WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.receipt_id=NEW.receipt_id AND d.receipt_content_version=NEW.receipt_content_version AND d.split_id=NEW.split_id)
 OR (NEW.target<>'REJECTED' AND (NOT EXISTS(SELECT 1 FROM compliance_rule h JOIN compliance_rule_revision v ON v.org_id=h.org_id AND v.project_id=h.project_id AND v.sku_id=h.sku_id AND v.version=h.version JOIN compliance_rule_request p ON p.org_id=v.org_id AND p.project_id=v.project_id AND p.sku_id=v.sku_id AND p.id=v.request_id JOIN compliance_rule_decision dc ON dc.org_id=v.org_id AND dc.project_id=v.project_id AND dc.sku_id=v.sku_id AND dc.request_id=v.request_id AND dc.id=v.decision_id AND dc.result_version=v.version AND dc.operation='APPROVED'
 WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.sku_id=NEW.sku_id AND h.version=NEW.policy_version AND p.state='ACTIVE' AND p.valid_until_exclusive>to_char(to_timestamp(NEW.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND dc.occurred_ms<=NEW.created_ms AND to_char(to_timestamp(dc.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')<=to_char(to_timestamp(NEW.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) OR NOT EXISTS(SELECT 1 FROM receipt_arrival a JOIN receipt_arrival_revision_line l ON l.org_id=a.org_id AND l.project_id=a.project_id AND l.header_id=a.id
 JOIN receipt_arrival_fact f ON f.org_id=l.org_id AND f.project_id=l.project_id AND f.header_id=l.header_id AND f.content_version=l.content_version AND f.line_id=l.line_id JOIN receipt_arrival_event ae ON ae.org_id=f.org_id AND ae.project_id=f.project_id AND ae.header_id=f.header_id AND ae.content_version=f.content_version AND ae.header_version=f.approval_header_version AND ae.operation=f.approval_operation AND ae.operation='APPROVE'
 WHERE a.org_id=NEW.org_id AND a.project_id=NEW.project_id AND a.id=NEW.receipt_id AND a.warehouse_id=NEW.warehouse_id AND l.content_version=NEW.receipt_content_version AND l.line_id=NEW.split_id AND l.sku_id=NEW.sku_id AND NEW.qty_e3<=l.custody_base_qty_e3 AND ae.occurred_ms<=NEW.created_ms AND to_char(to_timestamp(ae.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')<=to_char(to_timestamp(NEW.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND f.lot_identity_state='IDENTIFIED' AND f.lot_id IS NOT NULL AND l.actual_manufacturer_id IS NOT NULL AND l.expiry_exclusive>to_char(to_timestamp(NEW.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND EXISTS(
 SELECT 1 FROM project_profile pr JOIN project_sku ps ON ps.org_id=pr.org_id AND ps.project_id=pr.project_id AND ps.sku_id=l.sku_id
 JOIN sku sk ON sk.org_id=ps.org_id AND sk.id=ps.sku_id
 JOIN project_warehouse pw ON pw.org_id=pr.org_id AND pw.project_id=pr.project_id AND pw.warehouse_id=a.warehouse_id
 JOIN warehouse_profile w ON w.org_id=pw.org_id AND w.warehouse_id=pw.warehouse_id
 JOIN project_supplier sp ON sp.org_id=pr.org_id AND sp.project_id=pr.project_id AND sp.supplier_id=l.supplier_id
 JOIN supplier su ON su.org_id=sp.org_id AND su.id=sp.supplier_id
 JOIN supplier_manufacturer ch ON ch.org_id=sp.org_id AND ch.supplier_id=sp.supplier_id AND ch.manufacturer_id=l.actual_manufacturer_id
 JOIN manufacturer mf ON mf.org_id=ch.org_id AND mf.id=ch.manufacturer_id
 JOIN production_lot lt ON lt.org_id=l.org_id AND lt.id=f.lot_id AND lt.manufacturer_id=mf.id AND lt.sku_id=sk.id AND lt.batch_no=l.batch_no AND lt.production_date=l.production_date AND lt.expiry_exclusive=l.expiry_exclusive
 WHERE pr.org_id=NEW.org_id AND pr.project_id=NEW.project_id AND pr.kind IN ('BUSINESS','COMMON_POOL') AND pr.status='ACTIVE' AND pr.valid_from<=to_char(to_timestamp(NEW.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (pr.valid_until_exclusive IS NULL OR pr.valid_until_exclusive>to_char(to_timestamp(NEW.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND ps.status='ACTIVE' AND ps.valid_from<=to_char(to_timestamp(NEW.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (ps.valid_until_exclusive IS NULL OR ps.valid_until_exclusive>to_char(to_timestamp(NEW.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND sk.status='ACTIVE' AND pw.status='ACTIVE' AND pw.valid_from<=to_char(to_timestamp(NEW.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (pw.valid_until_exclusive IS NULL OR pw.valid_until_exclusive>to_char(to_timestamp(NEW.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND w.status='ACTIVE' AND w.valid_from<=to_char(to_timestamp(NEW.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (w.valid_until_exclusive IS NULL OR w.valid_until_exclusive>to_char(to_timestamp(NEW.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND sp.status='ACTIVE' AND sp.valid_from<=to_char(to_timestamp(NEW.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (sp.valid_until_exclusive IS NULL OR sp.valid_until_exclusive>to_char(to_timestamp(NEW.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND su.status='ACTIVE' AND ch.status='ACTIVE' AND ch.valid_from<=to_char(to_timestamp(NEW.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (ch.valid_until_exclusive IS NULL OR ch.valid_until_exclusive>to_char(to_timestamp(NEW.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND mf.status='ACTIVE')))) THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rdp_request_insert BEFORE INSERT ON receipt_disposition FOR EACH ROW EXECUTE FUNCTION rdp_request_insert_fn();

CREATE FUNCTION rdp_ref_insert_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM receipt_disposition_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.disposition_id=NEW.disposition_id) OR NOT EXISTS(SELECT 1 FROM receipt_disposition d JOIN receipt_arrival a ON a.org_id=d.org_id AND a.project_id=d.project_id AND a.id=d.receipt_id AND a.warehouse_id=d.warehouse_id
 JOIN receipt_arrival_revision_line l ON l.org_id=d.org_id AND l.project_id=d.project_id AND l.header_id=d.receipt_id AND l.content_version=d.receipt_content_version AND l.line_id=d.split_id AND l.sku_id=d.sku_id
 JOIN receipt_arrival_fact f ON f.org_id=l.org_id AND f.project_id=l.project_id AND f.header_id=l.header_id AND f.content_version=l.content_version AND f.line_id=l.line_id JOIN compliance_rule_revision v ON v.org_id=d.org_id AND v.project_id=d.project_id AND v.sku_id=d.sku_id AND v.version=d.policy_version JOIN compliance_rule_request p ON p.org_id=v.org_id AND p.project_id=v.project_id AND p.sku_id=v.sku_id AND p.id=v.request_id JOIN evidence_record r ON r.org_id=d.org_id AND r.project_id=d.project_id AND r.id=NEW.record_id AND r.source_supplier_id=l.supplier_id
 JOIN evidence_event ev ON ev.org_id=r.org_id AND ev.project_id=r.project_id AND ev.record_id=r.id AND ev.version=NEW.evidence_version
 WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id AND d.target<>'REJECTED' AND ((NEW.slot='SUPPLIER_BUSINESS_LICENSE' AND p.require_supplier_license=1) OR (NEW.slot='MANUFACTURER_BUSINESS_LICENSE' AND p.require_manufacturer_license=1) OR (NEW.slot='MANUFACTURER_SC_LICENSE' AND p.require_manufacturer_sc=1) OR (NEW.slot='BATCH_INSPECTION_REPORT' AND p.require_batch_inspection=1) OR (NEW.slot='BATCH_CONFORMITY_CERTIFICATE' AND p.require_batch_conformity=1)) AND ((NEW.slot='SUPPLIER_BUSINESS_LICENSE' AND r.scope_kind='SUPPLIER_SUBJECT' AND r.type='BUSINESS_LICENSE' AND r.manufacturer_id IS NULL)
 OR (NEW.slot='MANUFACTURER_BUSINESS_LICENSE' AND r.scope_kind='MANUFACTURER_SUBJECT' AND r.type='BUSINESS_LICENSE' AND r.manufacturer_id=l.actual_manufacturer_id)
 OR (NEW.slot='MANUFACTURER_SC_LICENSE' AND r.scope_kind='MANUFACTURER_SUBJECT' AND r.type='SC_LICENSE' AND r.manufacturer_id=l.actual_manufacturer_id)
 OR (NEW.slot IN ('BATCH_INSPECTION_REPORT','BATCH_CONFORMITY_CERTIFICATE') AND r.scope_kind='PRODUCTION_BATCH'
 AND ((NEW.slot='BATCH_INSPECTION_REPORT' AND r.type='INSPECTION_REPORT') OR (NEW.slot='BATCH_CONFORMITY_CERTIFICATE' AND r.type='CONFORMITY_CERTIFICATE'))
 AND r.manufacturer_id=l.actual_manufacturer_id AND r.sku_id=l.sku_id AND r.batch_no=l.batch_no AND r.production_date=l.production_date))
 AND ev.revision=(SELECT MAX(x.revision) FROM evidence_event x WHERE x.org_id=ev.org_id AND x.project_id=ev.project_id AND x.record_id=ev.record_id AND x.version=ev.version) AND ev.after_state<>'DRAFT' AND ev.occurred_ms<=d.created_ms AND to_char(to_timestamp(ev.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')<=to_char(to_timestamp(d.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rdp_ref_insert BEFORE INSERT ON receipt_disposition_report_ref FOR EACH ROW EXECUTE FUNCTION rdp_ref_insert_fn();

CREATE FUNCTION rdp_evidence_check_insert_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM receipt_disposition_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.disposition_id=NEW.disposition_id AND e.event_version=NEW.event_version) OR NOT EXISTS(SELECT 1 FROM receipt_disposition d JOIN compliance_rule_revision v ON v.org_id=d.org_id AND v.project_id=d.project_id AND v.sku_id=d.sku_id AND v.version=d.policy_version JOIN compliance_rule_request p ON p.org_id=v.org_id AND p.project_id=v.project_id AND p.sku_id=v.sku_id AND p.id=v.request_id
 WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id AND d.target<>'REJECTED' AND ((NEW.slot='SUPPLIER_BUSINESS_LICENSE' AND p.require_supplier_license=1) OR (NEW.slot='MANUFACTURER_BUSINESS_LICENSE' AND p.require_manufacturer_license=1) OR (NEW.slot='MANUFACTURER_SC_LICENSE' AND p.require_manufacturer_sc=1) OR (NEW.slot='BATCH_INSPECTION_REPORT' AND p.require_batch_inspection=1) OR (NEW.slot='BATCH_CONFORMITY_CERTIFICATE' AND p.require_batch_conformity=1))
 AND ((NEW.outcome='CURRENT_APPROVED_VERIFIED' AND EXISTS(SELECT 1 FROM receipt_disposition_report_ref rf WHERE rf.org_id=NEW.org_id AND rf.project_id=NEW.project_id AND rf.disposition_id=NEW.disposition_id AND rf.slot=NEW.slot AND EXISTS(SELECT 1 FROM evidence_version v JOIN evidence_event e ON e.org_id=v.org_id AND e.project_id=v.project_id AND e.record_id=v.record_id AND e.version=v.version
 WHERE v.org_id=rf.org_id AND v.project_id=rf.project_id AND v.record_id=rf.record_id AND v.version=rf.evidence_version AND v.version=(SELECT MAX(x.version) FROM evidence_version x WHERE x.org_id=v.org_id AND x.project_id=v.project_id AND x.record_id=v.record_id)
 AND e.revision=(SELECT MAX(x.revision) FROM evidence_event x WHERE x.org_id=v.org_id AND x.project_id=v.project_id AND x.record_id=v.record_id AND x.version=v.version) AND e.after_state='APPROVED'
 AND v.issued_on IS NOT NULL AND v.issued_on<=NEW.checked_day AND v.valid_from IS NOT NULL AND v.valid_from<=NEW.checked_day AND v.end_exclusive IS NOT NULL AND v.end_exclusive>NEW.checked_day AND e.revision=NEW.evidence_revision AND v.attachment_id=NEW.attachment_id AND v.maker_id=NEW.uploader_id AND rf.record_id=NEW.record_id AND rf.evidence_version=NEW.evidence_version)))
 OR (NEW.outcome='BATCH_REPORT_MISSING_OR_NOT_CURRENT_APPROVED' AND d.target='READY_OWNED_QUARANTINE' AND p.allow_owned_quarantine=1 AND NOT EXISTS(SELECT 1 FROM receipt_disposition_report_ref rf WHERE rf.org_id=NEW.org_id AND rf.project_id=NEW.project_id AND rf.disposition_id=NEW.disposition_id AND rf.slot=NEW.slot AND EXISTS(SELECT 1 FROM evidence_version v JOIN evidence_event e ON e.org_id=v.org_id AND e.project_id=v.project_id AND e.record_id=v.record_id AND e.version=v.version
 WHERE v.org_id=rf.org_id AND v.project_id=rf.project_id AND v.record_id=rf.record_id AND v.version=rf.evidence_version AND v.version=(SELECT MAX(x.version) FROM evidence_version x WHERE x.org_id=v.org_id AND x.project_id=v.project_id AND x.record_id=v.record_id)
 AND e.revision=(SELECT MAX(x.revision) FROM evidence_event x WHERE x.org_id=v.org_id AND x.project_id=v.project_id AND x.record_id=v.record_id AND x.version=v.version) AND e.after_state='APPROVED'
 AND v.issued_on IS NOT NULL AND v.issued_on<=NEW.checked_day AND v.valid_from IS NOT NULL AND v.valid_from<=NEW.checked_day AND v.end_exclusive IS NOT NULL AND v.end_exclusive>NEW.checked_day))))) THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rdp_evidence_check_insert BEFORE INSERT ON receipt_disposition_evidence_check FOR EACH ROW EXECUTE FUNCTION rdp_evidence_check_insert_fn();

CREATE FUNCTION rdp_title_insert_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM receipt_disposition_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.disposition_id=NEW.disposition_id AND e.event_version=NEW.event_version) OR NOT EXISTS(SELECT 1 FROM receipt_disposition d JOIN compliance_rule_revision v ON v.org_id=d.org_id AND v.project_id=d.project_id AND v.sku_id=d.sku_id AND v.version=d.policy_version JOIN compliance_rule_request p ON p.org_id=v.org_id AND p.project_id=v.project_id AND p.sku_id=v.sku_id AND p.id=v.request_id
 WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id AND d.target<>'REJECTED' AND p.cost_basis=NEW.cost_basis
 AND NOT EXISTS(SELECT 1 FROM evidence_version q WHERE q.org_id=NEW.org_id AND q.project_id=NEW.project_id AND q.attachment_id=NEW.attachment_id)) THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rdp_title_insert BEFORE INSERT ON receipt_disposition_title_proof FOR EACH ROW EXECUTE FUNCTION rdp_title_insert_fn();

CREATE FUNCTION rdp_event_insert_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW.event_version<>(SELECT COALESCE(MAX(e.event_version),0) FROM receipt_disposition_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.disposition_id=NEW.disposition_id)+1 OR NEW.occurred_ms<(SELECT COALESCE(MAX(e.occurred_ms),0) FROM receipt_disposition_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.disposition_id=NEW.disposition_id) OR NEW.occurred_ms<(SELECT d.created_ms FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id) OR NOT EXISTS(SELECT 1 FROM receipt_disposition d JOIN receipt_arrival a ON a.org_id=d.org_id AND a.project_id=d.project_id AND a.id=d.receipt_id AND a.warehouse_id=d.warehouse_id
 JOIN receipt_arrival_revision_line l ON l.org_id=d.org_id AND l.project_id=d.project_id AND l.header_id=d.receipt_id AND l.content_version=d.receipt_content_version AND l.line_id=d.split_id AND l.sku_id=d.sku_id
 JOIN receipt_arrival_fact f ON f.org_id=l.org_id AND f.project_id=l.project_id AND f.header_id=l.header_id AND f.content_version=l.content_version AND f.line_id=l.line_id JOIN receipt_arrival_event ae ON ae.org_id=f.org_id AND ae.project_id=f.project_id AND ae.header_id=f.header_id AND ae.content_version=f.content_version AND ae.header_version=f.approval_header_version AND ae.operation=f.approval_operation AND ae.operation='APPROVE' WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id AND ae.occurred_ms<=NEW.occurred_ms AND to_char(to_timestamp(ae.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD'))
 OR EXISTS(SELECT 1 FROM receipt_disposition_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.disposition_id=NEW.disposition_id AND e.operation='APPROVED') OR EXISTS(SELECT 1 FROM receipt_disposition_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.disposition_id=NEW.disposition_id AND e.operation='REJECTED')
 OR (NEW.operation='SUBMITTED' AND (NEW.event_version<>1 OR NEW.actor_id<>(SELECT d.maker_id FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id) OR NEW.occurred_ms<>(SELECT d.created_ms FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id) OR NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='WAREHOUSE'
 JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='receipt.record'
 JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id
 JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=(SELECT d.warehouse_id FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id)
 WHERE u.org_id=NEW.org_id AND u.id=(SELECT d.maker_id FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id) AND u.enabled=1)))
 OR (NEW.operation<>'SUBMITTED' AND NOT EXISTS(SELECT 1 FROM receipt_disposition_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.disposition_id=NEW.disposition_id AND e.operation='SUBMITTED'))
 OR (NEW.operation IN ('QUALITY_REVIEWED','FINANCE_REVIEWED') AND ((SELECT d.target FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id)='REJECTED' OR NEW.actor_id=(SELECT d.maker_id FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id) OR NOT EXISTS(SELECT 1 FROM receipt_disposition d JOIN receipt_arrival a ON a.org_id=d.org_id AND a.project_id=d.project_id AND a.id=d.receipt_id AND a.warehouse_id=d.warehouse_id
 JOIN receipt_arrival_revision_line l ON l.org_id=d.org_id AND l.project_id=d.project_id AND l.header_id=d.receipt_id AND l.content_version=d.receipt_content_version AND l.line_id=d.split_id AND l.sku_id=d.sku_id
 JOIN receipt_arrival_fact f ON f.org_id=l.org_id AND f.project_id=l.project_id AND f.header_id=l.header_id AND f.content_version=l.content_version AND f.line_id=l.line_id WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id AND EXISTS(SELECT 1 FROM compliance_rule h JOIN compliance_rule_revision v ON v.org_id=h.org_id AND v.project_id=h.project_id AND v.sku_id=h.sku_id AND v.version=h.version JOIN compliance_rule_request p ON p.org_id=v.org_id AND p.project_id=v.project_id AND p.sku_id=v.sku_id AND p.id=v.request_id JOIN compliance_rule_decision dc ON dc.org_id=v.org_id AND dc.project_id=v.project_id AND dc.sku_id=v.sku_id AND dc.request_id=v.request_id AND dc.id=v.decision_id AND dc.result_version=v.version AND dc.operation='APPROVED'
 WHERE h.org_id=d.org_id AND h.project_id=d.project_id AND h.sku_id=d.sku_id AND h.version=d.policy_version AND p.state='ACTIVE' AND p.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND dc.occurred_ms<=NEW.occurred_ms AND to_char(to_timestamp(dc.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND f.lot_identity_state='IDENTIFIED' AND f.lot_id IS NOT NULL AND l.actual_manufacturer_id IS NOT NULL AND l.expiry_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND EXISTS(
 SELECT 1 FROM project_profile pr JOIN project_sku ps ON ps.org_id=pr.org_id AND ps.project_id=pr.project_id AND ps.sku_id=l.sku_id
 JOIN sku sk ON sk.org_id=ps.org_id AND sk.id=ps.sku_id
 JOIN project_warehouse pw ON pw.org_id=pr.org_id AND pw.project_id=pr.project_id AND pw.warehouse_id=a.warehouse_id
 JOIN warehouse_profile w ON w.org_id=pw.org_id AND w.warehouse_id=pw.warehouse_id
 JOIN project_supplier sp ON sp.org_id=pr.org_id AND sp.project_id=pr.project_id AND sp.supplier_id=l.supplier_id
 JOIN supplier su ON su.org_id=sp.org_id AND su.id=sp.supplier_id
 JOIN supplier_manufacturer ch ON ch.org_id=sp.org_id AND ch.supplier_id=sp.supplier_id AND ch.manufacturer_id=l.actual_manufacturer_id
 JOIN manufacturer mf ON mf.org_id=ch.org_id AND mf.id=ch.manufacturer_id
 JOIN production_lot lt ON lt.org_id=l.org_id AND lt.id=f.lot_id AND lt.manufacturer_id=mf.id AND lt.sku_id=sk.id AND lt.batch_no=l.batch_no AND lt.production_date=l.production_date AND lt.expiry_exclusive=l.expiry_exclusive
 WHERE pr.org_id=d.org_id AND pr.project_id=d.project_id AND pr.kind IN ('BUSINESS','COMMON_POOL') AND pr.status='ACTIVE' AND pr.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (pr.valid_until_exclusive IS NULL OR pr.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND ps.status='ACTIVE' AND ps.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (ps.valid_until_exclusive IS NULL OR ps.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND sk.status='ACTIVE' AND pw.status='ACTIVE' AND pw.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (pw.valid_until_exclusive IS NULL OR pw.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND w.status='ACTIVE' AND w.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (w.valid_until_exclusive IS NULL OR w.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND sp.status='ACTIVE' AND sp.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (sp.valid_until_exclusive IS NULL OR sp.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND su.status='ACTIVE' AND ch.status='ACTIVE' AND ch.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (ch.valid_until_exclusive IS NULL OR ch.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND mf.status='ACTIVE'))))
 OR (NEW.operation='QUALITY_REVIEWED' AND (NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='ADMIN'
 JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='receipt.disposition.quality.review'
 JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id
 JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=(SELECT d.warehouse_id FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id)
 WHERE u.org_id=NEW.org_id AND u.id=NEW.actor_id AND u.enabled=1) OR ((SELECT e.actor_id FROM receipt_disposition_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.disposition_id=NEW.disposition_id AND e.operation='FINANCE_REVIEWED') IS NOT NULL AND NEW.actor_id=(SELECT e.actor_id FROM receipt_disposition_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.disposition_id=NEW.disposition_id AND e.operation='FINANCE_REVIEWED')) OR (NOT EXISTS(SELECT 1 FROM receipt_disposition d JOIN receipt_arrival a ON a.org_id=d.org_id AND a.project_id=d.project_id AND a.id=d.receipt_id AND a.warehouse_id=d.warehouse_id
 JOIN receipt_arrival_revision_line l ON l.org_id=d.org_id AND l.project_id=d.project_id AND l.header_id=d.receipt_id AND l.content_version=d.receipt_content_version AND l.line_id=d.split_id AND l.sku_id=d.sku_id
 JOIN receipt_arrival_fact f ON f.org_id=l.org_id AND f.project_id=l.project_id AND f.header_id=l.header_id AND f.content_version=l.content_version AND f.line_id=l.line_id WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id AND EXISTS(SELECT 1 FROM compliance_rule h JOIN compliance_rule_revision v ON v.org_id=h.org_id AND v.project_id=h.project_id AND v.sku_id=h.sku_id AND v.version=h.version JOIN compliance_rule_request p ON p.org_id=v.org_id AND p.project_id=v.project_id AND p.sku_id=v.sku_id AND p.id=v.request_id JOIN compliance_rule_decision dc ON dc.org_id=v.org_id AND dc.project_id=v.project_id AND dc.sku_id=v.sku_id AND dc.request_id=v.request_id AND dc.id=v.decision_id AND dc.result_version=v.version AND dc.operation='APPROVED'
 WHERE h.org_id=d.org_id AND h.project_id=d.project_id AND h.sku_id=d.sku_id AND h.version=d.policy_version AND p.state='ACTIVE' AND p.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND dc.occurred_ms<=NEW.occurred_ms AND to_char(to_timestamp(dc.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND f.lot_identity_state='IDENTIFIED' AND f.lot_id IS NOT NULL AND l.actual_manufacturer_id IS NOT NULL AND l.expiry_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND EXISTS(
 SELECT 1 FROM project_profile pr JOIN project_sku ps ON ps.org_id=pr.org_id AND ps.project_id=pr.project_id AND ps.sku_id=l.sku_id
 JOIN sku sk ON sk.org_id=ps.org_id AND sk.id=ps.sku_id
 JOIN project_warehouse pw ON pw.org_id=pr.org_id AND pw.project_id=pr.project_id AND pw.warehouse_id=a.warehouse_id
 JOIN warehouse_profile w ON w.org_id=pw.org_id AND w.warehouse_id=pw.warehouse_id
 JOIN project_supplier sp ON sp.org_id=pr.org_id AND sp.project_id=pr.project_id AND sp.supplier_id=l.supplier_id
 JOIN supplier su ON su.org_id=sp.org_id AND su.id=sp.supplier_id
 JOIN supplier_manufacturer ch ON ch.org_id=sp.org_id AND ch.supplier_id=sp.supplier_id AND ch.manufacturer_id=l.actual_manufacturer_id
 JOIN manufacturer mf ON mf.org_id=ch.org_id AND mf.id=ch.manufacturer_id
 JOIN production_lot lt ON lt.org_id=l.org_id AND lt.id=f.lot_id AND lt.manufacturer_id=mf.id AND lt.sku_id=sk.id AND lt.batch_no=l.batch_no AND lt.production_date=l.production_date AND lt.expiry_exclusive=l.expiry_exclusive
 WHERE pr.org_id=d.org_id AND pr.project_id=d.project_id AND pr.kind IN ('BUSINESS','COMMON_POOL') AND pr.status='ACTIVE' AND pr.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (pr.valid_until_exclusive IS NULL OR pr.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND ps.status='ACTIVE' AND ps.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (ps.valid_until_exclusive IS NULL OR ps.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND sk.status='ACTIVE' AND pw.status='ACTIVE' AND pw.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (pw.valid_until_exclusive IS NULL OR pw.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND w.status='ACTIVE' AND w.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (w.valid_until_exclusive IS NULL OR w.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND sp.status='ACTIVE' AND sp.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (sp.valid_until_exclusive IS NULL OR sp.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND su.status='ACTIVE' AND ch.status='ACTIVE' AND ch.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (ch.valid_until_exclusive IS NULL OR ch.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND mf.status='ACTIVE')) OR EXISTS(SELECT 1 FROM receipt_disposition_report_ref rf JOIN evidence_event lev ON lev.org_id=rf.org_id AND lev.project_id=rf.project_id AND lev.record_id=rf.record_id AND lev.version=rf.evidence_version
 JOIN evidence_version mver ON mver.org_id=rf.org_id AND mver.project_id=rf.project_id AND mver.record_id=rf.record_id AND mver.version=rf.evidence_version JOIN attachment mfile ON mfile.org_id=mver.org_id AND mfile.project_id=mver.project_id AND mfile.id=mver.attachment_id AND mfile.uploader_id=mver.maker_id
 WHERE rf.org_id=NEW.org_id AND rf.project_id=NEW.project_id AND rf.disposition_id=NEW.disposition_id AND lev.revision=(SELECT MAX(x.revision) FROM evidence_event x WHERE x.org_id=lev.org_id AND x.project_id=lev.project_id AND x.record_id=lev.record_id AND x.version=lev.version) AND (lev.occurred_ms>NEW.occurred_ms OR to_char(to_timestamp(lev.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') OR mfile.created_ms>NEW.occurred_ms OR to_char(to_timestamp(mfile.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD'))) OR (SELECT COUNT(*) FROM receipt_disposition_evidence_check c WHERE c.org_id=NEW.org_id AND c.project_id=NEW.project_id AND c.disposition_id=NEW.disposition_id AND c.event_version=NEW.event_version)<>(SELECT p.require_supplier_license+p.require_manufacturer_license+p.require_manufacturer_sc+p.require_batch_inspection+p.require_batch_conformity FROM receipt_disposition d JOIN receipt_arrival a ON a.org_id=d.org_id AND a.project_id=d.project_id AND a.id=d.receipt_id AND a.warehouse_id=d.warehouse_id
 JOIN receipt_arrival_revision_line l ON l.org_id=d.org_id AND l.project_id=d.project_id AND l.header_id=d.receipt_id AND l.content_version=d.receipt_content_version AND l.line_id=d.split_id AND l.sku_id=d.sku_id
 JOIN receipt_arrival_fact f ON f.org_id=l.org_id AND f.project_id=l.project_id AND f.header_id=l.header_id AND f.content_version=l.content_version AND f.line_id=l.line_id JOIN compliance_rule_revision v ON v.org_id=d.org_id AND v.project_id=d.project_id AND v.sku_id=d.sku_id AND v.version=d.policy_version JOIN compliance_rule_request p ON p.org_id=v.org_id AND p.project_id=v.project_id AND p.sku_id=v.sku_id AND p.id=v.request_id WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id) OR EXISTS(SELECT 1 FROM receipt_disposition_evidence_check c WHERE c.org_id=NEW.org_id AND c.project_id=NEW.project_id AND c.disposition_id=NEW.disposition_id AND c.event_version=NEW.event_version AND (c.actor_id<>NEW.actor_id OR c.operation<>NEW.operation OR c.checked_day<>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')
 OR (c.outcome='CURRENT_APPROVED_VERIFIED' AND NOT EXISTS(SELECT 1 FROM receipt_disposition_report_ref rf WHERE rf.org_id=c.org_id AND rf.project_id=c.project_id AND rf.disposition_id=c.disposition_id AND rf.slot=c.slot AND EXISTS(SELECT 1 FROM evidence_version v JOIN evidence_event e ON e.org_id=v.org_id AND e.project_id=v.project_id AND e.record_id=v.record_id AND e.version=v.version
 WHERE v.org_id=rf.org_id AND v.project_id=rf.project_id AND v.record_id=rf.record_id AND v.version=rf.evidence_version AND v.version=(SELECT MAX(x.version) FROM evidence_version x WHERE x.org_id=v.org_id AND x.project_id=v.project_id AND x.record_id=v.record_id)
 AND e.revision=(SELECT MAX(x.revision) FROM evidence_event x WHERE x.org_id=v.org_id AND x.project_id=v.project_id AND x.record_id=v.record_id AND x.version=v.version) AND e.after_state='APPROVED'
 AND v.issued_on IS NOT NULL AND v.issued_on<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND v.valid_from IS NOT NULL AND v.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND v.end_exclusive IS NOT NULL AND v.end_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND e.revision=c.evidence_revision AND v.attachment_id=c.attachment_id AND v.maker_id=c.uploader_id AND rf.record_id=c.record_id AND rf.evidence_version=c.evidence_version AND e.occurred_ms<=NEW.occurred_ms AND to_char(to_timestamp(e.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND EXISTS(SELECT 1 FROM attachment mdoc WHERE mdoc.org_id=v.org_id AND mdoc.project_id=v.project_id AND mdoc.id=v.attachment_id AND mdoc.uploader_id=v.maker_id AND mdoc.created_ms<=NEW.occurred_ms AND to_char(to_timestamp(mdoc.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')))))
 OR (c.outcome='BATCH_REPORT_MISSING_OR_NOT_CURRENT_APPROVED' AND EXISTS(SELECT 1 FROM receipt_disposition_report_ref rf WHERE rf.org_id=c.org_id AND rf.project_id=c.project_id AND rf.disposition_id=c.disposition_id AND rf.slot=c.slot AND EXISTS(SELECT 1 FROM evidence_version v JOIN evidence_event e ON e.org_id=v.org_id AND e.project_id=v.project_id AND e.record_id=v.record_id AND e.version=v.version
 WHERE v.org_id=rf.org_id AND v.project_id=rf.project_id AND v.record_id=rf.record_id AND v.version=rf.evidence_version AND v.version=(SELECT MAX(x.version) FROM evidence_version x WHERE x.org_id=v.org_id AND x.project_id=v.project_id AND x.record_id=v.record_id)
 AND e.revision=(SELECT MAX(x.revision) FROM evidence_event x WHERE x.org_id=v.org_id AND x.project_id=v.project_id AND x.record_id=v.record_id AND x.version=v.version) AND e.after_state='APPROVED'
 AND v.issued_on IS NOT NULL AND v.issued_on<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND v.valid_from IS NOT NULL AND v.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND v.end_exclusive IS NOT NULL AND v.end_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND e.occurred_ms<=NEW.occurred_ms AND to_char(to_timestamp(e.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND EXISTS(SELECT 1 FROM attachment mdoc WHERE mdoc.org_id=v.org_id AND mdoc.project_id=v.project_id AND mdoc.id=v.attachment_id AND mdoc.uploader_id=v.maker_id AND mdoc.created_ms<=NEW.occurred_ms AND to_char(to_timestamp(mdoc.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD'))))))) OR NEW.hold_batch IS NULL OR NEW.hold_days IS NULL OR NEW.hold_batch<>(CASE WHEN EXISTS(SELECT 1 FROM receipt_disposition_evidence_check c WHERE c.org_id=NEW.org_id AND c.project_id=NEW.project_id AND c.disposition_id=NEW.disposition_id AND c.event_version=NEW.event_version AND c.outcome='BATCH_REPORT_MISSING_OR_NOT_CURRENT_APPROVED') THEN 1 ELSE 0 END) OR NEW.hold_days<>((SELECT CASE WHEN (l.expiry_exclusive::date-(to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD'))::date)<p.minimum_remaining_days THEN 1 ELSE 0 END FROM receipt_disposition d JOIN receipt_arrival a ON a.org_id=d.org_id AND a.project_id=d.project_id AND a.id=d.receipt_id AND a.warehouse_id=d.warehouse_id
 JOIN receipt_arrival_revision_line l ON l.org_id=d.org_id AND l.project_id=d.project_id AND l.header_id=d.receipt_id AND l.content_version=d.receipt_content_version AND l.line_id=d.split_id AND l.sku_id=d.sku_id
 JOIN receipt_arrival_fact f ON f.org_id=l.org_id AND f.project_id=l.project_id AND f.header_id=l.header_id AND f.content_version=l.content_version AND f.line_id=l.line_id JOIN compliance_rule_revision v ON v.org_id=d.org_id AND v.project_id=d.project_id AND v.sku_id=d.sku_id AND v.version=d.policy_version JOIN compliance_rule_request p ON p.org_id=v.org_id AND p.project_id=v.project_id AND p.sku_id=v.sku_id AND p.id=v.request_id WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id))
 OR ((SELECT d.target FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id)='READY_OWNED_QUALIFIED' AND (NEW.hold_batch<>0 OR NEW.hold_days<>0))
 OR ((SELECT d.target FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id)='READY_OWNED_QUARANTINE' AND ((SELECT p.allow_owned_quarantine FROM receipt_disposition d JOIN receipt_arrival a ON a.org_id=d.org_id AND a.project_id=d.project_id AND a.id=d.receipt_id AND a.warehouse_id=d.warehouse_id
 JOIN receipt_arrival_revision_line l ON l.org_id=d.org_id AND l.project_id=d.project_id AND l.header_id=d.receipt_id AND l.content_version=d.receipt_content_version AND l.line_id=d.split_id AND l.sku_id=d.sku_id
 JOIN receipt_arrival_fact f ON f.org_id=l.org_id AND f.project_id=l.project_id AND f.header_id=l.header_id AND f.content_version=l.content_version AND f.line_id=l.line_id JOIN compliance_rule_revision v ON v.org_id=d.org_id AND v.project_id=d.project_id AND v.sku_id=d.sku_id AND v.version=d.policy_version JOIN compliance_rule_request p ON p.org_id=v.org_id AND p.project_id=v.project_id AND p.sku_id=v.sku_id AND p.id=v.request_id WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id)<>1 OR NEW.hold_batch+NEW.hold_days<1)))))
 OR (NEW.operation='FINANCE_REVIEWED' AND (NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='FINANCE'
 JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='receipt.disposition.finance.review'
 JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id
 JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=(SELECT d.warehouse_id FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id)
 WHERE u.org_id=NEW.org_id AND u.id=NEW.actor_id AND u.enabled=1) OR ((SELECT e.actor_id FROM receipt_disposition_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.disposition_id=NEW.disposition_id AND e.operation='QUALITY_REVIEWED') IS NOT NULL AND NEW.actor_id=(SELECT e.actor_id FROM receipt_disposition_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.disposition_id=NEW.disposition_id AND e.operation='QUALITY_REVIEWED')) OR NOT EXISTS(SELECT 1 FROM receipt_disposition_title_proof p JOIN attachment td ON td.org_id=p.org_id AND td.project_id=p.project_id AND td.id=p.attachment_id AND td.uploader_id=p.uploader_id WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.disposition_id=NEW.disposition_id AND p.event_version=NEW.event_version AND p.actor_id=NEW.actor_id AND td.created_ms<=NEW.occurred_ms AND to_char(to_timestamp(td.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND NOT EXISTS(SELECT 1 FROM evidence_version z WHERE z.org_id=p.org_id AND z.project_id=p.project_id AND z.attachment_id=p.attachment_id))))
 OR (NEW.operation IN ('APPROVED','REJECTED') AND (NEW.actor_id=(SELECT d.maker_id FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id) OR NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='OWNER' JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='receipt.approve' WHERE u.org_id=NEW.org_id AND u.id=NEW.actor_id AND u.enabled=1)))
 OR (NEW.operation='APPROVED' AND (((SELECT e.actor_id FROM receipt_disposition_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.disposition_id=NEW.disposition_id AND e.operation='QUALITY_REVIEWED') IS NOT NULL AND NEW.actor_id=(SELECT e.actor_id FROM receipt_disposition_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.disposition_id=NEW.disposition_id AND e.operation='QUALITY_REVIEWED')) OR ((SELECT e.actor_id FROM receipt_disposition_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.disposition_id=NEW.disposition_id AND e.operation='FINANCE_REVIEWED') IS NOT NULL AND NEW.actor_id=(SELECT e.actor_id FROM receipt_disposition_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.disposition_id=NEW.disposition_id AND e.operation='FINANCE_REVIEWED'))))
 OR (NEW.operation='APPROVED' AND (NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='WAREHOUSE'
 JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='receipt.record'
 JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id
 JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=(SELECT d.warehouse_id FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id)
 WHERE u.org_id=NEW.org_id AND u.id=(SELECT d.maker_id FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id) AND u.enabled=1) OR ((SELECT d.target FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id)='REJECTED' AND (NEW.hold_batch IS NOT NULL OR NEW.hold_days IS NOT NULL)) OR ((SELECT d.target FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id)<>'REJECTED' AND (
 NOT EXISTS(SELECT 1 FROM receipt_disposition_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.disposition_id=NEW.disposition_id AND e.operation='QUALITY_REVIEWED') OR NOT EXISTS(SELECT 1 FROM receipt_disposition_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.disposition_id=NEW.disposition_id AND e.operation='FINANCE_REVIEWED') OR (SELECT e.actor_id FROM receipt_disposition_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.disposition_id=NEW.disposition_id AND e.operation='QUALITY_REVIEWED')=(SELECT e.actor_id FROM receipt_disposition_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.disposition_id=NEW.disposition_id AND e.operation='FINANCE_REVIEWED')
 OR NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='ADMIN'
 JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='receipt.disposition.quality.review'
 JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id
 JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=(SELECT d.warehouse_id FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id)
 WHERE u.org_id=NEW.org_id AND u.id=(SELECT e.actor_id FROM receipt_disposition_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.disposition_id=NEW.disposition_id AND e.operation='QUALITY_REVIEWED') AND u.enabled=1) OR NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='FINANCE'
 JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='receipt.disposition.finance.review'
 JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id
 JOIN warehouse_member wm ON wm.org_id=ur.org_id AND wm.user_id=ur.user_id AND wm.role_code=ur.role_code AND wm.warehouse_id=(SELECT d.warehouse_id FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id)
 WHERE u.org_id=NEW.org_id AND u.id=(SELECT e.actor_id FROM receipt_disposition_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.disposition_id=NEW.disposition_id AND e.operation='FINANCE_REVIEWED') AND u.enabled=1)
 OR NOT EXISTS(SELECT 1 FROM receipt_disposition_title_proof p JOIN attachment td ON td.org_id=p.org_id AND td.project_id=p.project_id AND td.id=p.attachment_id AND td.uploader_id=p.uploader_id WHERE td.created_ms<=NEW.occurred_ms AND to_char(to_timestamp(td.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.disposition_id=NEW.disposition_id AND p.event_version=(SELECT e.event_version FROM receipt_disposition_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.disposition_id=NEW.disposition_id AND e.operation='FINANCE_REVIEWED') AND p.actor_id=(SELECT e.actor_id FROM receipt_disposition_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.disposition_id=NEW.disposition_id AND e.operation='FINANCE_REVIEWED') AND NOT EXISTS(SELECT 1 FROM evidence_version x WHERE x.org_id=p.org_id AND x.project_id=p.project_id AND x.attachment_id=p.attachment_id)) OR (NOT EXISTS(SELECT 1 FROM receipt_disposition d JOIN receipt_arrival a ON a.org_id=d.org_id AND a.project_id=d.project_id AND a.id=d.receipt_id AND a.warehouse_id=d.warehouse_id
 JOIN receipt_arrival_revision_line l ON l.org_id=d.org_id AND l.project_id=d.project_id AND l.header_id=d.receipt_id AND l.content_version=d.receipt_content_version AND l.line_id=d.split_id AND l.sku_id=d.sku_id
 JOIN receipt_arrival_fact f ON f.org_id=l.org_id AND f.project_id=l.project_id AND f.header_id=l.header_id AND f.content_version=l.content_version AND f.line_id=l.line_id WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id AND EXISTS(SELECT 1 FROM compliance_rule h JOIN compliance_rule_revision v ON v.org_id=h.org_id AND v.project_id=h.project_id AND v.sku_id=h.sku_id AND v.version=h.version JOIN compliance_rule_request p ON p.org_id=v.org_id AND p.project_id=v.project_id AND p.sku_id=v.sku_id AND p.id=v.request_id JOIN compliance_rule_decision dc ON dc.org_id=v.org_id AND dc.project_id=v.project_id AND dc.sku_id=v.sku_id AND dc.request_id=v.request_id AND dc.id=v.decision_id AND dc.result_version=v.version AND dc.operation='APPROVED'
 WHERE h.org_id=d.org_id AND h.project_id=d.project_id AND h.sku_id=d.sku_id AND h.version=d.policy_version AND p.state='ACTIVE' AND p.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND dc.occurred_ms<=NEW.occurred_ms AND to_char(to_timestamp(dc.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND f.lot_identity_state='IDENTIFIED' AND f.lot_id IS NOT NULL AND l.actual_manufacturer_id IS NOT NULL AND l.expiry_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND EXISTS(
 SELECT 1 FROM project_profile pr JOIN project_sku ps ON ps.org_id=pr.org_id AND ps.project_id=pr.project_id AND ps.sku_id=l.sku_id
 JOIN sku sk ON sk.org_id=ps.org_id AND sk.id=ps.sku_id
 JOIN project_warehouse pw ON pw.org_id=pr.org_id AND pw.project_id=pr.project_id AND pw.warehouse_id=a.warehouse_id
 JOIN warehouse_profile w ON w.org_id=pw.org_id AND w.warehouse_id=pw.warehouse_id
 JOIN project_supplier sp ON sp.org_id=pr.org_id AND sp.project_id=pr.project_id AND sp.supplier_id=l.supplier_id
 JOIN supplier su ON su.org_id=sp.org_id AND su.id=sp.supplier_id
 JOIN supplier_manufacturer ch ON ch.org_id=sp.org_id AND ch.supplier_id=sp.supplier_id AND ch.manufacturer_id=l.actual_manufacturer_id
 JOIN manufacturer mf ON mf.org_id=ch.org_id AND mf.id=ch.manufacturer_id
 JOIN production_lot lt ON lt.org_id=l.org_id AND lt.id=f.lot_id AND lt.manufacturer_id=mf.id AND lt.sku_id=sk.id AND lt.batch_no=l.batch_no AND lt.production_date=l.production_date AND lt.expiry_exclusive=l.expiry_exclusive
 WHERE pr.org_id=d.org_id AND pr.project_id=d.project_id AND pr.kind IN ('BUSINESS','COMMON_POOL') AND pr.status='ACTIVE' AND pr.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (pr.valid_until_exclusive IS NULL OR pr.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND ps.status='ACTIVE' AND ps.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (ps.valid_until_exclusive IS NULL OR ps.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND sk.status='ACTIVE' AND pw.status='ACTIVE' AND pw.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (pw.valid_until_exclusive IS NULL OR pw.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND w.status='ACTIVE' AND w.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (w.valid_until_exclusive IS NULL OR w.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND sp.status='ACTIVE' AND sp.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (sp.valid_until_exclusive IS NULL OR sp.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND su.status='ACTIVE' AND ch.status='ACTIVE' AND ch.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND (ch.valid_until_exclusive IS NULL OR ch.valid_until_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')) AND mf.status='ACTIVE')) OR EXISTS(SELECT 1 FROM receipt_disposition_report_ref rf JOIN evidence_event lev ON lev.org_id=rf.org_id AND lev.project_id=rf.project_id AND lev.record_id=rf.record_id AND lev.version=rf.evidence_version
 JOIN evidence_version mver ON mver.org_id=rf.org_id AND mver.project_id=rf.project_id AND mver.record_id=rf.record_id AND mver.version=rf.evidence_version JOIN attachment mfile ON mfile.org_id=mver.org_id AND mfile.project_id=mver.project_id AND mfile.id=mver.attachment_id AND mfile.uploader_id=mver.maker_id
 WHERE rf.org_id=NEW.org_id AND rf.project_id=NEW.project_id AND rf.disposition_id=NEW.disposition_id AND lev.revision=(SELECT MAX(x.revision) FROM evidence_event x WHERE x.org_id=lev.org_id AND x.project_id=lev.project_id AND x.record_id=lev.record_id AND x.version=lev.version) AND (lev.occurred_ms>NEW.occurred_ms OR to_char(to_timestamp(lev.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') OR mfile.created_ms>NEW.occurred_ms OR to_char(to_timestamp(mfile.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD'))) OR (SELECT COUNT(*) FROM receipt_disposition_evidence_check c WHERE c.org_id=NEW.org_id AND c.project_id=NEW.project_id AND c.disposition_id=NEW.disposition_id AND c.event_version=NEW.event_version)<>(SELECT p.require_supplier_license+p.require_manufacturer_license+p.require_manufacturer_sc+p.require_batch_inspection+p.require_batch_conformity FROM receipt_disposition d JOIN receipt_arrival a ON a.org_id=d.org_id AND a.project_id=d.project_id AND a.id=d.receipt_id AND a.warehouse_id=d.warehouse_id
 JOIN receipt_arrival_revision_line l ON l.org_id=d.org_id AND l.project_id=d.project_id AND l.header_id=d.receipt_id AND l.content_version=d.receipt_content_version AND l.line_id=d.split_id AND l.sku_id=d.sku_id
 JOIN receipt_arrival_fact f ON f.org_id=l.org_id AND f.project_id=l.project_id AND f.header_id=l.header_id AND f.content_version=l.content_version AND f.line_id=l.line_id JOIN compliance_rule_revision v ON v.org_id=d.org_id AND v.project_id=d.project_id AND v.sku_id=d.sku_id AND v.version=d.policy_version JOIN compliance_rule_request p ON p.org_id=v.org_id AND p.project_id=v.project_id AND p.sku_id=v.sku_id AND p.id=v.request_id WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id) OR EXISTS(SELECT 1 FROM receipt_disposition_evidence_check c WHERE c.org_id=NEW.org_id AND c.project_id=NEW.project_id AND c.disposition_id=NEW.disposition_id AND c.event_version=NEW.event_version AND (c.actor_id<>NEW.actor_id OR c.operation<>NEW.operation OR c.checked_day<>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')
 OR (c.outcome='CURRENT_APPROVED_VERIFIED' AND NOT EXISTS(SELECT 1 FROM receipt_disposition_report_ref rf WHERE rf.org_id=c.org_id AND rf.project_id=c.project_id AND rf.disposition_id=c.disposition_id AND rf.slot=c.slot AND EXISTS(SELECT 1 FROM evidence_version v JOIN evidence_event e ON e.org_id=v.org_id AND e.project_id=v.project_id AND e.record_id=v.record_id AND e.version=v.version
 WHERE v.org_id=rf.org_id AND v.project_id=rf.project_id AND v.record_id=rf.record_id AND v.version=rf.evidence_version AND v.version=(SELECT MAX(x.version) FROM evidence_version x WHERE x.org_id=v.org_id AND x.project_id=v.project_id AND x.record_id=v.record_id)
 AND e.revision=(SELECT MAX(x.revision) FROM evidence_event x WHERE x.org_id=v.org_id AND x.project_id=v.project_id AND x.record_id=v.record_id AND x.version=v.version) AND e.after_state='APPROVED'
 AND v.issued_on IS NOT NULL AND v.issued_on<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND v.valid_from IS NOT NULL AND v.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND v.end_exclusive IS NOT NULL AND v.end_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND e.revision=c.evidence_revision AND v.attachment_id=c.attachment_id AND v.maker_id=c.uploader_id AND rf.record_id=c.record_id AND rf.evidence_version=c.evidence_version AND e.occurred_ms<=NEW.occurred_ms AND to_char(to_timestamp(e.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND EXISTS(SELECT 1 FROM attachment mdoc WHERE mdoc.org_id=v.org_id AND mdoc.project_id=v.project_id AND mdoc.id=v.attachment_id AND mdoc.uploader_id=v.maker_id AND mdoc.created_ms<=NEW.occurred_ms AND to_char(to_timestamp(mdoc.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')))))
 OR (c.outcome='BATCH_REPORT_MISSING_OR_NOT_CURRENT_APPROVED' AND EXISTS(SELECT 1 FROM receipt_disposition_report_ref rf WHERE rf.org_id=c.org_id AND rf.project_id=c.project_id AND rf.disposition_id=c.disposition_id AND rf.slot=c.slot AND EXISTS(SELECT 1 FROM evidence_version v JOIN evidence_event e ON e.org_id=v.org_id AND e.project_id=v.project_id AND e.record_id=v.record_id AND e.version=v.version
 WHERE v.org_id=rf.org_id AND v.project_id=rf.project_id AND v.record_id=rf.record_id AND v.version=rf.evidence_version AND v.version=(SELECT MAX(x.version) FROM evidence_version x WHERE x.org_id=v.org_id AND x.project_id=v.project_id AND x.record_id=v.record_id)
 AND e.revision=(SELECT MAX(x.revision) FROM evidence_event x WHERE x.org_id=v.org_id AND x.project_id=v.project_id AND x.record_id=v.record_id AND x.version=v.version) AND e.after_state='APPROVED'
 AND v.issued_on IS NOT NULL AND v.issued_on<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND v.valid_from IS NOT NULL AND v.valid_from<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND v.end_exclusive IS NOT NULL AND v.end_exclusive>to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND e.occurred_ms<=NEW.occurred_ms AND to_char(to_timestamp(e.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD') AND EXISTS(SELECT 1 FROM attachment mdoc WHERE mdoc.org_id=v.org_id AND mdoc.project_id=v.project_id AND mdoc.id=v.attachment_id AND mdoc.uploader_id=v.maker_id AND mdoc.created_ms<=NEW.occurred_ms AND to_char(to_timestamp(mdoc.created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')<=to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD'))))))) OR NEW.hold_batch IS NULL OR NEW.hold_days IS NULL OR NEW.hold_batch<>(CASE WHEN EXISTS(SELECT 1 FROM receipt_disposition_evidence_check c WHERE c.org_id=NEW.org_id AND c.project_id=NEW.project_id AND c.disposition_id=NEW.disposition_id AND c.event_version=NEW.event_version AND c.outcome='BATCH_REPORT_MISSING_OR_NOT_CURRENT_APPROVED') THEN 1 ELSE 0 END) OR NEW.hold_days<>((SELECT CASE WHEN (l.expiry_exclusive::date-(to_char(to_timestamp(NEW.occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD'))::date)<p.minimum_remaining_days THEN 1 ELSE 0 END FROM receipt_disposition d JOIN receipt_arrival a ON a.org_id=d.org_id AND a.project_id=d.project_id AND a.id=d.receipt_id AND a.warehouse_id=d.warehouse_id
 JOIN receipt_arrival_revision_line l ON l.org_id=d.org_id AND l.project_id=d.project_id AND l.header_id=d.receipt_id AND l.content_version=d.receipt_content_version AND l.line_id=d.split_id AND l.sku_id=d.sku_id
 JOIN receipt_arrival_fact f ON f.org_id=l.org_id AND f.project_id=l.project_id AND f.header_id=l.header_id AND f.content_version=l.content_version AND f.line_id=l.line_id JOIN compliance_rule_revision v ON v.org_id=d.org_id AND v.project_id=d.project_id AND v.sku_id=d.sku_id AND v.version=d.policy_version JOIN compliance_rule_request p ON p.org_id=v.org_id AND p.project_id=v.project_id AND p.sku_id=v.sku_id AND p.id=v.request_id WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id))
 OR ((SELECT d.target FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id)='READY_OWNED_QUALIFIED' AND (NEW.hold_batch<>0 OR NEW.hold_days<>0))
 OR ((SELECT d.target FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id)='READY_OWNED_QUARANTINE' AND ((SELECT p.allow_owned_quarantine FROM receipt_disposition d JOIN receipt_arrival a ON a.org_id=d.org_id AND a.project_id=d.project_id AND a.id=d.receipt_id AND a.warehouse_id=d.warehouse_id
 JOIN receipt_arrival_revision_line l ON l.org_id=d.org_id AND l.project_id=d.project_id AND l.header_id=d.receipt_id AND l.content_version=d.receipt_content_version AND l.line_id=d.split_id AND l.sku_id=d.sku_id
 JOIN receipt_arrival_fact f ON f.org_id=l.org_id AND f.project_id=l.project_id AND f.header_id=l.header_id AND f.content_version=l.content_version AND f.line_id=l.line_id JOIN compliance_rule_revision v ON v.org_id=d.org_id AND v.project_id=d.project_id AND v.sku_id=d.sku_id AND v.version=d.policy_version JOIN compliance_rule_request p ON p.org_id=v.org_id AND p.project_id=v.project_id AND p.sku_id=v.sku_id AND p.id=v.request_id WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id)<>1 OR NEW.hold_batch+NEW.hold_days<1))) OR NEW.hold_batch<>(SELECT e.hold_batch FROM receipt_disposition_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.disposition_id=NEW.disposition_id AND e.operation='QUALITY_REVIEWED') OR NEW.hold_days<>(SELECT e.hold_days FROM receipt_disposition_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.disposition_id=NEW.disposition_id AND e.operation='QUALITY_REVIEWED') OR EXISTS(SELECT 1 FROM receipt_disposition_evidence_check a WHERE a.org_id=NEW.org_id AND a.project_id=NEW.project_id AND a.disposition_id=NEW.disposition_id AND a.event_version=NEW.event_version AND NOT EXISTS(SELECT 1 FROM receipt_disposition_evidence_check b WHERE b.org_id=a.org_id AND b.project_id=a.project_id AND b.disposition_id=a.disposition_id AND b.slot=a.slot AND b.event_version=(SELECT e.event_version FROM receipt_disposition_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.disposition_id=NEW.disposition_id AND e.operation='QUALITY_REVIEWED') AND b.outcome=a.outcome AND (a.record_id=b.record_id OR (a.record_id IS NULL AND b.record_id IS NULL)) AND (a.evidence_version=b.evidence_version OR (a.evidence_version IS NULL AND b.evidence_version IS NULL)) AND (a.evidence_revision=b.evidence_revision OR (a.evidence_revision IS NULL AND b.evidence_revision IS NULL)) AND (a.attachment_id=b.attachment_id OR (a.attachment_id IS NULL AND b.attachment_id IS NULL)) AND (a.uploader_id=b.uploader_id OR (a.uploader_id IS NULL AND b.uploader_id IS NULL)))))))) THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 IF NEW.operation='APPROVED' THEN INSERT INTO receipt_disposition_source_guard(org_id,project_id,receipt_id,receipt_content_version,split_id,generation) SELECT NEW.org_id,NEW.project_id,(SELECT d.receipt_id FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id),(SELECT d.receipt_content_version FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id),(SELECT d.split_id FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id),1 ON CONFLICT(org_id,project_id,receipt_id,receipt_content_version,split_id) DO UPDATE SET generation=receipt_disposition_source_guard.generation+1; IF (SELECT COALESCE(SUM(d.qty_e3),0) FROM receipt_disposition d JOIN receipt_disposition_event e ON e.org_id=d.org_id AND e.project_id=d.project_id AND e.disposition_id=d.id AND e.operation='APPROVED' WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.receipt_id=(SELECT d.receipt_id FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id) AND d.receipt_content_version=(SELECT d.receipt_content_version FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id) AND d.split_id=(SELECT d.split_id FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id))>(SELECT l.custody_base_qty_e3 FROM receipt_arrival_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=(SELECT d.receipt_id FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id) AND l.content_version=(SELECT d.receipt_content_version FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id) AND l.line_id=(SELECT d.split_id FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id)) OR (SELECT d.qty_e3 FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id)>(SELECT l.custody_base_qty_e3 FROM receipt_arrival_revision_line l WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.header_id=(SELECT d.receipt_id FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id) AND l.content_version=(SELECT d.receipt_content_version FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id) AND l.line_id=(SELECT d.split_id FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id))-(SELECT COALESCE(SUM(d.qty_e3),0) FROM receipt_disposition d JOIN receipt_disposition_event e ON e.org_id=d.org_id AND e.project_id=d.project_id AND e.disposition_id=d.id AND e.operation='APPROVED' WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.receipt_id=(SELECT d.receipt_id FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id) AND d.receipt_content_version=(SELECT d.receipt_content_version FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id) AND d.split_id=(SELECT d.split_id FROM receipt_disposition d WHERE d.org_id=NEW.org_id AND d.project_id=NEW.project_id AND d.id=NEW.disposition_id)) THEN RAISE EXCEPTION 'Receipt disposition allowance exceeded'; END IF; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER rdp_event_insert BEFORE INSERT ON receipt_disposition_event FOR EACH ROW EXECUTE FUNCTION rdp_event_insert_fn();

CREATE FUNCTION rdp_guard_insert_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW.generation<>1 THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rdp_guard_insert BEFORE INSERT ON receipt_disposition_source_guard FOR EACH ROW EXECUTE FUNCTION rdp_guard_insert_fn();

CREATE FUNCTION rdp_guard_update_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NOT (OLD.org_id=NEW.org_id AND OLD.project_id=NEW.project_id AND OLD.receipt_id=NEW.receipt_id AND OLD.receipt_content_version=NEW.receipt_content_version AND OLD.split_id=NEW.split_id AND NEW.generation=OLD.generation+1) THEN RAISE EXCEPTION 'Invalid receipt disposition invariant'; END IF;
 
 RETURN NEW;
END; $$;
CREATE TRIGGER rdp_guard_update BEFORE UPDATE ON receipt_disposition_source_guard FOR EACH ROW EXECUTE FUNCTION rdp_guard_update_fn();

CREATE FUNCTION d2_no_truncate_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Immutable receipt disposition history'; END; $$;

CREATE TRIGGER d2_1_no_truncate BEFORE TRUNCATE ON compliance_rule_request FOR EACH STATEMENT EXECUTE FUNCTION d2_no_truncate_fn();

CREATE TRIGGER d2_2_no_truncate BEFORE TRUNCATE ON compliance_rule_decision FOR EACH STATEMENT EXECUTE FUNCTION d2_no_truncate_fn();

CREATE TRIGGER d2_3_no_truncate BEFORE TRUNCATE ON compliance_rule_revision FOR EACH STATEMENT EXECUTE FUNCTION d2_no_truncate_fn();

CREATE TRIGGER d2_4_no_truncate BEFORE TRUNCATE ON compliance_rule FOR EACH STATEMENT EXECUTE FUNCTION d2_no_truncate_fn();

CREATE TRIGGER d2_5_no_truncate BEFORE TRUNCATE ON compliance_rule_event FOR EACH STATEMENT EXECUTE FUNCTION d2_no_truncate_fn();

CREATE TRIGGER d2_6_no_truncate BEFORE TRUNCATE ON compliance_rule_command FOR EACH STATEMENT EXECUTE FUNCTION d2_no_truncate_fn();

CREATE TRIGGER d2_7_no_truncate BEFORE TRUNCATE ON receipt_disposition FOR EACH STATEMENT EXECUTE FUNCTION d2_no_truncate_fn();

CREATE TRIGGER d2_8_no_truncate BEFORE TRUNCATE ON receipt_disposition_event FOR EACH STATEMENT EXECUTE FUNCTION d2_no_truncate_fn();

CREATE TRIGGER d2_9_no_truncate BEFORE TRUNCATE ON receipt_disposition_command FOR EACH STATEMENT EXECUTE FUNCTION d2_no_truncate_fn();

CREATE TRIGGER d2_10_no_truncate BEFORE TRUNCATE ON receipt_disposition_report_ref FOR EACH STATEMENT EXECUTE FUNCTION d2_no_truncate_fn();

CREATE TRIGGER d2_11_no_truncate BEFORE TRUNCATE ON receipt_disposition_evidence_check FOR EACH STATEMENT EXECUTE FUNCTION d2_no_truncate_fn();

CREATE TRIGGER d2_12_no_truncate BEFORE TRUNCATE ON receipt_disposition_title_proof FOR EACH STATEMENT EXECUTE FUNCTION d2_no_truncate_fn();

CREATE TRIGGER d2_13_no_truncate BEFORE TRUNCATE ON receipt_disposition_source_guard FOR EACH STATEMENT EXECUTE FUNCTION d2_no_truncate_fn();
COMMIT;
