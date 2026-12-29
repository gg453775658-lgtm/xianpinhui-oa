-- OA-013-B: immutable evidence identity, version, append-only review and exact original reference.

BEGIN;
CREATE UNIQUE INDEX attachment_owner_identity_idx ON attachment(org_id,project_id,id,uploader_id);
CREATE TABLE evidence_record (
 id TEXT PRIMARY KEY NOT NULL CHECK(id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 org_id TEXT NOT NULL, project_id TEXT NOT NULL, source_supplier_id TEXT NOT NULL,
 scope_kind TEXT NOT NULL CHECK(scope_kind IN ('SUPPLIER_SUBJECT','MANUFACTURER_SUBJECT','PRODUCTION_BATCH')),
 type TEXT NOT NULL CHECK(type IN ('BUSINESS_LICENSE','SC_LICENSE','INSPECTION_REPORT','CONFORMITY_CERTIFICATE')),
 manufacturer_id TEXT, sku_id TEXT, batch_no TEXT CHECK(batch_no IS NULL OR (length(batch_no) BETWEEN 1 AND 128 AND btrim(batch_no)=batch_no AND batch_no !~ '[[:cntrl:]]' AND strpos(batch_no,chr(1))=0 AND strpos(batch_no,chr(2))=0 AND strpos(batch_no,chr(3))=0 AND strpos(batch_no,chr(4))=0 AND strpos(batch_no,chr(5))=0 AND strpos(batch_no,chr(6))=0 AND strpos(batch_no,chr(7))=0 AND strpos(batch_no,chr(8))=0 AND strpos(batch_no,chr(9))=0 AND strpos(batch_no,chr(10))=0 AND strpos(batch_no,chr(11))=0 AND strpos(batch_no,chr(12))=0 AND strpos(batch_no,chr(13))=0 AND strpos(batch_no,chr(14))=0 AND strpos(batch_no,chr(15))=0 AND strpos(batch_no,chr(16))=0 AND strpos(batch_no,chr(17))=0 AND strpos(batch_no,chr(18))=0 AND strpos(batch_no,chr(19))=0 AND strpos(batch_no,chr(20))=0 AND strpos(batch_no,chr(21))=0 AND strpos(batch_no,chr(22))=0 AND strpos(batch_no,chr(23))=0 AND strpos(batch_no,chr(24))=0 AND strpos(batch_no,chr(25))=0 AND strpos(batch_no,chr(26))=0 AND strpos(batch_no,chr(27))=0 AND strpos(batch_no,chr(28))=0 AND strpos(batch_no,chr(29))=0 AND strpos(batch_no,chr(30))=0 AND strpos(batch_no,chr(31))=0 AND strpos(batch_no,chr(127))=0)),
 production_date TEXT CHECK(production_date IS NULL OR (production_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND production_date>='0001-01-01' AND production_date<='9999-12-31' AND to_char(production_date::date,'YYYY-MM-DD')=production_date)),
 initial_version BIGINT NOT NULL CHECK(initial_version=1),
 CHECK((scope_kind='SUPPLIER_SUBJECT' AND type='BUSINESS_LICENSE' AND manufacturer_id IS NULL AND sku_id IS NULL AND batch_no IS NULL AND production_date IS NULL)
 OR (scope_kind='MANUFACTURER_SUBJECT' AND type IN ('BUSINESS_LICENSE','SC_LICENSE') AND manufacturer_id IS NOT NULL AND sku_id IS NULL AND batch_no IS NULL AND production_date IS NULL)
 OR (scope_kind='PRODUCTION_BATCH' AND type IN ('INSPECTION_REPORT','CONFORMITY_CERTIFICATE') AND manufacturer_id IS NOT NULL AND sku_id IS NOT NULL AND batch_no IS NOT NULL AND production_date IS NOT NULL)),
 UNIQUE(org_id,project_id,id),
 FOREIGN KEY(org_id,project_id) REFERENCES project_profile(org_id,project_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(org_id,project_id,source_supplier_id) REFERENCES project_supplier(org_id,project_id,supplier_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(org_id,source_supplier_id,manufacturer_id) REFERENCES supplier_manufacturer(org_id,supplier_id,manufacturer_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(org_id,project_id,sku_id) REFERENCES project_sku(org_id,project_id,sku_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX evidence_supplier_identity_idx ON evidence_record(org_id,project_id,source_supplier_id,type) WHERE scope_kind='SUPPLIER_SUBJECT';
CREATE UNIQUE INDEX evidence_manufacturer_identity_idx ON evidence_record(org_id,project_id,source_supplier_id,manufacturer_id,type) WHERE scope_kind='MANUFACTURER_SUBJECT';
CREATE UNIQUE INDEX evidence_batch_identity_idx ON evidence_record(org_id,project_id,source_supplier_id,manufacturer_id,sku_id,batch_no,type) WHERE scope_kind='PRODUCTION_BATCH';
CREATE INDEX evidence_record_project_idx ON evidence_record(org_id,project_id,id);
CREATE INDEX evidence_batch_fact_idx ON evidence_record(org_id,project_id,manufacturer_id,sku_id,batch_no,production_date) WHERE scope_kind='PRODUCTION_BATCH';
CREATE TABLE evidence_version (
 org_id TEXT NOT NULL, project_id TEXT NOT NULL, record_id TEXT NOT NULL,
 version BIGINT NOT NULL CHECK(version>=1),
 maker_id TEXT NOT NULL, attachment_id TEXT NOT NULL,
 created_revision BIGINT NOT NULL CHECK(created_revision>=1),
 document_no TEXT NOT NULL CHECK(length(document_no) BETWEEN 1 AND 120 AND btrim(document_no)=document_no AND document_no !~ '[[:cntrl:]]' AND strpos(document_no,chr(1))=0 AND strpos(document_no,chr(2))=0 AND strpos(document_no,chr(3))=0 AND strpos(document_no,chr(4))=0 AND strpos(document_no,chr(5))=0 AND strpos(document_no,chr(6))=0 AND strpos(document_no,chr(7))=0 AND strpos(document_no,chr(8))=0 AND strpos(document_no,chr(9))=0 AND strpos(document_no,chr(10))=0 AND strpos(document_no,chr(11))=0 AND strpos(document_no,chr(12))=0 AND strpos(document_no,chr(13))=0 AND strpos(document_no,chr(14))=0 AND strpos(document_no,chr(15))=0 AND strpos(document_no,chr(16))=0 AND strpos(document_no,chr(17))=0 AND strpos(document_no,chr(18))=0 AND strpos(document_no,chr(19))=0 AND strpos(document_no,chr(20))=0 AND strpos(document_no,chr(21))=0 AND strpos(document_no,chr(22))=0 AND strpos(document_no,chr(23))=0 AND strpos(document_no,chr(24))=0 AND strpos(document_no,chr(25))=0 AND strpos(document_no,chr(26))=0 AND strpos(document_no,chr(27))=0 AND strpos(document_no,chr(28))=0 AND strpos(document_no,chr(29))=0 AND strpos(document_no,chr(30))=0 AND strpos(document_no,chr(31))=0 AND strpos(document_no,chr(127))=0),
 issuer TEXT NOT NULL CHECK(length(issuer) BETWEEN 1 AND 120 AND btrim(issuer)=issuer AND issuer !~ '[[:cntrl:]]' AND strpos(issuer,chr(1))=0 AND strpos(issuer,chr(2))=0 AND strpos(issuer,chr(3))=0 AND strpos(issuer,chr(4))=0 AND strpos(issuer,chr(5))=0 AND strpos(issuer,chr(6))=0 AND strpos(issuer,chr(7))=0 AND strpos(issuer,chr(8))=0 AND strpos(issuer,chr(9))=0 AND strpos(issuer,chr(10))=0 AND strpos(issuer,chr(11))=0 AND strpos(issuer,chr(12))=0 AND strpos(issuer,chr(13))=0 AND strpos(issuer,chr(14))=0 AND strpos(issuer,chr(15))=0 AND strpos(issuer,chr(16))=0 AND strpos(issuer,chr(17))=0 AND strpos(issuer,chr(18))=0 AND strpos(issuer,chr(19))=0 AND strpos(issuer,chr(20))=0 AND strpos(issuer,chr(21))=0 AND strpos(issuer,chr(22))=0 AND strpos(issuer,chr(23))=0 AND strpos(issuer,chr(24))=0 AND strpos(issuer,chr(25))=0 AND strpos(issuer,chr(26))=0 AND strpos(issuer,chr(27))=0 AND strpos(issuer,chr(28))=0 AND strpos(issuer,chr(29))=0 AND strpos(issuer,chr(30))=0 AND strpos(issuer,chr(31))=0 AND strpos(issuer,chr(127))=0),
 issued_on TEXT CHECK(issued_on IS NULL OR (issued_on ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND issued_on>='0001-01-01' AND issued_on<='9999-12-31' AND to_char(issued_on::date,'YYYY-MM-DD')=issued_on)),
 valid_from TEXT CHECK(valid_from IS NULL OR (valid_from ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND valid_from>='0001-01-01' AND valid_from<='9999-12-31' AND to_char(valid_from::date,'YYYY-MM-DD')=valid_from)),
 end_date TEXT CHECK(end_date IS NULL OR (end_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND end_date>='0001-01-01' AND end_date<='9999-12-31' AND to_char(end_date::date,'YYYY-MM-DD')=end_date)),
 end_boundary TEXT CHECK(end_boundary IS NULL OR end_boundary IN ('INCLUSIVE_DATE','EXCLUSIVE_DATE')),
 end_exclusive TEXT CHECK(end_exclusive IS NULL OR (end_exclusive ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND end_exclusive>='0001-01-01' AND end_exclusive<='9999-12-31' AND to_char(end_exclusive::date,'YYYY-MM-DD')=end_exclusive)),
 applicable_scope TEXT NOT NULL CHECK(length(applicable_scope) BETWEEN 1 AND 500 AND btrim(applicable_scope)=applicable_scope AND applicable_scope !~ '[[:cntrl:]]' AND strpos(applicable_scope,chr(1))=0 AND strpos(applicable_scope,chr(2))=0 AND strpos(applicable_scope,chr(3))=0 AND strpos(applicable_scope,chr(4))=0 AND strpos(applicable_scope,chr(5))=0 AND strpos(applicable_scope,chr(6))=0 AND strpos(applicable_scope,chr(7))=0 AND strpos(applicable_scope,chr(8))=0 AND strpos(applicable_scope,chr(9))=0 AND strpos(applicable_scope,chr(10))=0 AND strpos(applicable_scope,chr(11))=0 AND strpos(applicable_scope,chr(12))=0 AND strpos(applicable_scope,chr(13))=0 AND strpos(applicable_scope,chr(14))=0 AND strpos(applicable_scope,chr(15))=0 AND strpos(applicable_scope,chr(16))=0 AND strpos(applicable_scope,chr(17))=0 AND strpos(applicable_scope,chr(18))=0 AND strpos(applicable_scope,chr(19))=0 AND strpos(applicable_scope,chr(20))=0 AND strpos(applicable_scope,chr(21))=0 AND strpos(applicable_scope,chr(22))=0 AND strpos(applicable_scope,chr(23))=0 AND strpos(applicable_scope,chr(24))=0 AND strpos(applicable_scope,chr(25))=0 AND strpos(applicable_scope,chr(26))=0 AND strpos(applicable_scope,chr(27))=0 AND strpos(applicable_scope,chr(28))=0 AND strpos(applicable_scope,chr(29))=0 AND strpos(applicable_scope,chr(30))=0 AND strpos(applicable_scope,chr(31))=0 AND strpos(applicable_scope,chr(127))=0),
 CHECK(((end_date IS NULL OR end_boundary IS NULL) AND end_exclusive IS NULL) OR
 (end_date IS NOT NULL AND end_boundary IS NOT NULL AND end_exclusive IS NOT NULL AND
  ((end_boundary='EXCLUSIVE_DATE' AND end_exclusive=end_date) OR
   (end_boundary='INCLUSIVE_DATE' AND end_date<'9999-12-31' AND COALESCE(end_exclusive=(CASE WHEN end_date<'9999-12-31' THEN to_char(end_date::date+1,'YYYY-MM-DD') ELSE NULL END),false))))),
 CHECK(valid_from IS NULL OR end_exclusive IS NULL OR valid_from<end_exclusive),
 PRIMARY KEY(org_id,project_id,record_id,version),
 UNIQUE(org_id,project_id,record_id,version,attachment_id),
 FOREIGN KEY(org_id,project_id,record_id) REFERENCES evidence_record(org_id,project_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(org_id,project_id,attachment_id,maker_id) REFERENCES attachment(org_id,project_id,id,uploader_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX evidence_version_attachment_idx ON evidence_version(org_id,project_id,attachment_id);
CREATE TABLE evidence_event (
 org_id TEXT NOT NULL, project_id TEXT NOT NULL, record_id TEXT NOT NULL,
 version BIGINT NOT NULL CHECK(version>=1),
 revision BIGINT NOT NULL CHECK(revision>=1),
 actor_id TEXT NOT NULL, request_id TEXT NOT NULL UNIQUE CHECK(request_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 operation TEXT NOT NULL CHECK(operation IN ('VERSION_CREATED','SUBMITTED','APPROVED','REJECTED','REVOKED')),
 before_state TEXT NOT NULL, after_state TEXT NOT NULL,
 reason TEXT,
 occurred_ms BIGINT NOT NULL CHECK(occurred_ms BETWEEN 0 AND 8640000000000000),
 CHECK((operation='VERSION_CREATED' AND before_state='NONE' AND after_state='DRAFT' AND reason IS NULL)
 OR (operation='SUBMITTED' AND before_state='DRAFT' AND after_state='SUBMITTED' AND reason IS NULL)
 OR (operation='APPROVED' AND before_state='SUBMITTED' AND after_state='APPROVED' AND reason IS NULL)
 OR (operation='REJECTED' AND before_state='SUBMITTED' AND after_state='REJECTED' AND reason IS NOT NULL AND reason IN ('WRONG_SCOPE','MISSING_INFORMATION','DOCUMENT_INVALID','ATTACHMENT_UNREADABLE'))
 OR (operation='REVOKED' AND before_state='APPROVED' AND after_state='REVOKED' AND reason IS NOT NULL AND reason IN ('DOCUMENT_WITHDRAWN','SCOPE_CORRECTION','INTEGRITY_CONCERN','INVALIDATED'))),
 PRIMARY KEY(org_id,project_id,record_id,revision),
 UNIQUE(org_id,project_id,record_id,version,revision),
 UNIQUE(org_id,project_id,actor_id,operation,record_id,version,revision),
 FOREIGN KEY(org_id,project_id,record_id,version) REFERENCES evidence_version(org_id,project_id,record_id,version) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX evidence_event_version_revision_idx ON evidence_event(org_id,project_id,record_id,version,revision);
CREATE TABLE evidence_command (
 org_id TEXT NOT NULL, project_id TEXT NOT NULL, actor_id TEXT NOT NULL, operation TEXT NOT NULL,
 idem_key TEXT NOT NULL CHECK(idem_key ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$'), request_hash TEXT NOT NULL CHECK(request_hash ~ '^[0-9a-f]{64}$'),
 record_id TEXT NOT NULL, version BIGINT NOT NULL, revision BIGINT NOT NULL,
 PRIMARY KEY(org_id,actor_id,operation,idem_key),
 UNIQUE(org_id,project_id,record_id,revision),
 FOREIGN KEY(org_id,project_id,actor_id,operation,record_id,version,revision) REFERENCES evidence_event(org_id,project_id,actor_id,operation,record_id,version,revision) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE TABLE evidence_download_audit (
 id TEXT PRIMARY KEY NOT NULL CHECK(id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 org_id TEXT NOT NULL, project_id TEXT NOT NULL, record_id TEXT NOT NULL,
 version BIGINT NOT NULL CHECK(version>=1), attachment_id TEXT NOT NULL, actor_id TEXT NOT NULL,
 request_id TEXT NOT NULL UNIQUE CHECK(request_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 result TEXT NOT NULL CHECK(result='VERIFIED'),
 occurred_ms BIGINT NOT NULL CHECK(occurred_ms BETWEEN 0 AND 8640000000000000),
 FOREIGN KEY(org_id,project_id,record_id,version,attachment_id) REFERENCES evidence_version(org_id,project_id,record_id,version,attachment_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX evidence_download_audit_record_idx ON evidence_download_audit(org_id,project_id,record_id,version,id);

ALTER TABLE evidence_record ADD CONSTRAINT evidence_record_initial_fk FOREIGN KEY(org_id,project_id,id,initial_version) REFERENCES evidence_version(org_id,project_id,record_id,version) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE evidence_version ADD CONSTRAINT evidence_version_created_fk FOREIGN KEY(org_id,project_id,record_id,version,created_revision) REFERENCES evidence_event(org_id,project_id,record_id,version,revision) DEFERRABLE INITIALLY DEFERRED;
DROP TRIGGER guard_permission_catalog ON permission;
DROP TRIGGER guard_role_permission_catalog ON role_permission;
INSERT INTO permission(code) VALUES ('evidence.record.read');
INSERT INTO role_permission(role_code,permission_code) VALUES ('OWNER','evidence.record.read'),('PURCHASER','evidence.record.read'),('ADMIN','evidence.record.read');
CREATE TRIGGER guard_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();
CREATE TRIGGER guard_role_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON role_permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();
UPDATE app_user SET auth_version=auth_version+1 WHERE EXISTS(SELECT 1 FROM user_role ur WHERE ur.org_id=app_user.org_id AND ur.user_id=app_user.id AND ur.role_code IN ('OWNER','PURCHASER','ADMIN'));

CREATE FUNCTION guard_evidence_record_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 -- Serialize within the actual project, never probe another project's report existence.
 IF NEW.scope_kind='PRODUCTION_BATCH' THEN PERFORM 1 FROM project_profile p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id FOR UPDATE; END IF;
 IF NOT (EXISTS(SELECT 1 FROM project_profile p JOIN project_supplier l ON l.org_id=p.org_id AND l.project_id=p.project_id JOIN supplier s ON s.org_id=l.org_id AND s.id=l.supplier_id WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.status='ACTIVE' AND p.kind IN ('BUSINESS','COMMON_POOL') AND l.supplier_id=NEW.source_supplier_id AND l.status='ACTIVE' AND s.status='ACTIVE')
 AND (NEW.manufacturer_id IS NULL OR EXISTS(SELECT 1 FROM supplier_manufacturer l JOIN manufacturer m ON m.org_id=l.org_id AND m.id=l.manufacturer_id WHERE l.org_id=NEW.org_id AND l.supplier_id=NEW.source_supplier_id AND l.manufacturer_id=NEW.manufacturer_id AND l.status='ACTIVE' AND m.status='ACTIVE'))
 AND (NEW.sku_id IS NULL OR EXISTS(SELECT 1 FROM project_sku l JOIN sku k ON k.org_id=l.org_id AND k.id=l.sku_id WHERE l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.sku_id=NEW.sku_id AND l.status='ACTIVE' AND k.status='ACTIVE'))) OR (NEW.scope_kind='PRODUCTION_BATCH' AND EXISTS(SELECT 1 FROM evidence_record r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.scope_kind='PRODUCTION_BATCH' AND r.manufacturer_id=NEW.manufacturer_id AND r.sku_id=NEW.sku_id AND r.batch_no=NEW.batch_no AND r.production_date<>NEW.production_date)) THEN RAISE EXCEPTION 'Invalid evidence record scope or production date conflict'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER guard_evidence_record_insert BEFORE INSERT ON evidence_record FOR EACH ROW EXECUTE FUNCTION guard_evidence_record_insert();
CREATE FUNCTION guard_evidence_version_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 PERFORM 1 FROM evidence_record r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.id=NEW.record_id FOR UPDATE;
 IF NEW.version<>(SELECT COALESCE(MAX(v.version),0) FROM evidence_version v WHERE v.org_id=NEW.org_id AND v.project_id=NEW.project_id AND v.record_id=NEW.record_id)+1 OR NEW.created_revision<>(SELECT COALESCE(MAX(e.revision),0) FROM evidence_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.record_id=NEW.record_id)+1 OR NOT (EXISTS(SELECT 1 FROM evidence_record r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.id=NEW.record_id AND (EXISTS(SELECT 1 FROM project_profile p JOIN project_supplier l ON l.org_id=p.org_id AND l.project_id=p.project_id JOIN supplier s ON s.org_id=l.org_id AND s.id=l.supplier_id WHERE p.org_id=r.org_id AND p.project_id=r.project_id AND p.status='ACTIVE' AND p.kind IN ('BUSINESS','COMMON_POOL') AND l.supplier_id=r.source_supplier_id AND l.status='ACTIVE' AND s.status='ACTIVE')
 AND (r.manufacturer_id IS NULL OR EXISTS(SELECT 1 FROM supplier_manufacturer l JOIN manufacturer m ON m.org_id=l.org_id AND m.id=l.manufacturer_id WHERE l.org_id=r.org_id AND l.supplier_id=r.source_supplier_id AND l.manufacturer_id=r.manufacturer_id AND l.status='ACTIVE' AND m.status='ACTIVE'))
 AND (r.sku_id IS NULL OR EXISTS(SELECT 1 FROM project_sku l JOIN sku k ON k.org_id=l.org_id AND k.id=l.sku_id WHERE l.org_id=r.org_id AND l.project_id=r.project_id AND l.sku_id=r.sku_id AND l.status='ACTIVE' AND k.status='ACTIVE'))))) OR NOT (EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='PURCHASER' JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='evidence.write' JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id WHERE u.org_id=NEW.org_id AND u.id=NEW.maker_id AND u.enabled=1))
 OR (NEW.version>1 AND (COALESCE((SELECT e.after_state FROM evidence_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.record_id=NEW.record_id AND e.version=(SELECT COALESCE(MAX(v.version),0) FROM evidence_version v WHERE v.org_id=NEW.org_id AND v.project_id=NEW.project_id AND v.record_id=NEW.record_id) ORDER BY e.revision DESC LIMIT 1),'NONE') IN ('NONE','SUBMITTED') OR ((SELECT e.after_state FROM evidence_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.record_id=NEW.record_id AND e.version=(SELECT COALESCE(MAX(v.version),0) FROM evidence_version v WHERE v.org_id=NEW.org_id AND v.project_id=NEW.project_id AND v.record_id=NEW.record_id) ORDER BY e.revision DESC LIMIT 1)='DRAFT' AND (SELECT v.maker_id FROM evidence_version v WHERE v.org_id=NEW.org_id AND v.project_id=NEW.project_id AND v.record_id=NEW.record_id ORDER BY v.version DESC LIMIT 1)<>NEW.maker_id)))
 OR EXISTS(SELECT 1 FROM evidence_record r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.id=NEW.record_id AND r.production_date IS NOT NULL AND NEW.issued_on IS NOT NULL AND r.production_date>NEW.issued_on) THEN RAISE EXCEPTION 'Invalid evidence version or maker'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER guard_evidence_version_insert BEFORE INSERT ON evidence_version FOR EACH ROW EXECUTE FUNCTION guard_evidence_version_insert();
CREATE FUNCTION guard_evidence_event_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 PERFORM 1 FROM evidence_record r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.id=NEW.record_id FOR UPDATE;
 IF NEW.revision<>(SELECT COALESCE(MAX(e.revision),0) FROM evidence_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.record_id=NEW.record_id)+1 OR NOT EXISTS(SELECT 1 FROM evidence_version v WHERE v.org_id=NEW.org_id AND v.project_id=NEW.project_id AND v.record_id=NEW.record_id AND v.version=NEW.version)
 OR (NEW.operation='VERSION_CREATED' AND (COALESCE((SELECT e.after_state FROM evidence_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.record_id=NEW.record_id AND e.version=NEW.version ORDER BY e.revision DESC LIMIT 1),'NONE')<>'NONE' OR NEW.version<>(SELECT COALESCE(MAX(v.version),0) FROM evidence_version v WHERE v.org_id=NEW.org_id AND v.project_id=NEW.project_id AND v.record_id=NEW.record_id) OR NOT EXISTS(SELECT 1 FROM evidence_version v WHERE v.org_id=NEW.org_id AND v.project_id=NEW.project_id AND v.record_id=NEW.record_id AND v.version=NEW.version AND v.created_revision=NEW.revision AND v.maker_id=NEW.actor_id) OR NOT (EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='PURCHASER' JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='evidence.write' JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id WHERE u.org_id=NEW.org_id AND u.id=NEW.actor_id AND u.enabled=1)) OR NOT (EXISTS(SELECT 1 FROM evidence_record r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.id=NEW.record_id AND (EXISTS(SELECT 1 FROM project_profile p JOIN project_supplier l ON l.org_id=p.org_id AND l.project_id=p.project_id JOIN supplier s ON s.org_id=l.org_id AND s.id=l.supplier_id WHERE p.org_id=r.org_id AND p.project_id=r.project_id AND p.status='ACTIVE' AND p.kind IN ('BUSINESS','COMMON_POOL') AND l.supplier_id=r.source_supplier_id AND l.status='ACTIVE' AND s.status='ACTIVE')
 AND (r.manufacturer_id IS NULL OR EXISTS(SELECT 1 FROM supplier_manufacturer l JOIN manufacturer m ON m.org_id=l.org_id AND m.id=l.manufacturer_id WHERE l.org_id=r.org_id AND l.supplier_id=r.source_supplier_id AND l.manufacturer_id=r.manufacturer_id AND l.status='ACTIVE' AND m.status='ACTIVE'))
 AND (r.sku_id IS NULL OR EXISTS(SELECT 1 FROM project_sku l JOIN sku k ON k.org_id=l.org_id AND k.id=l.sku_id WHERE l.org_id=r.org_id AND l.project_id=r.project_id AND l.sku_id=r.sku_id AND l.status='ACTIVE' AND k.status='ACTIVE')))))))
 OR (NEW.operation<>'VERSION_CREATED' AND COALESCE((SELECT e.after_state FROM evidence_event e WHERE e.org_id=NEW.org_id AND e.project_id=NEW.project_id AND e.record_id=NEW.record_id AND e.version=NEW.version ORDER BY e.revision DESC LIMIT 1),'NONE')<>NEW.before_state)
 OR (NEW.operation='SUBMITTED' AND (NEW.version<>(SELECT COALESCE(MAX(v.version),0) FROM evidence_version v WHERE v.org_id=NEW.org_id AND v.project_id=NEW.project_id AND v.record_id=NEW.record_id) OR NEW.actor_id<>(SELECT v.maker_id FROM evidence_version v WHERE v.org_id=NEW.org_id AND v.project_id=NEW.project_id AND v.record_id=NEW.record_id AND v.version=NEW.version) OR NOT (EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='PURCHASER' JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='evidence.write' JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id WHERE u.org_id=NEW.org_id AND u.id=NEW.actor_id AND u.enabled=1)) OR NOT (EXISTS(SELECT 1 FROM evidence_record r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.id=NEW.record_id AND (EXISTS(SELECT 1 FROM project_profile p JOIN project_supplier l ON l.org_id=p.org_id AND l.project_id=p.project_id JOIN supplier s ON s.org_id=l.org_id AND s.id=l.supplier_id WHERE p.org_id=r.org_id AND p.project_id=r.project_id AND p.status='ACTIVE' AND p.kind IN ('BUSINESS','COMMON_POOL') AND l.supplier_id=r.source_supplier_id AND l.status='ACTIVE' AND s.status='ACTIVE')
 AND (r.manufacturer_id IS NULL OR EXISTS(SELECT 1 FROM supplier_manufacturer l JOIN manufacturer m ON m.org_id=l.org_id AND m.id=l.manufacturer_id WHERE l.org_id=r.org_id AND l.supplier_id=r.source_supplier_id AND l.manufacturer_id=r.manufacturer_id AND l.status='ACTIVE' AND m.status='ACTIVE'))
 AND (r.sku_id IS NULL OR EXISTS(SELECT 1 FROM project_sku l JOIN sku k ON k.org_id=l.org_id AND k.id=l.sku_id WHERE l.org_id=r.org_id AND l.project_id=r.project_id AND l.sku_id=r.sku_id AND l.status='ACTIVE' AND k.status='ACTIVE'))))) OR NOT (EXISTS(SELECT 1 FROM evidence_version v WHERE v.org_id=NEW.org_id AND v.project_id=NEW.project_id AND v.record_id=NEW.record_id AND v.version=NEW.version AND v.issued_on IS NOT NULL AND v.valid_from IS NOT NULL AND v.end_exclusive IS NOT NULL))))
 OR (NEW.operation IN ('APPROVED','REJECTED','REVOKED') AND (NEW.actor_id=(SELECT v.maker_id FROM evidence_version v WHERE v.org_id=NEW.org_id AND v.project_id=NEW.project_id AND v.record_id=NEW.record_id AND v.version=NEW.version) OR NOT (EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='ADMIN' JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='evidence.review' JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id WHERE u.org_id=NEW.org_id AND u.id=NEW.actor_id AND u.enabled=1))))
 OR (NEW.operation IN ('APPROVED','REJECTED') AND NEW.version<>(SELECT COALESCE(MAX(v.version),0) FROM evidence_version v WHERE v.org_id=NEW.org_id AND v.project_id=NEW.project_id AND v.record_id=NEW.record_id))
 OR (NEW.operation='APPROVED' AND (NOT (EXISTS(SELECT 1 FROM evidence_record r WHERE r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND r.id=NEW.record_id AND (EXISTS(SELECT 1 FROM project_profile p JOIN project_supplier l ON l.org_id=p.org_id AND l.project_id=p.project_id JOIN supplier s ON s.org_id=l.org_id AND s.id=l.supplier_id WHERE p.org_id=r.org_id AND p.project_id=r.project_id AND p.status='ACTIVE' AND p.kind IN ('BUSINESS','COMMON_POOL') AND l.supplier_id=r.source_supplier_id AND l.status='ACTIVE' AND s.status='ACTIVE')
 AND (r.manufacturer_id IS NULL OR EXISTS(SELECT 1 FROM supplier_manufacturer l JOIN manufacturer m ON m.org_id=l.org_id AND m.id=l.manufacturer_id WHERE l.org_id=r.org_id AND l.supplier_id=r.source_supplier_id AND l.manufacturer_id=r.manufacturer_id AND l.status='ACTIVE' AND m.status='ACTIVE'))
 AND (r.sku_id IS NULL OR EXISTS(SELECT 1 FROM project_sku l JOIN sku k ON k.org_id=l.org_id AND k.id=l.sku_id WHERE l.org_id=r.org_id AND l.project_id=r.project_id AND l.sku_id=r.sku_id AND l.status='ACTIVE' AND k.status='ACTIVE'))))) OR NOT (EXISTS(SELECT 1 FROM evidence_version v WHERE v.org_id=NEW.org_id AND v.project_id=NEW.project_id AND v.record_id=NEW.record_id AND v.version=NEW.version AND v.issued_on IS NOT NULL AND v.valid_from IS NOT NULL AND v.end_exclusive IS NOT NULL)) OR NOT (EXISTS(SELECT 1 FROM app_user u JOIN user_role ur ON ur.org_id=u.org_id AND ur.user_id=u.id AND ur.role_code='PURCHASER' JOIN role_permission rp ON rp.role_code=ur.role_code AND rp.permission_code='evidence.write' JOIN project_member pm ON pm.org_id=ur.org_id AND pm.user_id=ur.user_id AND pm.role_code=ur.role_code AND pm.project_id=NEW.project_id WHERE u.org_id=NEW.org_id AND u.id=(SELECT v.maker_id FROM evidence_version v WHERE v.org_id=NEW.org_id AND v.project_id=NEW.project_id AND v.record_id=NEW.record_id AND v.version=NEW.version) AND u.enabled=1)))) THEN RAISE EXCEPTION 'Invalid evidence review transition'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER guard_evidence_event_insert BEFORE INSERT ON evidence_event FOR EACH ROW EXECUTE FUNCTION guard_evidence_event_insert();
CREATE TRIGGER guard_evidence_record_mutation BEFORE UPDATE OR DELETE ON evidence_record FOR EACH ROW EXECUTE FUNCTION reject_master_mutation();
CREATE TRIGGER guard_evidence_version_mutation BEFORE UPDATE OR DELETE ON evidence_version FOR EACH ROW EXECUTE FUNCTION reject_master_mutation();
CREATE TRIGGER guard_evidence_event_mutation BEFORE UPDATE OR DELETE ON evidence_event FOR EACH ROW EXECUTE FUNCTION reject_master_mutation();
CREATE TRIGGER guard_evidence_command_mutation BEFORE UPDATE OR DELETE ON evidence_command FOR EACH ROW EXECUTE FUNCTION reject_master_mutation();
CREATE TRIGGER guard_evidence_download_audit_mutation BEFORE UPDATE OR DELETE ON evidence_download_audit FOR EACH ROW EXECUTE FUNCTION reject_master_mutation();
COMMIT;
