-- OA-012-G1: company-grade and exact project/customer approved versions, no pricing or activation.
PRAGMA recursive_triggers=ON;
BEGIN;
CREATE TABLE customer_grade_request (
 id TEXT NOT NULL CHECK((typeof(id)='text' AND instr(id,char(0))=0 AND length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*')),
 org_id TEXT NOT NULL CHECK((typeof(org_id)='text' AND instr(org_id,char(0))=0 AND length(org_id)=36 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 kind TEXT NOT NULL,
 code TEXT CHECK(code IS NULL OR (typeof(code)='text' AND instr(code,char(0))=0 AND length(code) BETWEEN 1 AND 64 AND substr(code,1,1) GLOB '[A-Za-z0-9]' AND code NOT GLOB '*[^A-Za-z0-9_.:-]*')),
 label TEXT CHECK(label IS NULL OR (length(label) BETWEEN 1 AND 120 AND trim(label)=label AND instr(label,char(0))=0 AND instr(label,char(1))=0 AND instr(label,char(2))=0 AND instr(label,char(3))=0 AND instr(label,char(4))=0 AND instr(label,char(5))=0 AND instr(label,char(6))=0 AND instr(label,char(7))=0 AND instr(label,char(8))=0 AND instr(label,char(9))=0 AND instr(label,char(10))=0 AND instr(label,char(11))=0 AND instr(label,char(12))=0 AND instr(label,char(13))=0 AND instr(label,char(14))=0 AND instr(label,char(15))=0 AND instr(label,char(16))=0 AND instr(label,char(17))=0 AND instr(label,char(18))=0 AND instr(label,char(19))=0 AND instr(label,char(20))=0 AND instr(label,char(21))=0 AND instr(label,char(22))=0 AND instr(label,char(23))=0 AND instr(label,char(24))=0 AND instr(label,char(25))=0 AND instr(label,char(26))=0 AND instr(label,char(27))=0 AND instr(label,char(28))=0 AND instr(label,char(29))=0 AND instr(label,char(30))=0 AND instr(label,char(31))=0 AND instr(label,char(127))=0 AND instr(label,char(128))=0 AND instr(label,char(129))=0 AND instr(label,char(130))=0 AND instr(label,char(131))=0 AND instr(label,char(132))=0 AND instr(label,char(133))=0 AND instr(label,char(134))=0 AND instr(label,char(135))=0 AND instr(label,char(136))=0 AND instr(label,char(137))=0 AND instr(label,char(138))=0 AND instr(label,char(139))=0 AND instr(label,char(140))=0 AND instr(label,char(141))=0 AND instr(label,char(142))=0 AND instr(label,char(143))=0 AND instr(label,char(144))=0 AND instr(label,char(145))=0 AND instr(label,char(146))=0 AND instr(label,char(147))=0 AND instr(label,char(148))=0 AND instr(label,char(149))=0 AND instr(label,char(150))=0 AND instr(label,char(151))=0 AND instr(label,char(152))=0 AND instr(label,char(153))=0 AND instr(label,char(154))=0 AND instr(label,char(155))=0 AND instr(label,char(156))=0 AND instr(label,char(157))=0 AND instr(label,char(158))=0 AND instr(label,char(159))=0)),
 state TEXT NOT NULL,
 grade_id TEXT CHECK(grade_id IS NULL OR (typeof(grade_id)='text' AND instr(grade_id,char(0))=0 AND length(grade_id)=36 AND substr(grade_id,9,1)='-' AND substr(grade_id,14,1)='-' AND substr(grade_id,19,1)='-' AND substr(grade_id,24,1)='-' AND length(replace(grade_id,'-',''))=32 AND replace(grade_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 project_id TEXT CHECK(project_id IS NULL OR (typeof(project_id)='text' AND instr(project_id,char(0))=0 AND length(project_id)=36 AND substr(project_id,9,1)='-' AND substr(project_id,14,1)='-' AND substr(project_id,19,1)='-' AND substr(project_id,24,1)='-' AND length(replace(project_id,'-',''))=32 AND replace(project_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 customer_id TEXT CHECK(customer_id IS NULL OR (typeof(customer_id)='text' AND instr(customer_id,char(0))=0 AND length(customer_id)=36 AND substr(customer_id,9,1)='-' AND substr(customer_id,14,1)='-' AND substr(customer_id,19,1)='-' AND substr(customer_id,24,1)='-' AND length(replace(customer_id,'-',''))=32 AND replace(customer_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 expected_version BIGINT NOT NULL CHECK((typeof(expected_version)='integer' AND expected_version>=0)),
 expected_project_version BIGINT CHECK(expected_project_version IS NULL OR (typeof(expected_project_version)='integer' AND expected_project_version>=0)),
 expected_customer_version BIGINT CHECK(expected_customer_version IS NULL OR (typeof(expected_customer_version)='integer' AND expected_customer_version>=0)),
 expected_link_version BIGINT CHECK(expected_link_version IS NULL OR (typeof(expected_link_version)='integer' AND expected_link_version>=0)),
 expected_grade_version BIGINT CHECK(expected_grade_version IS NULL OR (typeof(expected_grade_version)='integer' AND expected_grade_version>=0)),
 valid_until_exclusive TEXT CHECK(valid_until_exclusive IS NULL OR (typeof(valid_until_exclusive)='text' AND instr(valid_until_exclusive,char(0))=0 AND length(valid_until_exclusive)=10 AND valid_until_exclusive>='0001-01-01' AND valid_until_exclusive<='9999-12-31' AND COALESCE(strftime('%Y-%m-%d',valid_until_exclusive,'+0 days')=valid_until_exclusive,0))),
 maker_id TEXT NOT NULL CHECK((typeof(maker_id)='text' AND instr(maker_id,char(0))=0 AND length(maker_id)=36 AND substr(maker_id,9,1)='-' AND substr(maker_id,14,1)='-' AND substr(maker_id,19,1)='-' AND substr(maker_id,24,1)='-' AND length(replace(maker_id,'-',''))=32 AND replace(maker_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 created_ms BIGINT NOT NULL CHECK((typeof(created_ms)='integer' AND created_ms BETWEEN 0 AND 253402214399999)),
 created_day TEXT NOT NULL CHECK((typeof(created_day)='text' AND instr(created_day,char(0))=0 AND length(created_day)=10 AND created_day>='0001-01-01' AND created_day<='9999-12-31' AND COALESCE(strftime('%Y-%m-%d',created_day,'+0 days')=created_day,0))),
 event_id TEXT NOT NULL CHECK((typeof(event_id)='text' AND instr(event_id,char(0))=0 AND length(event_id)=36 AND substr(event_id,9,1)='-' AND substr(event_id,14,1)='-' AND substr(event_id,19,1)='-' AND substr(event_id,24,1)='-' AND length(replace(event_id,'-',''))=32 AND replace(event_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 event_operation TEXT NOT NULL,
 CONSTRAINT cg_0_pk PRIMARY KEY(id),
 CONSTRAINT cg_req_org_uk UNIQUE(org_id,id),
 CONSTRAINT cg_req_maker_uk UNIQUE(org_id,id,kind,expected_version,maker_id),
 CHECK(expected_version BETWEEN 0 AND 9223372036854775806),
 CHECK(event_operation='REQUESTED'),
 CHECK(((kind='CATALOG' AND grade_id IS NOT NULL AND code IS NOT NULL AND label IS NOT NULL AND state IN ('ACTIVE','INACTIVE') AND (expected_version>0 OR state='ACTIVE') AND project_id IS NULL AND customer_id IS NULL AND expected_project_version IS NULL AND expected_customer_version IS NULL AND expected_link_version IS NULL AND expected_grade_version IS NULL AND valid_until_exclusive IS NULL)
 OR (kind='ASSIGNMENT' AND code IS NULL AND label IS NULL AND project_id IS NOT NULL AND customer_id IS NOT NULL AND expected_project_version IS NOT NULL AND expected_customer_version IS NOT NULL AND expected_link_version IS NOT NULL AND expected_project_version>0 AND expected_customer_version>0 AND expected_link_version>0 AND ((state='ASSIGNED' AND grade_id IS NOT NULL AND expected_grade_version IS NOT NULL AND expected_grade_version>0) OR (state='UNASSIGNED' AND grade_id IS NULL AND expected_grade_version IS NULL AND valid_until_exclusive IS NULL))))),
 CHECK(COALESCE(strftime('%Y-%m-%d',created_ms/1000,'unixepoch','+8 hours')=created_day,FALSE)),
 CONSTRAINT cg_req_org_fk FOREIGN KEY(org_id) REFERENCES organization(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT cg_req_maker_fk FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT cg_req_link_fk FOREIGN KEY(org_id,project_id,customer_id) REFERENCES project_customer(org_id,project_id,customer_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT cg_req_grade_fk FOREIGN KEY(org_id,grade_id,expected_grade_version) REFERENCES customer_grade_version(org_id,grade_id,version) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT cg_req_event_fk FOREIGN KEY(org_id,id,maker_id,event_operation,event_id) REFERENCES customer_grade_event(org_id,request_id,actor_id,operation,id) DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX cg_req_scope_idx ON customer_grade_request(org_id,kind,project_id,customer_id,id);
CREATE TABLE customer_grade_decision (
 id TEXT NOT NULL CHECK((typeof(id)='text' AND instr(id,char(0))=0 AND length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*')),
 org_id TEXT NOT NULL CHECK((typeof(org_id)='text' AND instr(org_id,char(0))=0 AND length(org_id)=36 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 request_id TEXT NOT NULL CHECK((typeof(request_id)='text' AND instr(request_id,char(0))=0 AND length(request_id)=36 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 kind TEXT NOT NULL,
 expected_version BIGINT NOT NULL CHECK((typeof(expected_version)='integer' AND expected_version>=0)),
 maker_id TEXT NOT NULL CHECK((typeof(maker_id)='text' AND instr(maker_id,char(0))=0 AND length(maker_id)=36 AND substr(maker_id,9,1)='-' AND substr(maker_id,14,1)='-' AND substr(maker_id,19,1)='-' AND substr(maker_id,24,1)='-' AND length(replace(maker_id,'-',''))=32 AND replace(maker_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 reviewer_id TEXT NOT NULL CHECK((typeof(reviewer_id)='text' AND instr(reviewer_id,char(0))=0 AND length(reviewer_id)=36 AND substr(reviewer_id,9,1)='-' AND substr(reviewer_id,14,1)='-' AND substr(reviewer_id,19,1)='-' AND substr(reviewer_id,24,1)='-' AND length(replace(reviewer_id,'-',''))=32 AND replace(reviewer_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 operation TEXT NOT NULL,
 result_version BIGINT CHECK(result_version IS NULL OR (typeof(result_version)='integer' AND result_version>=0)),
 reason TEXT,
 decided_ms BIGINT NOT NULL CHECK((typeof(decided_ms)='integer' AND decided_ms BETWEEN 0 AND 253402214399999)),
 decided_day TEXT NOT NULL CHECK((typeof(decided_day)='text' AND instr(decided_day,char(0))=0 AND length(decided_day)=10 AND decided_day>='0001-01-01' AND decided_day<='9999-12-31' AND COALESCE(strftime('%Y-%m-%d',decided_day,'+0 days')=decided_day,0))),
 event_id TEXT NOT NULL CHECK((typeof(event_id)='text' AND instr(event_id,char(0))=0 AND length(event_id)=36 AND substr(event_id,9,1)='-' AND substr(event_id,14,1)='-' AND substr(event_id,19,1)='-' AND substr(event_id,24,1)='-' AND length(replace(event_id,'-',''))=32 AND replace(event_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 approved_grade_id TEXT CHECK(approved_grade_id IS NULL OR (typeof(approved_grade_id)='text' AND instr(approved_grade_id,char(0))=0 AND length(approved_grade_id)=36 AND substr(approved_grade_id,9,1)='-' AND substr(approved_grade_id,14,1)='-' AND substr(approved_grade_id,19,1)='-' AND substr(approved_grade_id,24,1)='-' AND length(replace(approved_grade_id,'-',''))=32 AND replace(approved_grade_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 approved_project_id TEXT CHECK(approved_project_id IS NULL OR (typeof(approved_project_id)='text' AND instr(approved_project_id,char(0))=0 AND length(approved_project_id)=36 AND substr(approved_project_id,9,1)='-' AND substr(approved_project_id,14,1)='-' AND substr(approved_project_id,19,1)='-' AND substr(approved_project_id,24,1)='-' AND length(replace(approved_project_id,'-',''))=32 AND replace(approved_project_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 approved_customer_id TEXT CHECK(approved_customer_id IS NULL OR (typeof(approved_customer_id)='text' AND instr(approved_customer_id,char(0))=0 AND length(approved_customer_id)=36 AND substr(approved_customer_id,9,1)='-' AND substr(approved_customer_id,14,1)='-' AND substr(approved_customer_id,19,1)='-' AND substr(approved_customer_id,24,1)='-' AND length(replace(approved_customer_id,'-',''))=32 AND replace(approved_customer_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 CONSTRAINT cg_1_pk PRIMARY KEY(id),
 CONSTRAINT cg_dec_req_uk UNIQUE(org_id,request_id),
 CONSTRAINT cg_dec_ref_uk UNIQUE(org_id,request_id,id),
 CONSTRAINT cg_dec_ver_uk UNIQUE(org_id,request_id,id,result_version),
 CHECK((operation='REJECTED' AND approved_grade_id IS NULL AND approved_project_id IS NULL AND approved_customer_id IS NULL) OR (operation='APPROVED' AND ((kind='CATALOG' AND approved_grade_id IS NOT NULL AND approved_project_id IS NULL AND approved_customer_id IS NULL) OR (kind='ASSIGNMENT' AND approved_grade_id IS NULL AND approved_project_id IS NOT NULL AND approved_customer_id IS NOT NULL)))),
 CHECK(maker_id<>reviewer_id),
 CHECK(expected_version BETWEEN 0 AND 9223372036854775806),
 CHECK(((operation='APPROVED' AND result_version IS NOT NULL AND result_version=expected_version+1 AND reason IS NULL) OR (operation='REJECTED' AND result_version IS NULL AND reason IS NOT NULL AND reason IN ('STALE_VERSION','DEFINITION_OR_ASSIGNMENT_NOT_ACCEPTABLE','REQUEST_NOT_NEEDED')))),
 CHECK(COALESCE(strftime('%Y-%m-%d',decided_ms/1000,'unixepoch','+8 hours')=decided_day,FALSE)),
 CONSTRAINT cg_dec_req_fk FOREIGN KEY(org_id,request_id,kind,expected_version,maker_id) REFERENCES customer_grade_request(org_id,id,kind,expected_version,maker_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT cg_dec_actor_fk FOREIGN KEY(org_id,reviewer_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT cg_dec_ev_fk FOREIGN KEY(org_id,request_id,reviewer_id,operation,event_id) REFERENCES customer_grade_event(org_id,request_id,actor_id,operation,id) DEFERRABLE INITIALLY DEFERRED,
 CONSTRAINT cg_dec_def_back_fk FOREIGN KEY(org_id,approved_grade_id,result_version,request_id,id) REFERENCES customer_grade_version(org_id,grade_id,version,request_id,decision_id) DEFERRABLE INITIALLY DEFERRED,
 CONSTRAINT cg_dec_asg_back_fk FOREIGN KEY(org_id,approved_project_id,approved_customer_id,result_version,request_id,id) REFERENCES project_customer_grade_version(org_id,project_id,customer_id,version,request_id,decision_id) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE customer_grade (
 org_id TEXT NOT NULL CHECK((typeof(org_id)='text' AND instr(org_id,char(0))=0 AND length(org_id)=36 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 id TEXT NOT NULL CHECK((typeof(id)='text' AND instr(id,char(0))=0 AND length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*')),
 code TEXT NOT NULL CHECK((typeof(code)='text' AND instr(code,char(0))=0 AND length(code) BETWEEN 1 AND 64 AND substr(code,1,1) GLOB '[A-Za-z0-9]' AND code NOT GLOB '*[^A-Za-z0-9_.:-]*')),
 current_version BIGINT NOT NULL CHECK((typeof(current_version)='integer' AND current_version>=0)),
 CONSTRAINT cg_2_pk PRIMARY KEY(org_id,id),
 CONSTRAINT cg_identity_id_uk UNIQUE(id),
 CONSTRAINT cg_identity_code_uk UNIQUE(org_id,code),
 CHECK(current_version>0),
 CONSTRAINT cg_ident_org_fk FOREIGN KEY(org_id) REFERENCES organization(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT cg_ident_head_fk FOREIGN KEY(org_id,id,current_version) REFERENCES customer_grade_version(org_id,grade_id,version) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE customer_grade_version (
 org_id TEXT NOT NULL CHECK((typeof(org_id)='text' AND instr(org_id,char(0))=0 AND length(org_id)=36 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 grade_id TEXT NOT NULL CHECK((typeof(grade_id)='text' AND instr(grade_id,char(0))=0 AND length(grade_id)=36 AND substr(grade_id,9,1)='-' AND substr(grade_id,14,1)='-' AND substr(grade_id,19,1)='-' AND substr(grade_id,24,1)='-' AND length(replace(grade_id,'-',''))=32 AND replace(grade_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 version BIGINT NOT NULL CHECK((typeof(version)='integer' AND version>=0)),
 label TEXT NOT NULL CHECK((length(label) BETWEEN 1 AND 120 AND trim(label)=label AND instr(label,char(0))=0 AND instr(label,char(1))=0 AND instr(label,char(2))=0 AND instr(label,char(3))=0 AND instr(label,char(4))=0 AND instr(label,char(5))=0 AND instr(label,char(6))=0 AND instr(label,char(7))=0 AND instr(label,char(8))=0 AND instr(label,char(9))=0 AND instr(label,char(10))=0 AND instr(label,char(11))=0 AND instr(label,char(12))=0 AND instr(label,char(13))=0 AND instr(label,char(14))=0 AND instr(label,char(15))=0 AND instr(label,char(16))=0 AND instr(label,char(17))=0 AND instr(label,char(18))=0 AND instr(label,char(19))=0 AND instr(label,char(20))=0 AND instr(label,char(21))=0 AND instr(label,char(22))=0 AND instr(label,char(23))=0 AND instr(label,char(24))=0 AND instr(label,char(25))=0 AND instr(label,char(26))=0 AND instr(label,char(27))=0 AND instr(label,char(28))=0 AND instr(label,char(29))=0 AND instr(label,char(30))=0 AND instr(label,char(31))=0 AND instr(label,char(127))=0 AND instr(label,char(128))=0 AND instr(label,char(129))=0 AND instr(label,char(130))=0 AND instr(label,char(131))=0 AND instr(label,char(132))=0 AND instr(label,char(133))=0 AND instr(label,char(134))=0 AND instr(label,char(135))=0 AND instr(label,char(136))=0 AND instr(label,char(137))=0 AND instr(label,char(138))=0 AND instr(label,char(139))=0 AND instr(label,char(140))=0 AND instr(label,char(141))=0 AND instr(label,char(142))=0 AND instr(label,char(143))=0 AND instr(label,char(144))=0 AND instr(label,char(145))=0 AND instr(label,char(146))=0 AND instr(label,char(147))=0 AND instr(label,char(148))=0 AND instr(label,char(149))=0 AND instr(label,char(150))=0 AND instr(label,char(151))=0 AND instr(label,char(152))=0 AND instr(label,char(153))=0 AND instr(label,char(154))=0 AND instr(label,char(155))=0 AND instr(label,char(156))=0 AND instr(label,char(157))=0 AND instr(label,char(158))=0 AND instr(label,char(159))=0)),
 status TEXT NOT NULL,
 approved_ms BIGINT NOT NULL CHECK((typeof(approved_ms)='integer' AND approved_ms BETWEEN 0 AND 253402214399999)),
 approved_day TEXT NOT NULL CHECK((typeof(approved_day)='text' AND instr(approved_day,char(0))=0 AND length(approved_day)=10 AND approved_day>='0001-01-01' AND approved_day<='9999-12-31' AND COALESCE(strftime('%Y-%m-%d',approved_day,'+0 days')=approved_day,0))),
 maker_id TEXT NOT NULL CHECK((typeof(maker_id)='text' AND instr(maker_id,char(0))=0 AND length(maker_id)=36 AND substr(maker_id,9,1)='-' AND substr(maker_id,14,1)='-' AND substr(maker_id,19,1)='-' AND substr(maker_id,24,1)='-' AND length(replace(maker_id,'-',''))=32 AND replace(maker_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 reviewer_id TEXT NOT NULL CHECK((typeof(reviewer_id)='text' AND instr(reviewer_id,char(0))=0 AND length(reviewer_id)=36 AND substr(reviewer_id,9,1)='-' AND substr(reviewer_id,14,1)='-' AND substr(reviewer_id,19,1)='-' AND substr(reviewer_id,24,1)='-' AND length(replace(reviewer_id,'-',''))=32 AND replace(reviewer_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 request_id TEXT NOT NULL CHECK((typeof(request_id)='text' AND instr(request_id,char(0))=0 AND length(request_id)=36 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 decision_id TEXT NOT NULL CHECK((typeof(decision_id)='text' AND instr(decision_id,char(0))=0 AND length(decision_id)=36 AND substr(decision_id,9,1)='-' AND substr(decision_id,14,1)='-' AND substr(decision_id,19,1)='-' AND substr(decision_id,24,1)='-' AND length(replace(decision_id,'-',''))=32 AND replace(decision_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 CONSTRAINT cg_3_pk PRIMARY KEY(org_id,grade_id,version),
 CONSTRAINT cg_ver_scope_uk UNIQUE(org_id,grade_id,version,request_id,decision_id),
 CONSTRAINT cg_ver_req_uk UNIQUE(request_id),
 CONSTRAINT cg_ver_dec_uk UNIQUE(decision_id),
 CHECK(version>0),
 CHECK(status IN ('ACTIVE','INACTIVE')),
 CHECK(maker_id<>reviewer_id),
 CHECK(COALESCE(strftime('%Y-%m-%d',approved_ms/1000,'unixepoch','+8 hours')=approved_day,FALSE)),
 CONSTRAINT cg_ver_ident_fk FOREIGN KEY(org_id,grade_id) REFERENCES customer_grade(org_id,id) DEFERRABLE INITIALLY DEFERRED,
 CONSTRAINT cg_ver_dec_fk FOREIGN KEY(org_id,request_id,decision_id,version) REFERENCES customer_grade_decision(org_id,request_id,id,result_version) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT cg_ver_maker_fk FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT cg_ver_review_fk FOREIGN KEY(org_id,reviewer_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE TABLE project_customer_grade (
 org_id TEXT NOT NULL CHECK((typeof(org_id)='text' AND instr(org_id,char(0))=0 AND length(org_id)=36 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 project_id TEXT NOT NULL CHECK((typeof(project_id)='text' AND instr(project_id,char(0))=0 AND length(project_id)=36 AND substr(project_id,9,1)='-' AND substr(project_id,14,1)='-' AND substr(project_id,19,1)='-' AND substr(project_id,24,1)='-' AND length(replace(project_id,'-',''))=32 AND replace(project_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 customer_id TEXT NOT NULL CHECK((typeof(customer_id)='text' AND instr(customer_id,char(0))=0 AND length(customer_id)=36 AND substr(customer_id,9,1)='-' AND substr(customer_id,14,1)='-' AND substr(customer_id,19,1)='-' AND substr(customer_id,24,1)='-' AND length(replace(customer_id,'-',''))=32 AND replace(customer_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 current_version BIGINT NOT NULL CHECK((typeof(current_version)='integer' AND current_version>=0)),
 CONSTRAINT cg_4_pk PRIMARY KEY(org_id,project_id,customer_id),
 CHECK(current_version>0),
 CONSTRAINT cg_link_base_fk FOREIGN KEY(org_id,project_id,customer_id) REFERENCES project_customer(org_id,project_id,customer_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT cg_link_head_fk FOREIGN KEY(org_id,project_id,customer_id,current_version) REFERENCES project_customer_grade_version(org_id,project_id,customer_id,version) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE project_customer_grade_version (
 org_id TEXT NOT NULL CHECK((typeof(org_id)='text' AND instr(org_id,char(0))=0 AND length(org_id)=36 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 project_id TEXT NOT NULL CHECK((typeof(project_id)='text' AND instr(project_id,char(0))=0 AND length(project_id)=36 AND substr(project_id,9,1)='-' AND substr(project_id,14,1)='-' AND substr(project_id,19,1)='-' AND substr(project_id,24,1)='-' AND length(replace(project_id,'-',''))=32 AND replace(project_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 customer_id TEXT NOT NULL CHECK((typeof(customer_id)='text' AND instr(customer_id,char(0))=0 AND length(customer_id)=36 AND substr(customer_id,9,1)='-' AND substr(customer_id,14,1)='-' AND substr(customer_id,19,1)='-' AND substr(customer_id,24,1)='-' AND length(replace(customer_id,'-',''))=32 AND replace(customer_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 version BIGINT NOT NULL CHECK((typeof(version)='integer' AND version>=0)),
 state TEXT NOT NULL,
 project_version BIGINT NOT NULL CHECK((typeof(project_version)='integer' AND project_version>=0)),
 customer_version BIGINT NOT NULL CHECK((typeof(customer_version)='integer' AND customer_version>=0)),
 link_version BIGINT NOT NULL CHECK((typeof(link_version)='integer' AND link_version>=0)),
 grade_id TEXT CHECK(grade_id IS NULL OR (typeof(grade_id)='text' AND instr(grade_id,char(0))=0 AND length(grade_id)=36 AND substr(grade_id,9,1)='-' AND substr(grade_id,14,1)='-' AND substr(grade_id,19,1)='-' AND substr(grade_id,24,1)='-' AND length(replace(grade_id,'-',''))=32 AND replace(grade_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 grade_version BIGINT CHECK(grade_version IS NULL OR (typeof(grade_version)='integer' AND grade_version>=0)),
 valid_until_exclusive TEXT CHECK(valid_until_exclusive IS NULL OR (typeof(valid_until_exclusive)='text' AND instr(valid_until_exclusive,char(0))=0 AND length(valid_until_exclusive)=10 AND valid_until_exclusive>='0001-01-01' AND valid_until_exclusive<='9999-12-31' AND COALESCE(strftime('%Y-%m-%d',valid_until_exclusive,'+0 days')=valid_until_exclusive,0))),
 approved_ms BIGINT NOT NULL CHECK((typeof(approved_ms)='integer' AND approved_ms BETWEEN 0 AND 253402214399999)),
 approved_day TEXT NOT NULL CHECK((typeof(approved_day)='text' AND instr(approved_day,char(0))=0 AND length(approved_day)=10 AND approved_day>='0001-01-01' AND approved_day<='9999-12-31' AND COALESCE(strftime('%Y-%m-%d',approved_day,'+0 days')=approved_day,0))),
 maker_id TEXT NOT NULL CHECK((typeof(maker_id)='text' AND instr(maker_id,char(0))=0 AND length(maker_id)=36 AND substr(maker_id,9,1)='-' AND substr(maker_id,14,1)='-' AND substr(maker_id,19,1)='-' AND substr(maker_id,24,1)='-' AND length(replace(maker_id,'-',''))=32 AND replace(maker_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 reviewer_id TEXT NOT NULL CHECK((typeof(reviewer_id)='text' AND instr(reviewer_id,char(0))=0 AND length(reviewer_id)=36 AND substr(reviewer_id,9,1)='-' AND substr(reviewer_id,14,1)='-' AND substr(reviewer_id,19,1)='-' AND substr(reviewer_id,24,1)='-' AND length(replace(reviewer_id,'-',''))=32 AND replace(reviewer_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 request_id TEXT NOT NULL CHECK((typeof(request_id)='text' AND instr(request_id,char(0))=0 AND length(request_id)=36 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 decision_id TEXT NOT NULL CHECK((typeof(decision_id)='text' AND instr(decision_id,char(0))=0 AND length(decision_id)=36 AND substr(decision_id,9,1)='-' AND substr(decision_id,14,1)='-' AND substr(decision_id,19,1)='-' AND substr(decision_id,24,1)='-' AND length(replace(decision_id,'-',''))=32 AND replace(decision_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 CONSTRAINT cg_5_pk PRIMARY KEY(org_id,project_id,customer_id,version),
 CONSTRAINT cg_asg_scope_uk UNIQUE(org_id,project_id,customer_id,version,request_id,decision_id),
 CONSTRAINT cg_assign_req_uk UNIQUE(request_id),
 CONSTRAINT cg_assign_dec_uk UNIQUE(decision_id),
 CHECK(version>0 AND project_version>0 AND customer_version>0 AND link_version>0),
 CHECK(maker_id<>reviewer_id),
 CHECK(((state='ASSIGNED' AND grade_id IS NOT NULL AND grade_version IS NOT NULL AND grade_version>0 AND (valid_until_exclusive IS NULL OR valid_until_exclusive>approved_day)) OR (state='UNASSIGNED' AND grade_id IS NULL AND grade_version IS NULL AND valid_until_exclusive IS NULL))),
 CHECK(COALESCE(strftime('%Y-%m-%d',approved_ms/1000,'unixepoch','+8 hours')=approved_day,FALSE)),
 CONSTRAINT cg_assign_link_fk FOREIGN KEY(org_id,project_id,customer_id) REFERENCES project_customer_grade(org_id,project_id,customer_id) DEFERRABLE INITIALLY DEFERRED,
 CONSTRAINT cg_assign_def_fk FOREIGN KEY(org_id,grade_id,grade_version) REFERENCES customer_grade_version(org_id,grade_id,version) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT cg_assign_dec_fk FOREIGN KEY(org_id,request_id,decision_id,version) REFERENCES customer_grade_decision(org_id,request_id,id,result_version) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT cg_assign_maker_fk FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT cg_assign_review_fk FOREIGN KEY(org_id,reviewer_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE TABLE customer_grade_event (
 id TEXT NOT NULL CHECK((typeof(id)='text' AND instr(id,char(0))=0 AND length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-' AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND replace(id,'-','') NOT GLOB '*[^0-9a-f]*')),
 org_id TEXT NOT NULL CHECK((typeof(org_id)='text' AND instr(org_id,char(0))=0 AND length(org_id)=36 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 request_id TEXT NOT NULL CHECK((typeof(request_id)='text' AND instr(request_id,char(0))=0 AND length(request_id)=36 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 kind TEXT NOT NULL,
 actor_id TEXT NOT NULL CHECK((typeof(actor_id)='text' AND instr(actor_id,char(0))=0 AND length(actor_id)=36 AND substr(actor_id,9,1)='-' AND substr(actor_id,14,1)='-' AND substr(actor_id,19,1)='-' AND substr(actor_id,24,1)='-' AND length(replace(actor_id,'-',''))=32 AND replace(actor_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 operation TEXT NOT NULL,
 expected_version BIGINT NOT NULL CHECK((typeof(expected_version)='integer' AND expected_version>=0)),
 result_version BIGINT CHECK(result_version IS NULL OR (typeof(result_version)='integer' AND result_version>=0)),
 decision_id TEXT CHECK(decision_id IS NULL OR (typeof(decision_id)='text' AND instr(decision_id,char(0))=0 AND length(decision_id)=36 AND substr(decision_id,9,1)='-' AND substr(decision_id,14,1)='-' AND substr(decision_id,19,1)='-' AND substr(decision_id,24,1)='-' AND length(replace(decision_id,'-',''))=32 AND replace(decision_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 grade_id TEXT CHECK(grade_id IS NULL OR (typeof(grade_id)='text' AND instr(grade_id,char(0))=0 AND length(grade_id)=36 AND substr(grade_id,9,1)='-' AND substr(grade_id,14,1)='-' AND substr(grade_id,19,1)='-' AND substr(grade_id,24,1)='-' AND length(replace(grade_id,'-',''))=32 AND replace(grade_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 project_id TEXT CHECK(project_id IS NULL OR (typeof(project_id)='text' AND instr(project_id,char(0))=0 AND length(project_id)=36 AND substr(project_id,9,1)='-' AND substr(project_id,14,1)='-' AND substr(project_id,19,1)='-' AND substr(project_id,24,1)='-' AND length(replace(project_id,'-',''))=32 AND replace(project_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 customer_id TEXT CHECK(customer_id IS NULL OR (typeof(customer_id)='text' AND instr(customer_id,char(0))=0 AND length(customer_id)=36 AND substr(customer_id,9,1)='-' AND substr(customer_id,14,1)='-' AND substr(customer_id,19,1)='-' AND substr(customer_id,24,1)='-' AND length(replace(customer_id,'-',''))=32 AND replace(customer_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 state TEXT NOT NULL,
 expected_project_version BIGINT CHECK(expected_project_version IS NULL OR (typeof(expected_project_version)='integer' AND expected_project_version>=0)),
 expected_customer_version BIGINT CHECK(expected_customer_version IS NULL OR (typeof(expected_customer_version)='integer' AND expected_customer_version>=0)),
 expected_link_version BIGINT CHECK(expected_link_version IS NULL OR (typeof(expected_link_version)='integer' AND expected_link_version>=0)),
 expected_grade_version BIGINT CHECK(expected_grade_version IS NULL OR (typeof(expected_grade_version)='integer' AND expected_grade_version>=0)),
 occurred_ms BIGINT NOT NULL CHECK((typeof(occurred_ms)='integer' AND occurred_ms BETWEEN 0 AND 253402214399999)),
 occurred_day TEXT NOT NULL CHECK((typeof(occurred_day)='text' AND instr(occurred_day,char(0))=0 AND length(occurred_day)=10 AND occurred_day>='0001-01-01' AND occurred_day<='9999-12-31' AND COALESCE(strftime('%Y-%m-%d',occurred_day,'+0 days')=occurred_day,0))),
 reason TEXT,
 CONSTRAINT cg_6_pk PRIMARY KEY(id),
 CONSTRAINT cg_ev_scope_uk UNIQUE(org_id,request_id,actor_id,operation,id),
 CONSTRAINT cg_ev_op_uk UNIQUE(org_id,request_id,operation),
 CHECK(expected_version BETWEEN 0 AND 9223372036854775806),
 CHECK(((operation='REQUESTED' AND result_version IS NULL AND decision_id IS NULL AND reason IS NULL) OR (operation='APPROVED' AND result_version IS NOT NULL AND result_version=expected_version+1 AND decision_id IS NOT NULL AND reason IS NULL) OR (operation='REJECTED' AND result_version IS NULL AND decision_id IS NOT NULL AND reason IS NOT NULL AND reason IN ('STALE_VERSION','DEFINITION_OR_ASSIGNMENT_NOT_ACCEPTABLE','REQUEST_NOT_NEEDED')))),
 CHECK(COALESCE(strftime('%Y-%m-%d',occurred_ms/1000,'unixepoch','+8 hours')=occurred_day,FALSE)),
 CONSTRAINT cg_ev_req_fk FOREIGN KEY(org_id,request_id) REFERENCES customer_grade_request(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT cg_ev_actor_fk FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT cg_ev_dec_fk FOREIGN KEY(org_id,request_id,decision_id) REFERENCES customer_grade_decision(org_id,request_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT cg_ev_cmd_fk FOREIGN KEY(id) REFERENCES customer_grade_command(event_id) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE customer_grade_command (
 org_id TEXT NOT NULL CHECK((typeof(org_id)='text' AND instr(org_id,char(0))=0 AND length(org_id)=36 AND substr(org_id,9,1)='-' AND substr(org_id,14,1)='-' AND substr(org_id,19,1)='-' AND substr(org_id,24,1)='-' AND length(replace(org_id,'-',''))=32 AND replace(org_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 actor_id TEXT NOT NULL CHECK((typeof(actor_id)='text' AND instr(actor_id,char(0))=0 AND length(actor_id)=36 AND substr(actor_id,9,1)='-' AND substr(actor_id,14,1)='-' AND substr(actor_id,19,1)='-' AND substr(actor_id,24,1)='-' AND length(replace(actor_id,'-',''))=32 AND replace(actor_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 request_id TEXT NOT NULL CHECK((typeof(request_id)='text' AND instr(request_id,char(0))=0 AND length(request_id)=36 AND substr(request_id,9,1)='-' AND substr(request_id,14,1)='-' AND substr(request_id,19,1)='-' AND substr(request_id,24,1)='-' AND length(replace(request_id,'-',''))=32 AND replace(request_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 operation TEXT NOT NULL,
 idem_key TEXT NOT NULL CHECK((typeof(idem_key)='text' AND instr(idem_key,char(0))=0 AND length(idem_key) BETWEEN 1 AND 128 AND substr(idem_key,1,1) GLOB '[A-Za-z0-9]' AND idem_key NOT GLOB '*[^A-Za-z0-9_.:-]*')),
 request_hash TEXT NOT NULL CHECK((typeof(request_hash)='text' AND instr(request_hash,char(0))=0 AND length(request_hash)=64 AND request_hash NOT GLOB '*[^0-9a-f]*')),
 event_id TEXT NOT NULL CHECK((typeof(event_id)='text' AND instr(event_id,char(0))=0 AND length(event_id)=36 AND substr(event_id,9,1)='-' AND substr(event_id,14,1)='-' AND substr(event_id,19,1)='-' AND substr(event_id,24,1)='-' AND length(replace(event_id,'-',''))=32 AND replace(event_id,'-','') NOT GLOB '*[^0-9a-f]*')),
 CONSTRAINT cg_7_pk PRIMARY KEY(org_id,actor_id,operation,idem_key),
 CONSTRAINT cg_cmd_event_uk UNIQUE(event_id),
 CONSTRAINT cg_cmd_ev_fk FOREIGN KEY(org_id,request_id,actor_id,operation,event_id) REFERENCES customer_grade_event(org_id,request_id,actor_id,operation,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
DROP TRIGGER guard_permission_insert;
DROP TRIGGER guard_role_permission_insert;
INSERT INTO permission(code) VALUES ('customer.grade.catalog.read'),('customer.grade.catalog.request'),('customer.grade.catalog.review'),('customer.grade.assignment.read'),('customer.grade.assignment.request'),('customer.grade.assignment.review');
INSERT INTO role_permission(role_code,permission_code) VALUES ('OWNER','customer.grade.catalog.read'),('OWNER','customer.grade.catalog.request'),('OWNER','customer.grade.catalog.review'),('OWNER','customer.grade.assignment.read'),('OWNER','customer.grade.assignment.request'),('OWNER','customer.grade.assignment.review'),('FINANCE','customer.grade.assignment.read'),('SALESPERSON','customer.grade.assignment.read');
CREATE TRIGGER guard_permission_insert BEFORE INSERT ON permission BEGIN SELECT RAISE(ABORT,'RBAC catalog is migration-owned'); END;
CREATE TRIGGER guard_role_permission_insert BEFORE INSERT ON role_permission BEGIN SELECT RAISE(ABORT,'RBAC catalog is migration-owned'); END;
UPDATE app_user SET auth_version=auth_version+1 WHERE EXISTS(SELECT 1 FROM user_role ur WHERE ur.org_id=app_user.org_id AND ur.user_id=app_user.id AND ur.role_code IN ('OWNER','FINANCE','SALESPERSON'));
CREATE TRIGGER cg_request_insert BEFORE INSERT ON customer_grade_request WHEN EXISTS(SELECT 1 FROM customer_grade_request z WHERE z.id=NEW.id) OR NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='OWNER'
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
 AND NOT(v.state=NEW.state AND v.project_version=NEW.expected_project_version AND v.customer_version=NEW.expected_customer_version AND v.link_version=NEW.expected_link_version AND v.grade_id IS NEW.grade_id AND v.grade_version IS NEW.expected_grade_version AND v.valid_until_exclusive IS NEW.valid_until_exclusive))))))) BEGIN SELECT RAISE(ABORT,'Invalid customer grade invariant'); END;
CREATE TRIGGER cg_decision_insert BEFORE INSERT ON customer_grade_decision WHEN EXISTS(SELECT 1 FROM customer_grade_decision z WHERE z.id=NEW.id) OR EXISTS(SELECT 1 FROM customer_grade_decision z WHERE z.org_id=NEW.org_id AND z.request_id=NEW.request_id) OR NOT EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='OWNER'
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
 AND NOT(v.state=r.state AND v.project_version=r.expected_project_version AND v.customer_version=r.expected_customer_version AND v.link_version=r.expected_link_version AND v.grade_id IS r.grade_id AND v.grade_version IS r.expected_grade_version AND v.valid_until_exclusive IS r.valid_until_exclusive)))))))))) BEGIN SELECT RAISE(ABORT,'Invalid customer grade invariant'); END;
CREATE TRIGGER cg_def_version_insert BEFORE INSERT ON customer_grade_version WHEN EXISTS(SELECT 1 FROM customer_grade_version z WHERE z.org_id=NEW.org_id AND z.grade_id=NEW.grade_id AND z.version=NEW.version) OR EXISTS(SELECT 1 FROM customer_grade_version z WHERE z.request_id=NEW.request_id) OR EXISTS(SELECT 1 FROM customer_grade_version z WHERE z.decision_id=NEW.decision_id) OR NOT EXISTS(SELECT 1 FROM customer_grade_decision d JOIN customer_grade_request r ON r.id=d.request_id AND r.org_id=d.org_id WHERE d.org_id=NEW.org_id AND d.id=NEW.decision_id AND d.request_id=NEW.request_id AND d.operation='APPROVED' AND d.result_version=NEW.version AND d.maker_id=NEW.maker_id AND d.reviewer_id=NEW.reviewer_id AND d.decided_ms=NEW.approved_ms AND d.decided_day=NEW.approved_day AND r.kind='CATALOG' AND r.grade_id=NEW.grade_id AND r.label=NEW.label AND r.state=NEW.status)
 OR NEW.version<>(SELECT COALESCE(MAX(current_version),0)+1 FROM customer_grade WHERE org_id=NEW.org_id AND id=NEW.grade_id) BEGIN SELECT RAISE(ABORT,'Invalid customer grade invariant'); END;
CREATE TRIGGER cg_assign_version_insert BEFORE INSERT ON project_customer_grade_version WHEN EXISTS(SELECT 1 FROM project_customer_grade_version z WHERE z.org_id=NEW.org_id AND z.project_id=NEW.project_id AND z.customer_id=NEW.customer_id AND z.version=NEW.version) OR EXISTS(SELECT 1 FROM project_customer_grade_version z WHERE z.request_id=NEW.request_id) OR EXISTS(SELECT 1 FROM project_customer_grade_version z WHERE z.decision_id=NEW.decision_id) OR NOT EXISTS(SELECT 1 FROM customer_grade_decision d JOIN customer_grade_request r ON r.id=d.request_id AND r.org_id=d.org_id WHERE d.org_id=NEW.org_id AND d.id=NEW.decision_id AND d.request_id=NEW.request_id AND d.operation='APPROVED' AND d.result_version=NEW.version AND d.maker_id=NEW.maker_id AND d.reviewer_id=NEW.reviewer_id AND d.decided_ms=NEW.approved_ms AND d.decided_day=NEW.approved_day AND r.kind='ASSIGNMENT' AND r.project_id=NEW.project_id AND r.customer_id=NEW.customer_id AND r.state=NEW.state AND NEW.project_version=r.expected_project_version AND NEW.customer_version=r.expected_customer_version AND NEW.link_version=r.expected_link_version AND r.grade_id IS NEW.grade_id AND r.expected_grade_version IS NEW.grade_version AND r.valid_until_exclusive IS NEW.valid_until_exclusive)
 OR NEW.version<>(SELECT COALESCE(MAX(current_version),0)+1 FROM project_customer_grade WHERE org_id=NEW.org_id AND project_id=NEW.project_id AND customer_id=NEW.customer_id) BEGIN SELECT RAISE(ABORT,'Invalid customer grade invariant'); END;
CREATE TRIGGER cg_identity_insert BEFORE INSERT ON customer_grade WHEN EXISTS(SELECT 1 FROM customer_grade z WHERE z.id=NEW.id) OR EXISTS(SELECT 1 FROM customer_grade z WHERE z.org_id=NEW.org_id AND z.code=NEW.code) OR NEW.current_version<>1 OR NOT EXISTS(SELECT 1 FROM customer_grade_version v JOIN customer_grade_request r ON r.org_id=v.org_id AND r.id=v.request_id WHERE v.org_id=NEW.org_id AND v.grade_id=NEW.id AND v.version=1 AND r.code=NEW.code) BEGIN SELECT RAISE(ABORT,'Invalid customer grade invariant'); END;
CREATE TRIGGER cg_identity_update BEFORE UPDATE ON customer_grade WHEN NEW.org_id<>OLD.org_id OR NEW.id<>OLD.id OR NEW.code<>OLD.code OR OLD.current_version>=9223372036854775807 OR NEW.current_version<>OLD.current_version+1 OR NOT EXISTS(SELECT 1 FROM customer_grade_version v JOIN customer_grade_request r ON r.org_id=v.org_id AND r.id=v.request_id WHERE v.org_id=NEW.org_id AND v.grade_id=NEW.id AND v.version=NEW.current_version AND r.code=NEW.code) BEGIN SELECT RAISE(ABORT,'Invalid customer grade invariant'); END;
CREATE TRIGGER cg_link_insert BEFORE INSERT ON project_customer_grade WHEN EXISTS(SELECT 1 FROM project_customer_grade z WHERE z.org_id=NEW.org_id AND z.project_id=NEW.project_id AND z.customer_id=NEW.customer_id) OR NEW.current_version<>1 OR NOT EXISTS(SELECT 1 FROM project_customer_grade_version v WHERE v.org_id=NEW.org_id AND v.project_id=NEW.project_id AND v.customer_id=NEW.customer_id AND v.version=1) BEGIN SELECT RAISE(ABORT,'Invalid customer grade invariant'); END;
CREATE TRIGGER cg_link_update BEFORE UPDATE ON project_customer_grade WHEN NEW.org_id<>OLD.org_id OR NEW.project_id<>OLD.project_id OR NEW.customer_id<>OLD.customer_id OR OLD.current_version>=9223372036854775807 OR NEW.current_version<>OLD.current_version+1 OR NOT EXISTS(SELECT 1 FROM project_customer_grade_version v WHERE v.org_id=NEW.org_id AND v.project_id=NEW.project_id AND v.customer_id=NEW.customer_id AND v.version=NEW.current_version) BEGIN SELECT RAISE(ABORT,'Invalid customer grade invariant'); END;
CREATE TRIGGER cg_decision_seal AFTER INSERT ON customer_grade_decision BEGIN
INSERT INTO customer_grade_version(org_id,grade_id,version,label,status,approved_ms,approved_day,maker_id,reviewer_id,request_id,decision_id)
 SELECT r.org_id,r.grade_id,NEW.result_version,r.label,r.state,NEW.decided_ms,NEW.decided_day,r.maker_id,NEW.reviewer_id,r.id,NEW.id FROM customer_grade_request r WHERE r.org_id=NEW.org_id AND r.id=NEW.request_id AND NEW.operation='APPROVED' AND r.kind='CATALOG';
 INSERT INTO customer_grade(org_id,id,code,current_version) SELECT r.org_id,r.grade_id,r.code,1 FROM customer_grade_request r WHERE r.org_id=NEW.org_id AND r.id=NEW.request_id AND NEW.operation='APPROVED' AND r.kind='CATALOG' AND r.expected_version=0;
 UPDATE customer_grade SET current_version=NEW.result_version WHERE org_id=NEW.org_id AND NEW.operation='APPROVED' AND NEW.kind='CATALOG' AND NEW.expected_version>0 AND current_version=NEW.expected_version AND id=(SELECT grade_id FROM customer_grade_request WHERE org_id=NEW.org_id AND id=NEW.request_id);
 INSERT INTO project_customer_grade_version(org_id,project_id,customer_id,version,state,project_version,customer_version,link_version,grade_id,grade_version,valid_until_exclusive,approved_ms,approved_day,maker_id,reviewer_id,request_id,decision_id)
 SELECT r.org_id,r.project_id,r.customer_id,NEW.result_version,r.state,r.expected_project_version,r.expected_customer_version,r.expected_link_version,r.grade_id,r.expected_grade_version,r.valid_until_exclusive,NEW.decided_ms,NEW.decided_day,r.maker_id,NEW.reviewer_id,r.id,NEW.id FROM customer_grade_request r WHERE r.org_id=NEW.org_id AND r.id=NEW.request_id AND NEW.operation='APPROVED' AND r.kind='ASSIGNMENT';
 INSERT INTO project_customer_grade(org_id,project_id,customer_id,current_version) SELECT r.org_id,r.project_id,r.customer_id,1 FROM customer_grade_request r WHERE r.org_id=NEW.org_id AND r.id=NEW.request_id AND NEW.operation='APPROVED' AND r.kind='ASSIGNMENT' AND r.expected_version=0;
 UPDATE project_customer_grade SET current_version=NEW.result_version WHERE org_id=NEW.org_id AND NEW.kind='ASSIGNMENT' AND NEW.operation='APPROVED' AND NEW.expected_version>0 AND current_version=NEW.expected_version AND EXISTS(SELECT 1 FROM customer_grade_request r WHERE r.id=NEW.request_id AND r.org_id=project_customer_grade.org_id AND r.project_id=project_customer_grade.project_id AND r.customer_id=project_customer_grade.customer_id);
END;
CREATE TRIGGER cg_event_insert BEFORE INSERT ON customer_grade_event WHEN EXISTS(SELECT 1 FROM customer_grade_event z WHERE z.id=NEW.id) OR EXISTS(SELECT 1 FROM customer_grade_event z WHERE z.org_id=NEW.org_id AND z.request_id=NEW.request_id AND z.operation=NEW.operation) OR NOT EXISTS(SELECT 1 FROM customer_grade_request r WHERE r.org_id=NEW.org_id AND r.id=NEW.request_id AND r.kind=NEW.kind AND r.state=NEW.state AND r.expected_version=NEW.expected_version AND r.grade_id IS NEW.grade_id AND r.project_id IS NEW.project_id AND r.customer_id IS NEW.customer_id AND r.expected_project_version IS NEW.expected_project_version AND r.expected_customer_version IS NEW.expected_customer_version AND r.expected_link_version IS NEW.expected_link_version AND r.expected_grade_version IS NEW.expected_grade_version
 AND ((NEW.operation='REQUESTED' AND r.event_id=NEW.id AND r.maker_id=NEW.actor_id AND r.created_ms=NEW.occurred_ms AND r.created_day=NEW.occurred_day)
 OR (NEW.operation<>'REQUESTED' AND EXISTS(SELECT 1 FROM customer_grade_decision d WHERE d.org_id=r.org_id AND d.request_id=r.id AND d.id=NEW.decision_id AND d.operation=NEW.operation AND d.reviewer_id=NEW.actor_id AND d.event_id=NEW.id AND d.decided_ms=NEW.occurred_ms AND d.decided_day=NEW.occurred_day AND d.reason IS NEW.reason AND d.result_version IS NEW.result_version
 AND (d.operation='REJECTED' OR (r.kind='CATALOG' AND EXISTS(SELECT 1 FROM customer_grade h JOIN customer_grade_version v ON v.org_id=h.org_id AND v.grade_id=h.id AND v.version=h.current_version WHERE h.org_id=r.org_id AND h.id=r.grade_id AND v.request_id=r.id AND v.decision_id=d.id AND v.version=d.result_version)) OR (r.kind='ASSIGNMENT' AND EXISTS(SELECT 1 FROM project_customer_grade h JOIN project_customer_grade_version v ON v.org_id=h.org_id AND v.project_id=h.project_id AND v.customer_id=h.customer_id AND v.version=h.current_version WHERE h.org_id=r.org_id AND h.project_id=r.project_id AND h.customer_id=r.customer_id AND v.request_id=r.id AND v.decision_id=d.id AND v.version=d.result_version))))))) BEGIN SELECT RAISE(ABORT,'Invalid customer grade invariant'); END;
CREATE TRIGGER cg_command_insert BEFORE INSERT ON customer_grade_command WHEN EXISTS(SELECT 1 FROM customer_grade_command z WHERE z.org_id=NEW.org_id AND z.actor_id=NEW.actor_id AND z.operation=NEW.operation AND z.idem_key=NEW.idem_key) OR EXISTS(SELECT 1 FROM customer_grade_command z WHERE z.event_id=NEW.event_id) BEGIN SELECT RAISE(ABORT,'Invalid customer grade invariant'); END;
CREATE TRIGGER cg_0_no_update BEFORE UPDATE ON customer_grade_request WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid customer grade invariant'); END;
CREATE TRIGGER cg_0_no_delete BEFORE DELETE ON customer_grade_request WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid customer grade invariant'); END;
CREATE TRIGGER cg_1_no_update BEFORE UPDATE ON customer_grade_decision WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid customer grade invariant'); END;
CREATE TRIGGER cg_1_no_delete BEFORE DELETE ON customer_grade_decision WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid customer grade invariant'); END;
CREATE TRIGGER cg_2_no_delete BEFORE DELETE ON customer_grade WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid customer grade invariant'); END;
CREATE TRIGGER cg_3_no_update BEFORE UPDATE ON customer_grade_version WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid customer grade invariant'); END;
CREATE TRIGGER cg_3_no_delete BEFORE DELETE ON customer_grade_version WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid customer grade invariant'); END;
CREATE TRIGGER cg_4_no_delete BEFORE DELETE ON project_customer_grade WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid customer grade invariant'); END;
CREATE TRIGGER cg_5_no_update BEFORE UPDATE ON project_customer_grade_version WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid customer grade invariant'); END;
CREATE TRIGGER cg_5_no_delete BEFORE DELETE ON project_customer_grade_version WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid customer grade invariant'); END;
CREATE TRIGGER cg_6_no_update BEFORE UPDATE ON customer_grade_event WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid customer grade invariant'); END;
CREATE TRIGGER cg_6_no_delete BEFORE DELETE ON customer_grade_event WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid customer grade invariant'); END;
CREATE TRIGGER cg_7_no_update BEFORE UPDATE ON customer_grade_command WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid customer grade invariant'); END;
CREATE TRIGGER cg_7_no_delete BEFORE DELETE ON customer_grade_command WHEN TRUE BEGIN SELECT RAISE(ABORT,'Invalid customer grade invariant'); END;
COMMIT;
