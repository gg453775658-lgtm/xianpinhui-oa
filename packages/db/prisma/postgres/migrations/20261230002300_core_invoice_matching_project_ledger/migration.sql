BEGIN;
-- Paper invoice register, match and reverse. No journal/cash postings or tax-control integration.
CREATE TABLE invoice_record_request (
 id TEXT NOT NULL CHECK(id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') PRIMARY KEY,request_version BIGINT NOT NULL DEFAULT 1 CHECK(request_version=1),org_id TEXT NOT NULL CHECK(org_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),party_id TEXT NOT NULL CHECK(party_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),issuer_id TEXT NOT NULL CHECK(issuer_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),recipient_id TEXT NOT NULL CHECK(recipient_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 direction TEXT NOT NULL CHECK(direction IN ('PURCHASE','SALES')),paper_kind TEXT NOT NULL CHECK(paper_kind IN ('BLUE','RED')),
 invoice_type TEXT NOT NULL CHECK(invoice_type IN ('PAPER_ORDINARY','PAPER_SPECIAL','ELECTRONIC_ORDINARY','ELECTRONIC_SPECIAL')),
 invoice_number TEXT NOT NULL CHECK(length(invoice_number) BETWEEN 1 AND 32 AND invoice_number ~ '^[0-9]*$'),invoice_code TEXT NOT NULL CHECK(length(invoice_code) BETWEEN 0 AND 32 AND invoice_code ~ '^[0-9]*$'),issue_date TEXT NOT NULL CHECK(issue_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND to_char(issue_date::date,'YYYY-MM-DD')=issue_date),
 red_invoice_ref TEXT REFERENCES invoice_record_request(id),maker_id TEXT NOT NULL CHECK(maker_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),created_ms BIGINT NOT NULL CHECK(created_ms BETWEEN 946656000000 AND 253402185599999),trace TEXT NOT NULL CHECK(trace ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') UNIQUE,
 line_count BIGINT NOT NULL CHECK(line_count BETWEEN 1 AND 200),gross_cents BIGINT NOT NULL CHECK(gross_cents BETWEEN 1 AND 9223372036854775807),net_cents BIGINT NOT NULL CHECK(net_cents BETWEEN 0 AND 9223372036854775807),tax_cents BIGINT NOT NULL CHECK(tax_cents BETWEEN 0 AND 9223372036854775807),
 CHECK(net_cents=gross_cents-tax_cents AND tax_cents<=gross_cents),CHECK((paper_kind='RED' AND red_invoice_ref IS NOT NULL) OR (paper_kind='BLUE' AND red_invoice_ref IS NULL)),
 CHECK((direction='SALES' AND issuer_id=org_id AND recipient_id=party_id) OR (direction='PURCHASE' AND recipient_id=org_id AND issuer_id=party_id)),
 UNIQUE(org_id,id),FOREIGN KEY(org_id) REFERENCES organization(id),FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id)
);
CREATE TABLE invoice_record_line (
 id TEXT NOT NULL CHECK(id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') PRIMARY KEY,org_id TEXT NOT NULL CHECK(org_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),project_id TEXT NOT NULL CHECK(project_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),position BIGINT NOT NULL CHECK(position BETWEEN 1 AND 200),
 tax_rate_bps BIGINT NOT NULL CHECK(tax_rate_bps BETWEEN 0 AND 10000),gross_cents BIGINT NOT NULL CHECK(gross_cents BETWEEN 1 AND 9223372036854775807),net_cents BIGINT NOT NULL CHECK(net_cents BETWEEN 0 AND 9223372036854775807),tax_cents BIGINT NOT NULL CHECK(tax_cents BETWEEN 0 AND 9223372036854775807),red_of_line_id TEXT REFERENCES invoice_record_line(id),
 CHECK(net_cents=gross_cents-tax_cents AND tax_cents<=gross_cents),CHECK(tax_rate_bps<>0 OR tax_cents=0),UNIQUE(request_id,position),UNIQUE(org_id,project_id,id),FOREIGN KEY(org_id,request_id) REFERENCES invoice_record_request(org_id,id),
 FOREIGN KEY(org_id,project_id) REFERENCES project_profile(org_id,project_id)
);
CREATE TABLE invoice_record (
 request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') PRIMARY KEY,org_id TEXT NOT NULL CHECK(org_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),issuer_id TEXT NOT NULL CHECK(issuer_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),invoice_type TEXT NOT NULL,invoice_number TEXT NOT NULL,invoice_code TEXT NOT NULL,
 poster_id TEXT NOT NULL CHECK(poster_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),posted_ms BIGINT NOT NULL CHECK(posted_ms BETWEEN 946656000000 AND 253402185599999),book_day TEXT NOT NULL CHECK(book_day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND to_char(book_day::date,'YYYY-MM-DD')=book_day),trace TEXT NOT NULL CHECK(trace ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') UNIQUE,
 UNIQUE(org_id,issuer_id,invoice_type,invoice_number,invoice_code),FOREIGN KEY(org_id,request_id) REFERENCES invoice_record_request(org_id,id),
 FOREIGN KEY(org_id,poster_id) REFERENCES app_user(org_id,id)
);
CREATE INDEX i23_invoice_lines_scope ON invoice_record_line(org_id,project_id,id);
CREATE INDEX i23_invoice_red_lines ON invoice_record_line(red_of_line_id);
CREATE TABLE invoice_match_request (
 id TEXT NOT NULL CHECK(id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') PRIMARY KEY,request_version BIGINT NOT NULL DEFAULT 1 CHECK(request_version=1),org_id TEXT NOT NULL CHECK(org_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),project_id TEXT NOT NULL CHECK(project_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),maker_id TEXT NOT NULL CHECK(maker_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),kind TEXT NOT NULL CHECK(kind IN ('MATCH','REVERSE')),line_count BIGINT NOT NULL CHECK(line_count BETWEEN 1 AND 200),
 created_ms BIGINT NOT NULL CHECK(created_ms BETWEEN 946656000000 AND 253402185599999),trace TEXT NOT NULL CHECK(trace ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') UNIQUE,UNIQUE(org_id,id),UNIQUE(org_id,project_id,id),
 FOREIGN KEY(org_id,project_id) REFERENCES project_profile(org_id,project_id),FOREIGN KEY(org_id,maker_id) REFERENCES app_user(org_id,id)
);
CREATE TABLE invoice_match_line (
 id TEXT NOT NULL CHECK(id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') PRIMARY KEY,org_id TEXT NOT NULL CHECK(org_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),project_id TEXT NOT NULL CHECK(project_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),position BIGINT NOT NULL CHECK(position BETWEEN 1 AND 200),
 invoice_line_id TEXT NOT NULL CHECK(invoice_line_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),item_kind TEXT NOT NULL CHECK(item_kind IN ('AR','AP')),ar_id TEXT REFERENCES receivable_open_item(id),ap_id TEXT REFERENCES open_item(id),
 expected_source_version BIGINT NOT NULL CHECK(expected_source_version BETWEEN 0 AND 9223372036854775807),gross_cents BIGINT NOT NULL CHECK(gross_cents BETWEEN 1 AND 9223372036854775807),net_cents BIGINT NOT NULL CHECK(net_cents BETWEEN 0 AND 9223372036854775807),tax_cents BIGINT NOT NULL CHECK(tax_cents BETWEEN 0 AND 9223372036854775807),reversal_of_line_id TEXT REFERENCES invoice_match_line(id),
 CHECK(net_cents=gross_cents-tax_cents AND tax_cents<=gross_cents),CHECK((item_kind='AR' AND ar_id IS NOT NULL AND ap_id IS NULL) OR (item_kind='AP' AND ap_id IS NOT NULL AND ar_id IS NULL)),
 UNIQUE(request_id,position),UNIQUE(org_id,project_id,id),FOREIGN KEY(org_id,project_id,request_id) REFERENCES invoice_match_request(org_id,project_id,id),
 FOREIGN KEY(org_id,project_id,invoice_line_id) REFERENCES invoice_record_line(org_id,project_id,id)
);
CREATE INDEX i23_match_line_ar ON invoice_match_line(ar_id);
CREATE INDEX i23_match_line_ap ON invoice_match_line(ap_id);
CREATE INDEX i23_match_line_ticket ON invoice_match_line(invoice_line_id);
CREATE INDEX i23_match_line_reversal ON invoice_match_line(reversal_of_line_id);
CREATE TABLE invoice_match_posting (
 request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') PRIMARY KEY,org_id TEXT NOT NULL CHECK(org_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),project_id TEXT NOT NULL CHECK(project_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),poster_id TEXT NOT NULL CHECK(poster_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),posted_ms BIGINT NOT NULL CHECK(posted_ms BETWEEN 946656000000 AND 253402185599999),book_day TEXT NOT NULL CHECK(book_day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND to_char(book_day::date,'YYYY-MM-DD')=book_day),trace TEXT NOT NULL CHECK(trace ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') UNIQUE,
 FOREIGN KEY(org_id,project_id,request_id) REFERENCES invoice_match_request(org_id,project_id,id),FOREIGN KEY(org_id,poster_id) REFERENCES app_user(org_id,id)
);
CREATE TABLE invoice_match_post_line (
 line_id TEXT NOT NULL CHECK(line_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') PRIMARY KEY,org_id TEXT NOT NULL CHECK(org_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),project_id TEXT NOT NULL CHECK(project_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 FOREIGN KEY(org_id,project_id,line_id) REFERENCES invoice_match_line(org_id,project_id,id),
 FOREIGN KEY(org_id,project_id,request_id) REFERENCES invoice_match_request(org_id,project_id,id),
 FOREIGN KEY(request_id) REFERENCES invoice_match_posting(request_id) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE invoice_match_reversal (
 line_id TEXT NOT NULL CHECK(line_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') PRIMARY KEY,org_id TEXT NOT NULL CHECK(org_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),project_id TEXT NOT NULL CHECK(project_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),original_line_id TEXT NOT NULL CHECK(original_line_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 FOREIGN KEY(org_id,project_id,line_id) REFERENCES invoice_match_line(org_id,project_id,id),
 FOREIGN KEY(org_id,project_id,original_line_id) REFERENCES invoice_match_line(org_id,project_id,id),
 FOREIGN KEY(org_id,project_id,request_id) REFERENCES invoice_match_request(org_id,project_id,id),
 FOREIGN KEY(request_id) REFERENCES invoice_match_posting(request_id) DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX i23_reversal_origin ON invoice_match_reversal(original_line_id);

CREATE TABLE invoice_record_event (
 request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),version BIGINT NOT NULL CHECK(version BETWEEN 1 AND 3),actor_id TEXT NOT NULL CHECK(actor_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 operation TEXT NOT NULL CHECK(operation IN ('REQUESTED','APPROVED','REJECTED','CANCELLED','VOIDED','POSTED')),occurred_ms BIGINT NOT NULL CHECK(occurred_ms BETWEEN 946656000000 AND 253402185599999),business_day TEXT NOT NULL CHECK(business_day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND to_char(business_day::date,'YYYY-MM-DD')=business_day),trace TEXT NOT NULL CHECK(trace ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') UNIQUE,
 manual_reviewed BIGINT NOT NULL CHECK(manual_reviewed IN (0,1)),posted_record_ref TEXT, reason TEXT CHECK(reason IS NULL OR reason IN ('PAPER_DISAGREEMENT','STALE_SOURCE','NOT_NEEDED','OTHER_REVIEW')),
 PRIMARY KEY(request_id,version),FOREIGN KEY(request_id) REFERENCES invoice_record_request(id), CHECK((operation='POSTED' AND posted_record_ref IS NOT NULL AND posted_record_ref=request_id) OR (operation<>'POSTED' AND posted_record_ref IS NULL)), CHECK((operation IN ('APPROVED','POSTED') AND manual_reviewed=1) OR (operation NOT IN ('APPROVED','POSTED') AND manual_reviewed=0)), FOREIGN KEY(posted_record_ref) REFERENCES invoice_record(request_id) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE invoice_record_command (
 org_id TEXT NOT NULL CHECK(org_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),version BIGINT NOT NULL CHECK(version BETWEEN 1 AND 3),actor_id TEXT NOT NULL CHECK(actor_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 operation TEXT NOT NULL,idem_key TEXT NOT NULL CHECK(length(idem_key) BETWEEN 1 AND 128),request_hash TEXT NOT NULL CHECK(length(request_hash)=64),trace TEXT NOT NULL CHECK(trace ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') UNIQUE,
 PRIMARY KEY(org_id,actor_id,operation,idem_key),UNIQUE(request_id,version),
 FOREIGN KEY(org_id,request_id) REFERENCES invoice_record_request(org_id,id),FOREIGN KEY(request_id,version) REFERENCES invoice_record_event(request_id,version),
 FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id)
);
CREATE TABLE invoice_match_event (
 request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),version BIGINT NOT NULL CHECK(version BETWEEN 1 AND 3),actor_id TEXT NOT NULL CHECK(actor_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 operation TEXT NOT NULL CHECK(operation IN ('REQUESTED','APPROVED','REJECTED','CANCELLED','VOIDED','POSTED')),occurred_ms BIGINT NOT NULL CHECK(occurred_ms BETWEEN 946656000000 AND 253402185599999),business_day TEXT NOT NULL CHECK(business_day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND to_char(business_day::date,'YYYY-MM-DD')=business_day),trace TEXT NOT NULL CHECK(trace ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') UNIQUE,
 manual_reviewed BIGINT NOT NULL CHECK(manual_reviewed IN (0,1)),posted_record_ref TEXT, reason TEXT CHECK(reason IS NULL OR reason IN ('PAPER_DISAGREEMENT','STALE_SOURCE','NOT_NEEDED','OTHER_REVIEW')),
 PRIMARY KEY(request_id,version),FOREIGN KEY(request_id) REFERENCES invoice_match_request(id), CHECK((operation='POSTED' AND posted_record_ref IS NOT NULL AND posted_record_ref=request_id) OR (operation<>'POSTED' AND posted_record_ref IS NULL)), CHECK((operation IN ('APPROVED','POSTED') AND manual_reviewed=1) OR (operation NOT IN ('APPROVED','POSTED') AND manual_reviewed=0)), FOREIGN KEY(posted_record_ref) REFERENCES invoice_match_posting(request_id) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE invoice_match_command (
 org_id TEXT NOT NULL CHECK(org_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),request_id TEXT NOT NULL CHECK(request_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),version BIGINT NOT NULL CHECK(version BETWEEN 1 AND 3),actor_id TEXT NOT NULL CHECK(actor_id ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'),
 operation TEXT NOT NULL,idem_key TEXT NOT NULL CHECK(length(idem_key) BETWEEN 1 AND 128),request_hash TEXT NOT NULL CHECK(length(request_hash)=64),trace TEXT NOT NULL CHECK(trace ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') UNIQUE,
 PRIMARY KEY(org_id,actor_id,operation,idem_key),UNIQUE(request_id,version),
 FOREIGN KEY(org_id,request_id) REFERENCES invoice_match_request(org_id,id),FOREIGN KEY(request_id,version) REFERENCES invoice_match_event(request_id,version),
 FOREIGN KEY(org_id,actor_id) REFERENCES app_user(org_id,id)
);
ALTER TABLE invoice_record_request ADD FOREIGN KEY(id,request_version) REFERENCES invoice_record_event(request_id,version) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE invoice_record_event ADD FOREIGN KEY(request_id,version) REFERENCES invoice_record_command(request_id,version) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE invoice_match_request ADD FOREIGN KEY(id,request_version) REFERENCES invoice_match_event(request_id,version) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE invoice_match_event ADD FOREIGN KEY(request_id,version) REFERENCES invoice_match_command(request_id,version) DEFERRABLE INITIALLY DEFERRED;
CREATE FUNCTION i23_paper_line_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NOT (EXISTS (SELECT 1 FROM invoice_record_request r WHERE r.id=NEW.request_id AND r.org_id=NEW.org_id
 AND ((r.direction='SALES' AND EXISTS(SELECT 1 FROM project_customer c WHERE c.org_id=NEW.org_id AND c.project_id=NEW.project_id AND c.customer_id=r.party_id)) OR (r.direction='PURCHASE' AND EXISTS(SELECT 1 FROM project_supplier p WHERE p.org_id=NEW.org_id AND p.project_id=NEW.project_id AND p.supplier_id=r.party_id)))
 AND ((r.paper_kind='BLUE' AND NEW.red_of_line_id IS NULL) OR (r.paper_kind='RED' AND EXISTS(SELECT 1 FROM invoice_record_line l JOIN invoice_record b ON b.request_id=l.request_id JOIN invoice_record_request orig ON orig.id=l.request_id WHERE l.id=NEW.red_of_line_id AND l.org_id=NEW.org_id AND l.project_id=NEW.project_id AND l.request_id=r.red_invoice_ref AND l.tax_rate_bps=NEW.tax_rate_bps AND orig.paper_kind='BLUE' AND orig.direction=r.direction AND orig.party_id=r.party_id)))
 ) AND NOT EXISTS(SELECT 1 FROM invoice_record_event e WHERE e.request_id=NEW.request_id)) THEN RAISE EXCEPTION 'Invoice fact inconsistent'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER i23_paper_line BEFORE INSERT ON invoice_record_line FOR EACH ROW EXECUTE FUNCTION i23_paper_line_fn();
CREATE FUNCTION i23_match_line_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NOT (EXISTS (SELECT 1 FROM invoice_match_request m JOIN invoice_record_line l ON l.id=NEW.invoice_line_id AND l.org_id=NEW.org_id AND l.project_id=NEW.project_id JOIN invoice_record_request r ON r.id=l.request_id JOIN invoice_record p ON p.request_id=r.id WHERE m.id=NEW.request_id AND m.org_id=NEW.org_id AND m.project_id=NEW.project_id AND r.paper_kind='BLUE'
 AND ((NEW.item_kind='AR' AND r.direction='SALES' AND EXISTS(SELECT 1 FROM receivable_open_item a WHERE a.id=NEW.ar_id AND a.org_id=NEW.org_id AND a.project_id=NEW.project_id AND a.customer_id=r.party_id)) OR (NEW.item_kind='AP' AND r.direction='PURCHASE' AND EXISTS(SELECT 1 FROM open_item a WHERE a.id=NEW.ap_id AND a.org_id=NEW.org_id AND a.project_id=NEW.project_id AND a.supplier_id=r.party_id)))
 AND ((m.kind='MATCH' AND NEW.reversal_of_line_id IS NULL) OR (m.kind='REVERSE' AND EXISTS(SELECT 1 FROM invoice_match_line o JOIN invoice_match_post_line p2 ON p2.line_id=o.id JOIN invoice_match_posting mp ON mp.request_id=p2.request_id WHERE o.id=NEW.reversal_of_line_id AND o.org_id=NEW.org_id AND o.project_id=NEW.project_id AND o.invoice_line_id=NEW.invoice_line_id AND o.item_kind=NEW.item_kind AND COALESCE(o.ar_id,o.ap_id)=COALESCE(NEW.ar_id,NEW.ap_id))))
 ) AND NOT EXISTS(SELECT 1 FROM invoice_match_event e WHERE e.request_id=NEW.request_id)) THEN RAISE EXCEPTION 'Invoice fact inconsistent'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER i23_match_line BEFORE INSERT ON invoice_match_line FOR EACH ROW EXECUTE FUNCTION i23_match_line_fn();
CREATE FUNCTION i23_invoice_record_event_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NOT (EXISTS (SELECT 1 FROM invoice_record_request r JOIN app_user a ON a.org_id=r.org_id AND a.id=NEW.actor_id WHERE r.id=NEW.request_id AND NEW.occurred_ms>=r.created_ms AND (
 (NEW.version=1 AND NEW.operation='REQUESTED' AND NEW.actor_id=r.maker_id AND NEW.occurred_ms=r.created_ms AND r.line_count=(SELECT COUNT(*) FROM invoice_record_line l WHERE l.request_id=r.id) AND r.gross_cents=(SELECT COALESCE(SUM(l.gross_cents),0) FROM invoice_record_line l WHERE l.request_id=r.id) AND r.net_cents=(SELECT COALESCE(SUM(l.net_cents),0) FROM invoice_record_line l WHERE l.request_id=r.id) AND r.tax_cents=(SELECT COALESCE(SUM(l.tax_cents),0) FROM invoice_record_line l WHERE l.request_id=r.id))
 OR (NEW.version=2 AND NEW.operation IN ('APPROVED','REJECTED','CANCELLED') AND EXISTS(SELECT 1 FROM invoice_record_event p WHERE p.request_id=r.id AND p.version=1 AND p.operation='REQUESTED' AND p.occurred_ms<=NEW.occurred_ms) AND ((NEW.operation='CANCELLED' AND NEW.actor_id=r.maker_id) OR (NEW.operation<>'CANCELLED' AND NEW.actor_id<>r.maker_id)))
 OR (NEW.version=3 AND NEW.operation IN ('VOIDED','POSTED') AND NEW.actor_id<>r.maker_id AND EXISTS(SELECT 1 FROM invoice_record_event p WHERE p.request_id=r.id AND p.version=2 AND p.operation='APPROVED' AND p.occurred_ms<=NEW.occurred_ms AND (NEW.operation='VOIDED' OR p.actor_id<>NEW.actor_id)))
 )) AND ((NEW.operation IN ('REQUESTED','APPROVED','POSTED') AND NEW.reason IS NULL) OR (NEW.operation IN ('REJECTED','CANCELLED','VOIDED') AND NEW.reason IS NOT NULL))) THEN RAISE EXCEPTION 'Invoice fact inconsistent'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER i23_invoice_record_event BEFORE INSERT ON invoice_record_event FOR EACH ROW EXECUTE FUNCTION i23_invoice_record_event_fn();
CREATE FUNCTION i23_invoice_record_command_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NOT (EXISTS(SELECT 1 FROM invoice_record_event e WHERE e.request_id=NEW.request_id AND e.version=NEW.version AND e.actor_id=NEW.actor_id AND e.operation=NEW.operation AND e.trace=NEW.trace)) THEN RAISE EXCEPTION 'Invoice fact inconsistent'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER i23_invoice_record_command BEFORE INSERT ON invoice_record_command FOR EACH ROW EXECUTE FUNCTION i23_invoice_record_command_fn();
CREATE FUNCTION i23_invoice_match_event_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NOT (EXISTS (SELECT 1 FROM invoice_match_request r JOIN app_user a ON a.org_id=r.org_id AND a.id=NEW.actor_id WHERE r.id=NEW.request_id AND NEW.occurred_ms>=r.created_ms AND (
 (NEW.version=1 AND NEW.operation='REQUESTED' AND NEW.actor_id=r.maker_id AND NEW.occurred_ms=r.created_ms AND r.line_count=(SELECT COUNT(*) FROM invoice_match_line l WHERE l.request_id=r.id))
 OR (NEW.version=2 AND NEW.operation IN ('APPROVED','REJECTED','CANCELLED') AND EXISTS(SELECT 1 FROM invoice_match_event p WHERE p.request_id=r.id AND p.version=1 AND p.operation='REQUESTED' AND p.occurred_ms<=NEW.occurred_ms) AND ((NEW.operation='CANCELLED' AND NEW.actor_id=r.maker_id) OR (NEW.operation<>'CANCELLED' AND NEW.actor_id<>r.maker_id)))
 OR (NEW.version=3 AND NEW.operation IN ('VOIDED','POSTED') AND NEW.actor_id<>r.maker_id AND EXISTS(SELECT 1 FROM invoice_match_event p WHERE p.request_id=r.id AND p.version=2 AND p.operation='APPROVED' AND p.occurred_ms<=NEW.occurred_ms AND (NEW.operation='VOIDED' OR p.actor_id<>NEW.actor_id)))
 )) AND ((NEW.operation IN ('REQUESTED','APPROVED','POSTED') AND NEW.reason IS NULL) OR (NEW.operation IN ('REJECTED','CANCELLED','VOIDED') AND NEW.reason IS NOT NULL))) THEN RAISE EXCEPTION 'Invoice fact inconsistent'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER i23_invoice_match_event BEFORE INSERT ON invoice_match_event FOR EACH ROW EXECUTE FUNCTION i23_invoice_match_event_fn();
CREATE FUNCTION i23_invoice_match_command_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NOT (EXISTS(SELECT 1 FROM invoice_match_event e WHERE e.request_id=NEW.request_id AND e.version=NEW.version AND e.actor_id=NEW.actor_id AND e.operation=NEW.operation AND e.trace=NEW.trace)) THEN RAISE EXCEPTION 'Invoice fact inconsistent'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER i23_invoice_match_command BEFORE INSERT ON invoice_match_command FOR EACH ROW EXECUTE FUNCTION i23_invoice_match_command_fn();
CREATE FUNCTION i23_paper_seal_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NOT (EXISTS(SELECT 1 FROM invoice_record_request r JOIN invoice_record_event e ON e.request_id=r.id AND e.version=3 AND e.operation='POSTED' WHERE r.id=NEW.request_id AND r.org_id=NEW.org_id AND NEW.issuer_id=r.issuer_id AND NEW.invoice_type=r.invoice_type AND NEW.invoice_number=r.invoice_number AND NEW.invoice_code=r.invoice_code AND NEW.poster_id=e.actor_id AND NEW.posted_ms=e.occurred_ms AND NEW.book_day=e.business_day AND NEW.trace=e.trace)) THEN RAISE EXCEPTION 'Invoice fact inconsistent'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER i23_paper_seal BEFORE INSERT ON invoice_record FOR EACH ROW EXECUTE FUNCTION i23_paper_seal_fn();
CREATE FUNCTION i23_match_forward_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NOT (EXISTS(SELECT 1 FROM invoice_match_line l JOIN invoice_match_request r ON r.id=l.request_id JOIN invoice_match_event e ON e.request_id=r.id AND e.version=3 AND e.operation='POSTED' WHERE l.id=NEW.line_id AND l.request_id=NEW.request_id AND r.kind='MATCH')) THEN RAISE EXCEPTION 'Invoice fact inconsistent'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER i23_match_forward BEFORE INSERT ON invoice_match_post_line FOR EACH ROW EXECUTE FUNCTION i23_match_forward_fn();
CREATE FUNCTION i23_match_reverse_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NOT (EXISTS(SELECT 1 FROM invoice_match_line l JOIN invoice_match_request r ON r.id=l.request_id JOIN invoice_match_event e ON e.request_id=r.id AND e.version=3 AND e.operation='POSTED' WHERE l.id=NEW.line_id AND l.request_id=NEW.request_id AND r.kind='REVERSE' AND l.reversal_of_line_id=NEW.original_line_id)) THEN RAISE EXCEPTION 'Invoice fact inconsistent'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER i23_match_reverse BEFORE INSERT ON invoice_match_reversal FOR EACH ROW EXECUTE FUNCTION i23_match_reverse_fn();
CREATE FUNCTION i23_match_seal_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NOT (EXISTS(SELECT 1 FROM invoice_match_request r JOIN invoice_match_event e ON e.request_id=r.id AND e.version=3 AND e.operation='POSTED' WHERE r.id=NEW.request_id AND r.org_id=NEW.org_id AND r.project_id=NEW.project_id AND NEW.poster_id=e.actor_id AND NEW.posted_ms=e.occurred_ms AND NEW.book_day=e.business_day AND NEW.trace=e.trace AND ((r.kind='MATCH' AND r.line_count=(SELECT COUNT(*) FROM invoice_match_post_line p WHERE p.request_id=r.id)) OR (r.kind='REVERSE' AND r.line_count=(SELECT COUNT(*) FROM invoice_match_reversal p WHERE p.request_id=r.id))))) THEN RAISE EXCEPTION 'Invoice fact inconsistent'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER i23_match_seal BEFORE INSERT ON invoice_match_posting FOR EACH ROW EXECUTE FUNCTION i23_match_seal_fn();
CREATE FUNCTION i23_immutable_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Immutable invoice fact'; END; $$;
CREATE TRIGGER i23_invoice_record_request_frozen BEFORE UPDATE OR DELETE ON invoice_record_request FOR EACH ROW EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER i23_invoice_record_line_frozen BEFORE UPDATE OR DELETE ON invoice_record_line FOR EACH ROW EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER i23_invoice_record_frozen BEFORE UPDATE OR DELETE ON invoice_record FOR EACH ROW EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER i23_invoice_match_request_frozen BEFORE UPDATE OR DELETE ON invoice_match_request FOR EACH ROW EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER i23_invoice_match_line_frozen BEFORE UPDATE OR DELETE ON invoice_match_line FOR EACH ROW EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER i23_invoice_match_posting_frozen BEFORE UPDATE OR DELETE ON invoice_match_posting FOR EACH ROW EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER i23_invoice_match_post_line_frozen BEFORE UPDATE OR DELETE ON invoice_match_post_line FOR EACH ROW EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER i23_invoice_match_reversal_frozen BEFORE UPDATE OR DELETE ON invoice_match_reversal FOR EACH ROW EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER i23_invoice_record_event_frozen BEFORE UPDATE OR DELETE ON invoice_record_event FOR EACH ROW EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER i23_invoice_record_command_frozen BEFORE UPDATE OR DELETE ON invoice_record_command FOR EACH ROW EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER i23_invoice_match_event_frozen BEFORE UPDATE OR DELETE ON invoice_match_event FOR EACH ROW EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER i23_invoice_match_command_frozen BEFORE UPDATE OR DELETE ON invoice_match_command FOR EACH ROW EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER i23_invoice_record_request_truncate BEFORE TRUNCATE ON invoice_record_request FOR EACH STATEMENT EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER i23_invoice_record_line_truncate BEFORE TRUNCATE ON invoice_record_line FOR EACH STATEMENT EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER i23_invoice_record_truncate BEFORE TRUNCATE ON invoice_record FOR EACH STATEMENT EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER i23_invoice_match_request_truncate BEFORE TRUNCATE ON invoice_match_request FOR EACH STATEMENT EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER i23_invoice_match_line_truncate BEFORE TRUNCATE ON invoice_match_line FOR EACH STATEMENT EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER i23_invoice_match_posting_truncate BEFORE TRUNCATE ON invoice_match_posting FOR EACH STATEMENT EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER i23_invoice_match_post_line_truncate BEFORE TRUNCATE ON invoice_match_post_line FOR EACH STATEMENT EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER i23_invoice_match_reversal_truncate BEFORE TRUNCATE ON invoice_match_reversal FOR EACH STATEMENT EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER i23_invoice_record_event_truncate BEFORE TRUNCATE ON invoice_record_event FOR EACH STATEMENT EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER i23_invoice_record_command_truncate BEFORE TRUNCATE ON invoice_record_command FOR EACH STATEMENT EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER i23_invoice_match_event_truncate BEFORE TRUNCATE ON invoice_match_event FOR EACH STATEMENT EXECUTE FUNCTION i23_immutable_fn();
CREATE TRIGGER i23_invoice_match_command_truncate BEFORE TRUNCATE ON invoice_match_command FOR EACH STATEMENT EXECUTE FUNCTION i23_immutable_fn();
DROP TRIGGER guard_permission_catalog ON permission;
DROP TRIGGER guard_role_permission_catalog ON role_permission;
INSERT INTO permission(code) VALUES ('invoice.register.read'),('invoice.register.request'),('invoice.register.review'),('invoice.register.post'),('invoice.match.read'),('invoice.match.request'),('invoice.match.review'),('invoice.match.post'),('invoice.match.reverse.read'),('invoice.match.reverse.request'),('invoice.match.reverse.review'),('invoice.match.reverse.post');
INSERT INTO role_permission(role_code,permission_code) VALUES ('OWNER','invoice.register.read'),('FINANCE','invoice.register.read'),('FINANCE','invoice.register.request'),('OWNER','invoice.register.review'),('FINANCE','invoice.register.post'),('OWNER','invoice.match.read'),('FINANCE','invoice.match.read'),('FINANCE','invoice.match.request'),('OWNER','invoice.match.review'),('FINANCE','invoice.match.post'),('OWNER','invoice.match.reverse.read'),('FINANCE','invoice.match.reverse.read'),('FINANCE','invoice.match.reverse.request'),('OWNER','invoice.match.reverse.review'),('FINANCE','invoice.match.reverse.post');
CREATE TRIGGER guard_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();
CREATE TRIGGER guard_role_permission_catalog BEFORE INSERT OR UPDATE OR DELETE ON role_permission FOR EACH ROW EXECUTE FUNCTION guard_rbac_catalog();
UPDATE app_user SET auth_version=auth_version+1 WHERE EXISTS(SELECT 1 FROM user_role ur WHERE ur.org_id=app_user.org_id AND ur.user_id=app_user.id AND ur.role_code IN ('OWNER','FINANCE'));
COMMIT;
