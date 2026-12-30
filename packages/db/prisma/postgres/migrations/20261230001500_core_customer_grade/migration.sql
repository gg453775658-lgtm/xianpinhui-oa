-- OA-012-G1: company-grade and exact project/customer approved versions, no pricing or activation.
BEGIN;
CREATE TABLE customer_grade_request (
 id TEXT NOT NULL CHECK((id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 org_id TEXT NOT NULL CHECK((org_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 kind TEXT NOT NULL,
 code TEXT CHECK(code IS NULL OR (code ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$')),
 label TEXT CHECK(label IS NULL OR (length(label) BETWEEN 1 AND 120 AND trim(label)=label AND label=normalize(label,NFC) AND label !~ '[[:cntrl:]]' AND label !~ '[-]')),
 state TEXT NOT NULL,
 grade_id TEXT CHECK(grade_id IS NULL OR (grade_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 project_id TEXT CHECK(project_id IS NULL OR (project_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 customer_id TEXT CHECK(customer_id IS NULL OR (customer_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 expected_version BIGINT NOT NULL CHECK((expected_version>=0)),
 expected_project_version BIGINT CHECK(expected_project_version IS NULL OR (expected_project_version>=0)),
 expected_customer_version BIGINT CHECK(expected_customer_version IS NULL OR (expected_customer_version>=0)),
 expected_link_version BIGINT CHECK(expected_link_version IS NULL OR (expected_link_version>=0)),
 expected_grade_version BIGINT CHECK(expected_grade_version IS NULL OR (expected_grade_version>=0)),
 valid_until_exclusive TEXT CHECK(valid_until_exclusive IS NULL OR (valid_until_exclusive ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND substr(valid_until_exclusive,1,4)<>'0000' AND to_char(valid_until_exclusive::date,'YYYY-MM-DD')=valid_until_exclusive)),
 maker_id TEXT NOT NULL CHECK((maker_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 created_ms BIGINT NOT NULL CHECK((created_ms BETWEEN 0 AND 253402214399999)),
 created_day TEXT NOT NULL CHECK((created_day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND substr(created_day,1,4)<>'0000' AND to_char(created_day::date,'YYYY-MM-DD')=created_day)),
 event_id TEXT NOT NULL CHECK((event_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 event_operation TEXT NOT NULL,
 CONSTRAINT cg_0_pk PRIMARY KEY(id),
 CONSTRAINT cg_req_org_uk UNIQUE(org_id,id),
 CONSTRAINT cg_req_maker_uk UNIQUE(org_id,id,kind,expected_version,maker_id),
 CHECK(expected_version BETWEEN 0 AND 9223372036854775806),
 CHECK(event_operation='REQUESTED'),
 CHECK(((kind='CATALOG' AND grade_id IS NOT NULL AND code IS NOT NULL AND label IS NOT NULL AND state IN ('ACTIVE','INACTIVE') AND (expected_version>0 OR state='ACTIVE') AND project_id IS NULL AND customer_id IS NULL AND expected_project_version IS NULL AND expected_customer_version IS NULL AND expected_link_version IS NULL AND expected_grade_version IS NULL AND valid_until_exclusive IS NULL)
 OR (kind='ASSIGNMENT' AND code IS NULL AND label IS NULL AND project_id IS NOT NULL AND customer_id IS NOT NULL AND expected_project_version IS NOT NULL AND expected_customer_version IS NOT NULL AND expected_link_version IS NOT NULL AND expected_project_version>0 AND expected_customer_version>0 AND expected_link_version>0 AND ((state='ASSIGNED' AND grade_id IS NOT NULL AND expected_grade_version IS NOT NULL AND expected_grade_version>0) OR (state='UNASSIGNED' AND grade_id IS NULL AND expected_grade_version IS NULL AND valid_until_exclusive IS NULL))))),
 CHECK(COALESCE(to_char(to_timestamp(created_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')=created_day,FALSE))
);
CREATE INDEX cg_req_scope_idx ON customer_grade_request(org_id,kind,project_id,customer_id,id);
CREATE TABLE customer_grade_decision (
 id TEXT NOT NULL CHECK((id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 org_id TEXT NOT NULL CHECK((org_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 request_id TEXT NOT NULL CHECK((request_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 kind TEXT NOT NULL,
 expected_version BIGINT NOT NULL CHECK((expected_version>=0)),
 maker_id TEXT NOT NULL CHECK((maker_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 reviewer_id TEXT NOT NULL CHECK((reviewer_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 operation TEXT NOT NULL,
 result_version BIGINT CHECK(result_version IS NULL OR (result_version>=0)),
 reason TEXT,
 decided_ms BIGINT NOT NULL CHECK((decided_ms BETWEEN 0 AND 253402214399999)),
 decided_day TEXT NOT NULL CHECK((decided_day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND substr(decided_day,1,4)<>'0000' AND to_char(decided_day::date,'YYYY-MM-DD')=decided_day)),
 event_id TEXT NOT NULL CHECK((event_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 approved_grade_id TEXT CHECK(approved_grade_id IS NULL OR (approved_grade_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 approved_project_id TEXT CHECK(approved_project_id IS NULL OR (approved_project_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 approved_customer_id TEXT CHECK(approved_customer_id IS NULL OR (approved_customer_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 CONSTRAINT cg_1_pk PRIMARY KEY(id),
 CONSTRAINT cg_dec_req_uk UNIQUE(org_id,request_id),
 CONSTRAINT cg_dec_ref_uk UNIQUE(org_id,request_id,id),
 CONSTRAINT cg_dec_ver_uk UNIQUE(org_id,request_id,id,result_version),
 CHECK((operation='REJECTED' AND approved_grade_id IS NULL AND approved_project_id IS NULL AND approved_customer_id IS NULL) OR (operation='APPROVED' AND ((kind='CATALOG' AND approved_grade_id IS NOT NULL AND approved_project_id IS NULL AND approved_customer_id IS NULL) OR (kind='ASSIGNMENT' AND approved_grade_id IS NULL AND approved_project_id IS NOT NULL AND approved_customer_id IS NOT NULL)))),
 CHECK(maker_id<>reviewer_id),
 CHECK(expected_version BETWEEN 0 AND 9223372036854775806),
 CHECK(((operation='APPROVED' AND result_version IS NOT NULL AND result_version=expected_version+1 AND reason IS NULL) OR (operation='REJECTED' AND result_version IS NULL AND reason IS NOT NULL AND reason IN ('STALE_VERSION','DEFINITION_OR_ASSIGNMENT_NOT_ACCEPTABLE','REQUEST_NOT_NEEDED')))),
 CHECK(COALESCE(to_char(to_timestamp(decided_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')=decided_day,FALSE))
);
CREATE TABLE customer_grade (
 org_id TEXT NOT NULL CHECK((org_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 id TEXT NOT NULL CHECK((id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 code TEXT NOT NULL CHECK((code ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$')),
 current_version BIGINT NOT NULL CHECK((current_version>=0)),
 CONSTRAINT cg_2_pk PRIMARY KEY(org_id,id),
 CONSTRAINT cg_identity_id_uk UNIQUE(id),
 CONSTRAINT cg_identity_code_uk UNIQUE(org_id,code),
 CHECK(current_version>0)
);
CREATE TABLE customer_grade_version (
 org_id TEXT NOT NULL CHECK((org_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 grade_id TEXT NOT NULL CHECK((grade_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 version BIGINT NOT NULL CHECK((version>=0)),
 label TEXT NOT NULL CHECK((length(label) BETWEEN 1 AND 120 AND trim(label)=label AND label=normalize(label,NFC) AND label !~ '[[:cntrl:]]' AND label !~ '[-]')),
 status TEXT NOT NULL,
 approved_ms BIGINT NOT NULL CHECK((approved_ms BETWEEN 0 AND 253402214399999)),
 approved_day TEXT NOT NULL CHECK((approved_day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND substr(approved_day,1,4)<>'0000' AND to_char(approved_day::date,'YYYY-MM-DD')=approved_day)),
 maker_id TEXT NOT NULL CHECK((maker_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 reviewer_id TEXT NOT NULL CHECK((reviewer_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 request_id TEXT NOT NULL CHECK((request_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 decision_id TEXT NOT NULL CHECK((decision_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 CONSTRAINT cg_3_pk PRIMARY KEY(org_id,grade_id,version),
 CONSTRAINT cg_ver_scope_uk UNIQUE(org_id,grade_id,version,request_id,decision_id),
 CONSTRAINT cg_ver_req_uk UNIQUE(request_id),
 CONSTRAINT cg_ver_dec_uk UNIQUE(decision_id),
 CHECK(version>0),
 CHECK(status IN ('ACTIVE','INACTIVE')),
 CHECK(maker_id<>reviewer_id),
 CHECK(COALESCE(to_char(to_timestamp(approved_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')=approved_day,FALSE))
);
CREATE TABLE project_customer_grade (
 org_id TEXT NOT NULL CHECK((org_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 project_id TEXT NOT NULL CHECK((project_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 customer_id TEXT NOT NULL CHECK((customer_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 current_version BIGINT NOT NULL CHECK((current_version>=0)),
 CONSTRAINT cg_4_pk PRIMARY KEY(org_id,project_id,customer_id),
 CHECK(current_version>0)
);
CREATE TABLE project_customer_grade_version (
 org_id TEXT NOT NULL CHECK((org_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 project_id TEXT NOT NULL CHECK((project_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 customer_id TEXT NOT NULL CHECK((customer_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 version BIGINT NOT NULL CHECK((version>=0)),
 state TEXT NOT NULL,
 project_version BIGINT NOT NULL CHECK((project_version>=0)),
 customer_version BIGINT NOT NULL CHECK((customer_version>=0)),
 link_version BIGINT NOT NULL CHECK((link_version>=0)),
 grade_id TEXT CHECK(grade_id IS NULL OR (grade_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 grade_version BIGINT CHECK(grade_version IS NULL OR (grade_version>=0)),
 valid_until_exclusive TEXT CHECK(valid_until_exclusive IS NULL OR (valid_until_exclusive ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND substr(valid_until_exclusive,1,4)<>'0000' AND to_char(valid_until_exclusive::date,'YYYY-MM-DD')=valid_until_exclusive)),
 approved_ms BIGINT NOT NULL CHECK((approved_ms BETWEEN 0 AND 253402214399999)),
 approved_day TEXT NOT NULL CHECK((approved_day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND substr(approved_day,1,4)<>'0000' AND to_char(approved_day::date,'YYYY-MM-DD')=approved_day)),
 maker_id TEXT NOT NULL CHECK((maker_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 reviewer_id TEXT NOT NULL CHECK((reviewer_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 request_id TEXT NOT NULL CHECK((request_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 decision_id TEXT NOT NULL CHECK((decision_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 CONSTRAINT cg_5_pk PRIMARY KEY(org_id,project_id,customer_id,version),
 CONSTRAINT cg_asg_scope_uk UNIQUE(org_id,project_id,customer_id,version,request_id,decision_id),
 CONSTRAINT cg_assign_req_uk UNIQUE(request_id),
 CONSTRAINT cg_assign_dec_uk UNIQUE(decision_id),
 CHECK(version>0 AND project_version>0 AND customer_version>0 AND link_version>0),
 CHECK(maker_id<>reviewer_id),
 CHECK(((state='ASSIGNED' AND grade_id IS NOT NULL AND grade_version IS NOT NULL AND grade_version>0 AND (valid_until_exclusive IS NULL OR valid_until_exclusive>approved_day)) OR (state='UNASSIGNED' AND grade_id IS NULL AND grade_version IS NULL AND valid_until_exclusive IS NULL))),
 CHECK(COALESCE(to_char(to_timestamp(approved_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')=approved_day,FALSE))
);
CREATE TABLE customer_grade_event (
 id TEXT NOT NULL CHECK((id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 org_id TEXT NOT NULL CHECK((org_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 request_id TEXT NOT NULL CHECK((request_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 kind TEXT NOT NULL,
 actor_id TEXT NOT NULL CHECK((actor_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 operation TEXT NOT NULL,
 expected_version BIGINT NOT NULL CHECK((expected_version>=0)),
 result_version BIGINT CHECK(result_version IS NULL OR (result_version>=0)),
 decision_id TEXT CHECK(decision_id IS NULL OR (decision_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 grade_id TEXT CHECK(grade_id IS NULL OR (grade_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 project_id TEXT CHECK(project_id IS NULL OR (project_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 customer_id TEXT CHECK(customer_id IS NULL OR (customer_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 state TEXT NOT NULL,
 expected_project_version BIGINT CHECK(expected_project_version IS NULL OR (expected_project_version>=0)),
 expected_customer_version BIGINT CHECK(expected_customer_version IS NULL OR (expected_customer_version>=0)),
 expected_link_version BIGINT CHECK(expected_link_version IS NULL OR (expected_link_version>=0)),
 expected_grade_version BIGINT CHECK(expected_grade_version IS NULL OR (expected_grade_version>=0)),
 occurred_ms BIGINT NOT NULL CHECK((occurred_ms BETWEEN 0 AND 253402214399999)),
 occurred_day TEXT NOT NULL CHECK((occurred_day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND substr(occurred_day,1,4)<>'0000' AND to_char(occurred_day::date,'YYYY-MM-DD')=occurred_day)),
 reason TEXT,
 CONSTRAINT cg_6_pk PRIMARY KEY(id),
 CONSTRAINT cg_ev_scope_uk UNIQUE(org_id,request_id,actor_id,operation,id),
 CONSTRAINT cg_ev_op_uk UNIQUE(org_id,request_id,operation),
 CHECK(expected_version BETWEEN 0 AND 9223372036854775806),
 CHECK(((operation='REQUESTED' AND result_version IS NULL AND decision_id IS NULL AND reason IS NULL) OR (operation='APPROVED' AND result_version IS NOT NULL AND result_version=expected_version+1 AND decision_id IS NOT NULL AND reason IS NULL) OR (operation='REJECTED' AND result_version IS NULL AND decision_id IS NOT NULL AND reason IS NOT NULL AND reason IN ('STALE_VERSION','DEFINITION_OR_ASSIGNMENT_NOT_ACCEPTABLE','REQUEST_NOT_NEEDED')))),
 CHECK(COALESCE(to_char(to_timestamp(occurred_ms/1000.0) AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD')=occurred_day,FALSE))
);
CREATE TABLE customer_grade_command (
 org_id TEXT NOT NULL CHECK((org_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 actor_id TEXT NOT NULL CHECK((actor_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 request_id TEXT NOT NULL CHECK((request_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 operation TEXT NOT NULL,
 idem_key TEXT NOT NULL CHECK((idem_key ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$')),
 request_hash TEXT NOT NULL CHECK((request_hash ~ '^[0-9a-f]{64}$')),
 event_id TEXT NOT NULL CHECK((event_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 CONSTRAINT cg_7_pk PRIMARY KEY(org_id,actor_id,operation,idem_key),
 CONSTRAINT cg_cmd_event_uk UNIQUE(event_id)
);
ALTER TABLE customer_grade_request ADD CONSTRAINT cg_req_org_fk FOREIGN KEY(org_id) REFERENCES organization(id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE customer_grade_request ADD CONSTRAINT cg_req_maker_fk FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE customer_grade_request ADD CONSTRAINT cg_req_link_fk FOREIGN KEY(org_id,project_id,customer_id) REFERENCES project_customer(org_id,project_id,customer_id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE customer_grade_request ADD CONSTRAINT cg_req_grade_fk FOREIGN KEY(org_id,grade_id,expected_grade_version) REFERENCES customer_grade_version(org_id,grade_id,version) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE customer_grade_request ADD CONSTRAINT cg_req_event_fk FOREIGN KEY(org_id,id,maker_id,event_operation,event_id) REFERENCES customer_grade_event(org_id,request_id,actor_id,operation,id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE customer_grade_decision ADD CONSTRAINT cg_dec_req_fk FOREIGN KEY(org_id,request_id,kind,expected_version,maker_id) REFERENCES customer_grade_request(org_id,id,kind,expected_version,maker_id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE customer_grade_decision ADD CONSTRAINT cg_dec_actor_fk FOREIGN KEY(org_id,reviewer_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE customer_grade_decision ADD CONSTRAINT cg_dec_ev_fk FOREIGN KEY(org_id,request_id,reviewer_id,operation,event_id) REFERENCES customer_grade_event(org_id,request_id,actor_id,operation,id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE customer_grade_decision ADD CONSTRAINT cg_dec_def_back_fk FOREIGN KEY(org_id,approved_grade_id,result_version,request_id,id) REFERENCES customer_grade_version(org_id,grade_id,version,request_id,decision_id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE customer_grade_decision ADD CONSTRAINT cg_dec_asg_back_fk FOREIGN KEY(org_id,approved_project_id,approved_customer_id,result_version,request_id,id) REFERENCES project_customer_grade_version(org_id,project_id,customer_id,version,request_id,decision_id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE customer_grade ADD CONSTRAINT cg_ident_org_fk FOREIGN KEY(org_id) REFERENCES organization(id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE customer_grade ADD CONSTRAINT cg_ident_head_fk FOREIGN KEY(org_id,id,current_version) REFERENCES customer_grade_version(org_id,grade_id,version) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE customer_grade_version ADD CONSTRAINT cg_ver_ident_fk FOREIGN KEY(org_id,grade_id) REFERENCES customer_grade(org_id,id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE customer_grade_version ADD CONSTRAINT cg_ver_dec_fk FOREIGN KEY(org_id,request_id,decision_id,version) REFERENCES customer_grade_decision(org_id,request_id,id,result_version) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE customer_grade_version ADD CONSTRAINT cg_ver_maker_fk FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE customer_grade_version ADD CONSTRAINT cg_ver_review_fk FOREIGN KEY(org_id,reviewer_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE project_customer_grade ADD CONSTRAINT cg_link_base_fk FOREIGN KEY(org_id,project_id,customer_id) REFERENCES project_customer(org_id,project_id,customer_id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE project_customer_grade ADD CONSTRAINT cg_link_head_fk FOREIGN KEY(org_id,project_id,customer_id,current_version) REFERENCES project_customer_grade_version(org_id,project_id,customer_id,version) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE project_customer_grade_version ADD CONSTRAINT cg_assign_link_fk FOREIGN KEY(org_id,project_id,customer_id) REFERENCES project_customer_grade(org_id,project_id,customer_id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE project_customer_grade_version ADD CONSTRAINT cg_assign_def_fk FOREIGN KEY(org_id,grade_id,grade_version) REFERENCES customer_grade_version(org_id,grade_id,version) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE project_customer_grade_version ADD CONSTRAINT cg_assign_dec_fk FOREIGN KEY(org_id,request_id,decision_id,version) REFERENCES customer_grade_decision(org_id,request_id,id,result_version) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE project_customer_grade_version ADD CONSTRAINT cg_assign_maker_fk FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE project_customer_grade_version ADD CONSTRAINT cg_assign_review_fk FOREIGN KEY(org_id,reviewer_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE customer_grade_event ADD CONSTRAINT cg_ev_req_fk FOREIGN KEY(org_id,request_id) REFERENCES customer_grade_request(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE customer_grade_event ADD CONSTRAINT cg_ev_actor_fk FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE customer_grade_event ADD CONSTRAINT cg_ev_dec_fk FOREIGN KEY(org_id,request_id,decision_id) REFERENCES customer_grade_decision(org_id,request_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE customer_grade_event ADD CONSTRAINT cg_ev_cmd_fk FOREIGN KEY(id) REFERENCES customer_grade_command(event_id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE customer_grade_command ADD CONSTRAINT cg_cmd_ev_fk FOREIGN KEY(org_id,request_id,actor_id,operation,event_id) REFERENCES customer_grade_event(org_id,request_id,actor_id,operation,id) ON DELETE RESTRICT ON UPDATE RESTRICT;
DROP TRIGGER guard_permission_catalog ON permission;
DROP TRIGGER guard_role_permission_catalog ON role_permission;
INSERT INTO permission(code) VALUES ('customer.grade.catalog.read'),('customer.grade.catalog.request'),('customer.grade.catalog.review'),('customer.grade.assignment.read'),('customer.grade.assignment.request'),('customer.grade.assignment.review');
INSERT INTO role_permission(role_code,permission_code) VALUES ('OWNER','customer.grade.catalog.read'),('OWNER','customer.grade.catalog.request'),('OWNER','customer.grade.catalog.review'),('OWNER','customer.grade.assignment.read'),('OWNER','customer.grade.assignment.request'),('OWNER','customer.grade.assignment.review'),('FINANCE','customer.grade.assignment.read'),('SALESPERSON','customer.grade.assignment.read');
CREATE TRIGGER guard_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();
CREATE TRIGGER guard_role_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON role_permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();
UPDATE app_user SET auth_version=auth_version+1 WHERE EXISTS(SELECT 1 FROM user_role ur WHERE ur.org_id=app_user.org_id AND ur.user_id=app_user.id AND ur.role_code IN ('OWNER','FINANCE','SALESPERSON'));
CREATE FUNCTION cg_request_insert_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF EXISTS(SELECT 1 FROM customer_grade_request z WHERE z.id=NEW.id) OR NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='OWNER'
 JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code=('customer.grade.' || CASE WHEN NEW.kind='CATALOG' THEN 'catalog' ELSE 'assignment' END || '.request')
 WHERE u.org_id=NEW.org_id AND u.id=NEW.maker_id AND u.enabled=1 AND (NEW.kind='CATALOG' OR ((SELECT COUNT(*) FROM role_permission rp2 WHERE rp2.role_code='OWNER' AND rp2.permission_code IN ('master.project.maintain','master.customer.maintain'))=2))) OR NOT ((NEW.kind='CATALOG' AND ((NEW.expected_version=0 AND NEW.state='ACTIVE' AND NOT EXISTS(SELECT 1 FROM customer_grade h WHERE h.id=NEW.grade_id OR (h.org_id=NEW.org_id AND h.code=NEW.code)))
 OR (NEW.expected_version>0 AND EXISTS(SELECT 1 FROM customer_grade h JOIN customer_grade_version v ON v.org_id=h.org_id AND v.grade_id=h.id AND v.version=h.current_version
 WHERE h.org_id=NEW.org_id AND h.id=NEW.grade_id AND h.code=NEW.code AND h.current_version=NEW.expected_version AND v.approved_ms<=NEW.created_ms AND v.approved_day<=NEW.created_day AND (v.label<>NEW.label OR v.status<>NEW.state))))) OR (NEW.kind='ASSIGNMENT' AND (EXISTS(SELECT 1 FROM project_customer l JOIN project_profile p ON p.org_id=l.org_id AND p.project_id=l.project_id
 JOIN customer c ON c.org_id=l.org_id AND c.id=l.customer_id
 WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.customer_id=NEW.customer_id
 AND p.kind='BUSINESS' AND p.status='ACTIVE' AND c.status='ACTIVE' AND l.status='ACTIVE'
 AND p.version=NEW.expected_project_version AND c.version=NEW.expected_customer_version AND l.version=NEW.expected_link_version
 AND p.valid_from<=NEW.created_day AND (p.valid_until_exclusive IS NULL OR p.valid_until_exclusive>NEW.created_day)
 AND l.valid_from<=NEW.created_day AND (l.valid_until_exclusive IS NULL OR l.valid_until_exclusive>NEW.created_day)
 AND (NEW.state='UNASSIGNED' OR ((NEW.valid_until_exclusive IS NULL OR NEW.valid_until_exclusive>NEW.created_day)
 AND (p.valid_until_exclusive IS NULL OR (NEW.valid_until_exclusive IS NOT NULL AND NEW.valid_until_exclusive<=p.valid_until_exclusive))
 AND (l.valid_until_exclusive IS NULL OR (NEW.valid_until_exclusive IS NOT NULL AND NEW.valid_until_exclusive<=l.valid_until_exclusive))))
 AND NOT EXISTS(SELECT 1 FROM master_audit_event a WHERE a.org_id=NEW.org_id AND a.occurred_ms>NEW.created_ms
 AND ((a.project_id=NEW.project_id AND a.customer_id IS NULL AND a.after_version=p.version)
 OR (a.customer_id=NEW.customer_id AND a.project_id IS NULL AND a.after_version=c.version)
 OR (a.project_id=NEW.project_id AND a.customer_id=NEW.customer_id AND a.after_version=l.version)))) AND (NEW.state='UNASSIGNED' OR EXISTS(SELECT 1 FROM customer_grade h JOIN customer_grade_version v ON v.org_id=h.org_id AND v.grade_id=h.id AND v.version=h.current_version
 WHERE h.org_id=NEW.org_id AND h.id=NEW.grade_id AND h.current_version=NEW.expected_grade_version AND v.status='ACTIVE' AND v.approved_ms<=NEW.created_ms AND v.approved_day<=NEW.created_day))
 AND ((NEW.expected_version=0 AND NOT EXISTS(SELECT 1 FROM project_customer_grade h WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.customer_id=NEW.customer_id))
 OR (NEW.expected_version>0 AND EXISTS(SELECT 1 FROM project_customer_grade h JOIN project_customer_grade_version v ON v.org_id=h.org_id AND v.project_id=h.project_id AND v.customer_id=h.customer_id AND v.version=h.current_version
 WHERE h.org_id=NEW.org_id AND h.project_id=NEW.project_id AND h.customer_id=NEW.customer_id AND h.current_version=NEW.expected_version
 AND v.approved_ms<=NEW.created_ms AND v.approved_day<=NEW.created_day
 AND NOT(v.state=NEW.state AND v.project_version=NEW.expected_project_version AND v.customer_version=NEW.expected_customer_version AND v.link_version=NEW.expected_link_version AND v.grade_id IS NOT DISTINCT FROM NEW.grade_id AND v.grade_version IS NOT DISTINCT FROM NEW.expected_grade_version AND v.valid_until_exclusive IS NOT DISTINCT FROM NEW.valid_until_exclusive))))))) THEN RAISE EXCEPTION 'Invalid customer grade invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER cg_request_insert BEFORE INSERT ON customer_grade_request FOR EACH ROW EXECUTE FUNCTION cg_request_insert_fn();
CREATE FUNCTION cg_decision_insert_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF EXISTS(SELECT 1 FROM customer_grade_decision z WHERE z.id=NEW.id) OR EXISTS(SELECT 1 FROM customer_grade_decision z WHERE z.org_id=NEW.org_id AND z.request_id=NEW.request_id) OR NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='OWNER'
 JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code=('customer.grade.' || CASE WHEN NEW.kind='CATALOG' THEN 'catalog' ELSE 'assignment' END || '.review')
 WHERE u.org_id=NEW.org_id AND u.id=NEW.reviewer_id AND u.enabled=1 AND (NEW.kind='CATALOG' OR ((SELECT COUNT(*) FROM role_permission rp2 WHERE rp2.role_code='OWNER' AND rp2.permission_code IN ('master.project.maintain','master.customer.maintain'))=2))) OR NOT EXISTS(SELECT 1 FROM customer_grade_request r WHERE r.org_id=NEW.org_id AND r.id=NEW.request_id AND r.kind=NEW.kind AND r.expected_version=NEW.expected_version AND r.maker_id=NEW.maker_id AND r.created_ms<=NEW.decided_ms AND r.created_day<=NEW.decided_day
 AND (NEW.operation='REJECTED' OR (((r.kind='CATALOG' AND NEW.approved_grade_id=r.grade_id) OR (r.kind='ASSIGNMENT' AND NEW.approved_project_id=r.project_id AND NEW.approved_customer_id=r.customer_id)) AND EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='OWNER'
 JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code=('customer.grade.' || CASE WHEN r.kind='CATALOG' THEN 'catalog' ELSE 'assignment' END || '.request')
 WHERE u.org_id=r.org_id AND u.id=r.maker_id AND u.enabled=1 AND (r.kind='CATALOG' OR ((SELECT COUNT(*) FROM role_permission rp2 WHERE rp2.role_code='OWNER' AND rp2.permission_code IN ('master.project.maintain','master.customer.maintain'))=2))) AND ((r.kind='CATALOG' AND ((r.expected_version=0 AND r.state='ACTIVE' AND NOT EXISTS(SELECT 1 FROM customer_grade h WHERE h.id=r.grade_id OR (h.org_id=r.org_id AND h.code=r.code)))
 OR (r.expected_version>0 AND EXISTS(SELECT 1 FROM customer_grade h JOIN customer_grade_version v ON v.org_id=h.org_id AND v.grade_id=h.id AND v.version=h.current_version
 WHERE h.org_id=r.org_id AND h.id=r.grade_id AND h.code=r.code AND h.current_version=r.expected_version AND v.approved_ms<=NEW.decided_ms AND v.approved_day<=NEW.decided_day AND (v.label<>r.label OR v.status<>r.state))))) OR (r.kind='ASSIGNMENT' AND (EXISTS(SELECT 1 FROM project_customer l JOIN project_profile p ON p.org_id=l.org_id AND p.project_id=l.project_id
 JOIN customer c ON c.org_id=l.org_id AND c.id=l.customer_id
 WHERE l.org_id=r.org_id AND l.project_id=r.project_id AND l.customer_id=r.customer_id
 AND p.kind='BUSINESS' AND p.status='ACTIVE' AND c.status='ACTIVE' AND l.status='ACTIVE'
 AND p.version=r.expected_project_version AND c.version=r.expected_customer_version AND l.version=r.expected_link_version
 AND p.valid_from<=NEW.decided_day AND (p.valid_until_exclusive IS NULL OR p.valid_until_exclusive>NEW.decided_day)
 AND l.valid_from<=NEW.decided_day AND (l.valid_until_exclusive IS NULL OR l.valid_until_exclusive>NEW.decided_day)
 AND (r.state='UNASSIGNED' OR ((r.valid_until_exclusive IS NULL OR r.valid_until_exclusive>NEW.decided_day)
 AND (p.valid_until_exclusive IS NULL OR (r.valid_until_exclusive IS NOT NULL AND r.valid_until_exclusive<=p.valid_until_exclusive))
 AND (l.valid_until_exclusive IS NULL OR (r.valid_until_exclusive IS NOT NULL AND r.valid_until_exclusive<=l.valid_until_exclusive))))
 AND NOT EXISTS(SELECT 1 FROM master_audit_event a WHERE a.org_id=r.org_id AND a.occurred_ms>NEW.decided_ms
 AND ((a.project_id=r.project_id AND a.customer_id IS NULL AND a.after_version=p.version)
 OR (a.customer_id=r.customer_id AND a.project_id IS NULL AND a.after_version=c.version)
 OR (a.project_id=r.project_id AND a.customer_id=r.customer_id AND a.after_version=l.version)))) AND (r.state='UNASSIGNED' OR EXISTS(SELECT 1 FROM customer_grade h JOIN customer_grade_version v ON v.org_id=h.org_id AND v.grade_id=h.id AND v.version=h.current_version
 WHERE h.org_id=r.org_id AND h.id=r.grade_id AND h.current_version=r.expected_grade_version AND v.status='ACTIVE' AND v.approved_ms<=NEW.decided_ms AND v.approved_day<=NEW.decided_day))
 AND ((r.expected_version=0 AND NOT EXISTS(SELECT 1 FROM project_customer_grade h WHERE h.org_id=r.org_id AND h.project_id=r.project_id AND h.customer_id=r.customer_id))
 OR (r.expected_version>0 AND EXISTS(SELECT 1 FROM project_customer_grade h JOIN project_customer_grade_version v ON v.org_id=h.org_id AND v.project_id=h.project_id AND v.customer_id=h.customer_id AND v.version=h.current_version
 WHERE h.org_id=r.org_id AND h.project_id=r.project_id AND h.customer_id=r.customer_id AND h.current_version=r.expected_version
 AND v.approved_ms<=NEW.decided_ms AND v.approved_day<=NEW.decided_day
 AND NOT(v.state=r.state AND v.project_version=r.expected_project_version AND v.customer_version=r.expected_customer_version AND v.link_version=r.expected_link_version AND v.grade_id IS NOT DISTINCT FROM r.grade_id AND v.grade_version IS NOT DISTINCT FROM r.expected_grade_version AND v.valid_until_exclusive IS NOT DISTINCT FROM r.valid_until_exclusive)))))))))) THEN RAISE EXCEPTION 'Invalid customer grade invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER cg_decision_insert BEFORE INSERT ON customer_grade_decision FOR EACH ROW EXECUTE FUNCTION cg_decision_insert_fn();
CREATE FUNCTION cg_def_version_insert_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF EXISTS(SELECT 1 FROM customer_grade_version z WHERE z.org_id=NEW.org_id AND z.grade_id=NEW.grade_id AND z.version=NEW.version) OR EXISTS(SELECT 1 FROM customer_grade_version z WHERE z.request_id=NEW.request_id) OR EXISTS(SELECT 1 FROM customer_grade_version z WHERE z.decision_id=NEW.decision_id) OR NOT EXISTS(SELECT 1 FROM customer_grade_decision d JOIN customer_grade_request r ON r.id=d.request_id AND r.org_id=d.org_id WHERE d.org_id=NEW.org_id AND d.id=NEW.decision_id AND d.request_id=NEW.request_id AND d.operation='APPROVED' AND d.result_version=NEW.version AND d.maker_id=NEW.maker_id AND d.reviewer_id=NEW.reviewer_id AND d.decided_ms=NEW.approved_ms AND d.decided_day=NEW.approved_day AND r.kind='CATALOG' AND r.grade_id=NEW.grade_id AND r.label=NEW.label AND r.state=NEW.status)
 OR NEW.version<>(SELECT COALESCE(MAX(current_version),0)+1 FROM customer_grade WHERE org_id=NEW.org_id AND id=NEW.grade_id) THEN RAISE EXCEPTION 'Invalid customer grade invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER cg_def_version_insert BEFORE INSERT ON customer_grade_version FOR EACH ROW EXECUTE FUNCTION cg_def_version_insert_fn();
CREATE FUNCTION cg_assign_version_insert_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF EXISTS(SELECT 1 FROM project_customer_grade_version z WHERE z.org_id=NEW.org_id AND z.project_id=NEW.project_id AND z.customer_id=NEW.customer_id AND z.version=NEW.version) OR EXISTS(SELECT 1 FROM project_customer_grade_version z WHERE z.request_id=NEW.request_id) OR EXISTS(SELECT 1 FROM project_customer_grade_version z WHERE z.decision_id=NEW.decision_id) OR NOT EXISTS(SELECT 1 FROM customer_grade_decision d JOIN customer_grade_request r ON r.id=d.request_id AND r.org_id=d.org_id WHERE d.org_id=NEW.org_id AND d.id=NEW.decision_id AND d.request_id=NEW.request_id AND d.operation='APPROVED' AND d.result_version=NEW.version AND d.maker_id=NEW.maker_id AND d.reviewer_id=NEW.reviewer_id AND d.decided_ms=NEW.approved_ms AND d.decided_day=NEW.approved_day AND r.kind='ASSIGNMENT' AND r.project_id=NEW.project_id AND r.customer_id=NEW.customer_id AND r.state=NEW.state AND NEW.project_version=r.expected_project_version AND NEW.customer_version=r.expected_customer_version AND NEW.link_version=r.expected_link_version AND r.grade_id IS NOT DISTINCT FROM NEW.grade_id AND r.expected_grade_version IS NOT DISTINCT FROM NEW.grade_version AND r.valid_until_exclusive IS NOT DISTINCT FROM NEW.valid_until_exclusive)
 OR NEW.version<>(SELECT COALESCE(MAX(current_version),0)+1 FROM project_customer_grade WHERE org_id=NEW.org_id AND project_id=NEW.project_id AND customer_id=NEW.customer_id) THEN RAISE EXCEPTION 'Invalid customer grade invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER cg_assign_version_insert BEFORE INSERT ON project_customer_grade_version FOR EACH ROW EXECUTE FUNCTION cg_assign_version_insert_fn();
CREATE FUNCTION cg_identity_insert_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF EXISTS(SELECT 1 FROM customer_grade z WHERE z.id=NEW.id) OR EXISTS(SELECT 1 FROM customer_grade z WHERE z.org_id=NEW.org_id AND z.code=NEW.code) OR NEW.current_version<>1 OR NOT EXISTS(SELECT 1 FROM customer_grade_version v JOIN customer_grade_request r ON r.org_id=v.org_id AND r.id=v.request_id WHERE v.org_id=NEW.org_id AND v.grade_id=NEW.id AND v.version=1 AND r.code=NEW.code) THEN RAISE EXCEPTION 'Invalid customer grade invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER cg_identity_insert BEFORE INSERT ON customer_grade FOR EACH ROW EXECUTE FUNCTION cg_identity_insert_fn();
CREATE FUNCTION cg_identity_update_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.org_id<>OLD.org_id OR NEW.id<>OLD.id OR NEW.code<>OLD.code OR OLD.current_version>=9223372036854775807 OR NEW.current_version<>OLD.current_version+1 OR NOT EXISTS(SELECT 1 FROM customer_grade_version v JOIN customer_grade_request r ON r.org_id=v.org_id AND r.id=v.request_id WHERE v.org_id=NEW.org_id AND v.grade_id=NEW.id AND v.version=NEW.current_version AND r.code=NEW.code) THEN RAISE EXCEPTION 'Invalid customer grade invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER cg_identity_update BEFORE UPDATE ON customer_grade FOR EACH ROW EXECUTE FUNCTION cg_identity_update_fn();
CREATE FUNCTION cg_link_insert_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF EXISTS(SELECT 1 FROM project_customer_grade z WHERE z.org_id=NEW.org_id AND z.project_id=NEW.project_id AND z.customer_id=NEW.customer_id) OR NEW.current_version<>1 OR NOT EXISTS(SELECT 1 FROM project_customer_grade_version v WHERE v.org_id=NEW.org_id AND v.project_id=NEW.project_id AND v.customer_id=NEW.customer_id AND v.version=1) THEN RAISE EXCEPTION 'Invalid customer grade invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER cg_link_insert BEFORE INSERT ON project_customer_grade FOR EACH ROW EXECUTE FUNCTION cg_link_insert_fn();
CREATE FUNCTION cg_link_update_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.org_id<>OLD.org_id OR NEW.project_id<>OLD.project_id OR NEW.customer_id<>OLD.customer_id OR OLD.current_version>=9223372036854775807 OR NEW.current_version<>OLD.current_version+1 OR NOT EXISTS(SELECT 1 FROM project_customer_grade_version v WHERE v.org_id=NEW.org_id AND v.project_id=NEW.project_id AND v.customer_id=NEW.customer_id AND v.version=NEW.current_version) THEN RAISE EXCEPTION 'Invalid customer grade invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER cg_link_update BEFORE UPDATE ON project_customer_grade FOR EACH ROW EXECUTE FUNCTION cg_link_update_fn();
CREATE FUNCTION cg_decision_seal_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
INSERT INTO customer_grade_version(org_id,grade_id,version,label,status,approved_ms,approved_day,maker_id,reviewer_id,request_id,decision_id)
 SELECT r.org_id,r.grade_id,NEW.result_version,r.label,r.state,NEW.decided_ms,NEW.decided_day,r.maker_id,NEW.reviewer_id,r.id,NEW.id FROM customer_grade_request r WHERE r.org_id=NEW.org_id AND r.id=NEW.request_id AND NEW.operation='APPROVED' AND r.kind='CATALOG';
 INSERT INTO customer_grade(org_id,id,code,current_version) SELECT r.org_id,r.grade_id,r.code,1 FROM customer_grade_request r WHERE r.org_id=NEW.org_id AND r.id=NEW.request_id AND NEW.operation='APPROVED' AND r.kind='CATALOG' AND r.expected_version=0;
 UPDATE customer_grade SET current_version=NEW.result_version WHERE org_id=NEW.org_id AND NEW.operation='APPROVED' AND NEW.kind='CATALOG' AND NEW.expected_version>0 AND current_version=NEW.expected_version AND id=(SELECT grade_id FROM customer_grade_request WHERE org_id=NEW.org_id AND id=NEW.request_id);
 INSERT INTO project_customer_grade_version(org_id,project_id,customer_id,version,state,project_version,customer_version,link_version,grade_id,grade_version,valid_until_exclusive,approved_ms,approved_day,maker_id,reviewer_id,request_id,decision_id)
 SELECT r.org_id,r.project_id,r.customer_id,NEW.result_version,r.state,r.expected_project_version,r.expected_customer_version,r.expected_link_version,r.grade_id,r.expected_grade_version,r.valid_until_exclusive,NEW.decided_ms,NEW.decided_day,r.maker_id,NEW.reviewer_id,r.id,NEW.id FROM customer_grade_request r WHERE r.org_id=NEW.org_id AND r.id=NEW.request_id AND NEW.operation='APPROVED' AND r.kind='ASSIGNMENT';
 INSERT INTO project_customer_grade(org_id,project_id,customer_id,current_version) SELECT r.org_id,r.project_id,r.customer_id,1 FROM customer_grade_request r WHERE r.org_id=NEW.org_id AND r.id=NEW.request_id AND NEW.operation='APPROVED' AND r.kind='ASSIGNMENT' AND r.expected_version=0;
 UPDATE project_customer_grade SET current_version=NEW.result_version WHERE org_id=NEW.org_id AND NEW.kind='ASSIGNMENT' AND NEW.operation='APPROVED' AND NEW.expected_version>0 AND current_version=NEW.expected_version AND EXISTS(SELECT 1 FROM customer_grade_request r WHERE r.id=NEW.request_id AND r.org_id=project_customer_grade.org_id AND r.project_id=project_customer_grade.project_id AND r.customer_id=project_customer_grade.customer_id);
RETURN NEW; END; $$;
CREATE TRIGGER cg_decision_seal AFTER INSERT ON customer_grade_decision FOR EACH ROW EXECUTE FUNCTION cg_decision_seal_fn();
CREATE FUNCTION cg_event_insert_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF EXISTS(SELECT 1 FROM customer_grade_event z WHERE z.id=NEW.id) OR EXISTS(SELECT 1 FROM customer_grade_event z WHERE z.org_id=NEW.org_id AND z.request_id=NEW.request_id AND z.operation=NEW.operation) OR NOT EXISTS(SELECT 1 FROM customer_grade_request r WHERE r.org_id=NEW.org_id AND r.id=NEW.request_id AND r.kind=NEW.kind AND r.state=NEW.state AND r.expected_version=NEW.expected_version AND r.grade_id IS NOT DISTINCT FROM NEW.grade_id AND r.project_id IS NOT DISTINCT FROM NEW.project_id AND r.customer_id IS NOT DISTINCT FROM NEW.customer_id AND r.expected_project_version IS NOT DISTINCT FROM NEW.expected_project_version AND r.expected_customer_version IS NOT DISTINCT FROM NEW.expected_customer_version AND r.expected_link_version IS NOT DISTINCT FROM NEW.expected_link_version AND r.expected_grade_version IS NOT DISTINCT FROM NEW.expected_grade_version
 AND ((NEW.operation='REQUESTED' AND r.event_id=NEW.id AND r.maker_id=NEW.actor_id AND r.created_ms=NEW.occurred_ms AND r.created_day=NEW.occurred_day)
 OR (NEW.operation<>'REQUESTED' AND EXISTS(SELECT 1 FROM customer_grade_decision d WHERE d.org_id=r.org_id AND d.request_id=r.id AND d.id=NEW.decision_id AND d.operation=NEW.operation AND d.reviewer_id=NEW.actor_id AND d.event_id=NEW.id AND d.decided_ms=NEW.occurred_ms AND d.decided_day=NEW.occurred_day AND d.reason IS NOT DISTINCT FROM NEW.reason AND d.result_version IS NOT DISTINCT FROM NEW.result_version
 AND (d.operation='REJECTED' OR (r.kind='CATALOG' AND EXISTS(SELECT 1 FROM customer_grade h JOIN customer_grade_version v ON v.org_id=h.org_id AND v.grade_id=h.id AND v.version=h.current_version WHERE h.org_id=r.org_id AND h.id=r.grade_id AND v.request_id=r.id AND v.decision_id=d.id AND v.version=d.result_version)) OR (r.kind='ASSIGNMENT' AND EXISTS(SELECT 1 FROM project_customer_grade h JOIN project_customer_grade_version v ON v.org_id=h.org_id AND v.project_id=h.project_id AND v.customer_id=h.customer_id AND v.version=h.current_version WHERE h.org_id=r.org_id AND h.project_id=r.project_id AND h.customer_id=r.customer_id AND v.request_id=r.id AND v.decision_id=d.id AND v.version=d.result_version))))))) THEN RAISE EXCEPTION 'Invalid customer grade invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER cg_event_insert BEFORE INSERT ON customer_grade_event FOR EACH ROW EXECUTE FUNCTION cg_event_insert_fn();
CREATE FUNCTION cg_command_insert_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF EXISTS(SELECT 1 FROM customer_grade_command z WHERE z.org_id=NEW.org_id AND z.actor_id=NEW.actor_id AND z.operation=NEW.operation AND z.idem_key=NEW.idem_key) OR EXISTS(SELECT 1 FROM customer_grade_command z WHERE z.event_id=NEW.event_id) THEN RAISE EXCEPTION 'Invalid customer grade invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER cg_command_insert BEFORE INSERT ON customer_grade_command FOR EACH ROW EXECUTE FUNCTION cg_command_insert_fn();
CREATE FUNCTION cg_0_no_update_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'Invalid customer grade invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER cg_0_no_update BEFORE UPDATE ON customer_grade_request FOR EACH ROW EXECUTE FUNCTION cg_0_no_update_fn();
CREATE FUNCTION cg_0_no_delete_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'Invalid customer grade invariant'; END IF; RETURN OLD; END; $$;
CREATE TRIGGER cg_0_no_delete BEFORE DELETE ON customer_grade_request FOR EACH ROW EXECUTE FUNCTION cg_0_no_delete_fn();
CREATE FUNCTION cg_1_no_update_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'Invalid customer grade invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER cg_1_no_update BEFORE UPDATE ON customer_grade_decision FOR EACH ROW EXECUTE FUNCTION cg_1_no_update_fn();
CREATE FUNCTION cg_1_no_delete_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'Invalid customer grade invariant'; END IF; RETURN OLD; END; $$;
CREATE TRIGGER cg_1_no_delete BEFORE DELETE ON customer_grade_decision FOR EACH ROW EXECUTE FUNCTION cg_1_no_delete_fn();
CREATE FUNCTION cg_2_no_delete_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'Invalid customer grade invariant'; END IF; RETURN OLD; END; $$;
CREATE TRIGGER cg_2_no_delete BEFORE DELETE ON customer_grade FOR EACH ROW EXECUTE FUNCTION cg_2_no_delete_fn();
CREATE FUNCTION cg_3_no_update_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'Invalid customer grade invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER cg_3_no_update BEFORE UPDATE ON customer_grade_version FOR EACH ROW EXECUTE FUNCTION cg_3_no_update_fn();
CREATE FUNCTION cg_3_no_delete_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'Invalid customer grade invariant'; END IF; RETURN OLD; END; $$;
CREATE TRIGGER cg_3_no_delete BEFORE DELETE ON customer_grade_version FOR EACH ROW EXECUTE FUNCTION cg_3_no_delete_fn();
CREATE FUNCTION cg_4_no_delete_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'Invalid customer grade invariant'; END IF; RETURN OLD; END; $$;
CREATE TRIGGER cg_4_no_delete BEFORE DELETE ON project_customer_grade FOR EACH ROW EXECUTE FUNCTION cg_4_no_delete_fn();
CREATE FUNCTION cg_5_no_update_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'Invalid customer grade invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER cg_5_no_update BEFORE UPDATE ON project_customer_grade_version FOR EACH ROW EXECUTE FUNCTION cg_5_no_update_fn();
CREATE FUNCTION cg_5_no_delete_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'Invalid customer grade invariant'; END IF; RETURN OLD; END; $$;
CREATE TRIGGER cg_5_no_delete BEFORE DELETE ON project_customer_grade_version FOR EACH ROW EXECUTE FUNCTION cg_5_no_delete_fn();
CREATE FUNCTION cg_6_no_update_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'Invalid customer grade invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER cg_6_no_update BEFORE UPDATE ON customer_grade_event FOR EACH ROW EXECUTE FUNCTION cg_6_no_update_fn();
CREATE FUNCTION cg_6_no_delete_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'Invalid customer grade invariant'; END IF; RETURN OLD; END; $$;
CREATE TRIGGER cg_6_no_delete BEFORE DELETE ON customer_grade_event FOR EACH ROW EXECUTE FUNCTION cg_6_no_delete_fn();
CREATE FUNCTION cg_7_no_update_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'Invalid customer grade invariant'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER cg_7_no_update BEFORE UPDATE ON customer_grade_command FOR EACH ROW EXECUTE FUNCTION cg_7_no_update_fn();
CREATE FUNCTION cg_7_no_delete_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF TRUE THEN RAISE EXCEPTION 'Invalid customer grade invariant'; END IF; RETURN OLD; END; $$;
CREATE TRIGGER cg_7_no_delete BEFORE DELETE ON customer_grade_command FOR EACH ROW EXECUTE FUNCTION cg_7_no_delete_fn();
CREATE FUNCTION cg_no_truncate_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Immutable customer grade history'; END; $$;
CREATE TRIGGER cg_0_no_truncate BEFORE TRUNCATE ON customer_grade_request FOR EACH STATEMENT EXECUTE FUNCTION cg_no_truncate_fn();
CREATE TRIGGER cg_1_no_truncate BEFORE TRUNCATE ON customer_grade_decision FOR EACH STATEMENT EXECUTE FUNCTION cg_no_truncate_fn();
CREATE TRIGGER cg_2_no_truncate BEFORE TRUNCATE ON customer_grade FOR EACH STATEMENT EXECUTE FUNCTION cg_no_truncate_fn();
CREATE TRIGGER cg_3_no_truncate BEFORE TRUNCATE ON customer_grade_version FOR EACH STATEMENT EXECUTE FUNCTION cg_no_truncate_fn();
CREATE TRIGGER cg_4_no_truncate BEFORE TRUNCATE ON project_customer_grade FOR EACH STATEMENT EXECUTE FUNCTION cg_no_truncate_fn();
CREATE TRIGGER cg_5_no_truncate BEFORE TRUNCATE ON project_customer_grade_version FOR EACH STATEMENT EXECUTE FUNCTION cg_no_truncate_fn();
CREATE TRIGGER cg_6_no_truncate BEFORE TRUNCATE ON customer_grade_event FOR EACH STATEMENT EXECUTE FUNCTION cg_no_truncate_fn();
CREATE TRIGGER cg_7_no_truncate BEFORE TRUNCATE ON customer_grade_command FOR EACH STATEMENT EXECUTE FUNCTION cg_no_truncate_fn();
COMMIT;
