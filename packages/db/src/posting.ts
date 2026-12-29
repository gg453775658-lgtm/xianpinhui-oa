import { createHash, randomUUID } from 'node:crypto';
import { validateBalancedJournal, type JournalLineInput } from '@xph/domain';
import { formatInt64 } from '@xph/contracts';
import { Database, fieldBigInt, isUniqueViolation, type Transaction } from './connection.js';
import { sql } from './sql.js';

export class PostingConflict extends Error {
  constructor(readonly code: 'IDEMPOTENCY_CONFLICT' | 'SOURCE_ALREADY_POSTED' | 'SOURCE_NOT_APPROVED' | 'VERSION_CONFLICT' | 'ACTOR_CONFLICT') {
    super(code);
    this.name = 'PostingConflict';
  }
}

export interface FoundationPostingInput {
  readonly orgId: string;
  readonly projectId: string;
  readonly sourceLineId: string;
  readonly actorId: string;
  readonly eventKind: 'FOUNDATION_TEST';
  readonly occurrence: string;
  readonly expectedVersion: number;
  readonly idempotencyKey: string;
  readonly businessDay: string;
  readonly lines: readonly JournalLineInput[];
}

export interface FoundationPostingResult {
  readonly postingId: string;
  readonly postedAt: string;
  readonly reused: boolean;
}

function identifier(value: string, label: string): void {
  if (typeof value !== 'string' || value.length !== 36 || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value)) {
    throw new TypeError('Invalid ' + label);
  }
}
function validate(input: FoundationPostingInput) {
  for (const [label, value] of [['orgId',input.orgId],['projectId',input.projectId],['sourceLineId',input.sourceLineId],['actorId',input.actorId],['occurrence',input.occurrence]] as const) identifier(value,label);
  if (input.eventKind !== 'FOUNDATION_TEST') throw new TypeError('Only isolated foundation test event accepted');
  if (!Number.isInteger(input.expectedVersion) || input.expectedVersion < 1 || input.expectedVersion > 2147483647) throw new TypeError('Invalid document version');
  if (typeof input.idempotencyKey !== 'string' || input.idempotencyKey.trim() !== input.idempotencyKey ||
      !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(input.idempotencyKey)) throw new TypeError('Invalid idempotency key');
  if (typeof input.businessDay !== 'string' || input.businessDay.length !== 10 || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(input.businessDay) || input.businessDay.startsWith('0000')) throw new TypeError('Invalid business date');
  const date = new Date(input.businessDay+'T00:00:00.000Z');
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0,10) !== input.businessDay) throw new TypeError('Invalid business date');
  const journal = validateBalancedJournal(input.lines);
  // Fixed projection and field ordering; no caller-controlled objects/keys or float conversion.
  const request = JSON.stringify([input.orgId,input.projectId,input.sourceLineId,input.actorId,input.eventKind,
    input.occurrence,input.expectedVersion,input.businessDay,
    journal.lines.map(line=>[line.accountCode,formatInt64(line.debitCents),formatInt64(line.creditCents)])]);
  return {journal, requestHash:createHash('sha256').update(request,'utf8').digest('hex')};
}

type Read = Pick<Transaction,'query'>;
async function getReplay(tx: Read, input: FoundationPostingInput, hash: string): Promise<FoundationPostingResult | undefined> {
  const rows = await tx.query(sql`SELECT i.request_hash,e.id,e.posted_at FROM idempotency i JOIN posting_event e ON e.id=i.posting_id AND e.org_id=i.org_id AND e.project_id=i.project_id
    WHERE i.org_id=${input.orgId} AND i.project_id=${input.projectId} AND i.actor_id=${input.actorId} AND i.operation=${input.eventKind} AND i.idem_key=${input.idempotencyKey}`);
  const existing = rows[0];
  if (!existing) return undefined;
  if (existing.request_hash !== hash) throw new PostingConflict('IDEMPOTENCY_CONFLICT');
  if (typeof existing.id !== 'string' || typeof existing.posted_at !== 'string') throw new Error('Invalid stored posting result');
  return { postingId: existing.id, postedAt: existing.posted_at, reused: true };
}

/**
 * Only a test-foundation command. Actor identities are supplied by the fixture,
 * not authenticated. Do not expose via HTTP or attach to real documents before OA-011.
 */
export async function recordFoundationPosting(db: Database, input: FoundationPostingInput): Promise<FoundationPostingResult> {
  input = Object.freeze({ ...input });
  const { journal, requestHash } = validate(input);
  try {
    return await db.transaction(async tx => {
      const replay = await getReplay(tx,input,requestHash);
      if (replay) return replay;
      const sourceQuery = tx.dialect==='postgres'
        ? sql`SELECT h.status,h.version,h.maker_id,h.approver_id FROM doc_line l JOIN doc_header h ON h.id=l.header_id AND h.org_id=l.org_id AND h.project_id=l.project_id WHERE l.id=${input.sourceLineId} AND l.org_id=${input.orgId} AND l.project_id=${input.projectId} FOR UPDATE OF h,l`
        : sql`SELECT h.status,h.version,h.maker_id,h.approver_id FROM doc_line l JOIN doc_header h ON h.id=l.header_id AND h.org_id=l.org_id AND h.project_id=l.project_id WHERE l.id=${input.sourceLineId} AND l.org_id=${input.orgId} AND l.project_id=${input.projectId}`;
      const source = (await tx.query(sourceQuery))[0];
      if (!source || source.status !== 'APPROVED') throw new PostingConflict('SOURCE_NOT_APPROVED');
      if (fieldBigInt(source.version) !== BigInt(input.expectedVersion)) throw new PostingConflict('VERSION_CONFLICT');
      if (source.maker_id === input.actorId || source.approver_id === input.actorId) throw new PostingConflict('ACTOR_CONFLICT');
      if ((await tx.query(sql`SELECT id FROM posting_event WHERE org_id=${input.orgId} AND source_line_id=${input.sourceLineId} AND event_kind=${input.eventKind} AND occurrence=${input.occurrence}`)).length) {
        throw new PostingConflict('SOURCE_ALREADY_POSTED');
      }
      const postingId = randomUUID();
      const postedAt = new Date().toISOString();
      // Deferred composite FKs allow children first. Seals validate the complete
      // journal and all related rows before the transaction can commit.
      for (const [idx,line] of journal.lines.entries()) {
        await tx.execute(sql`INSERT INTO journal_line (id,posting_id,org_id,project_id,line_no,account_code,currency,debit_cents,credit_cents)
          VALUES (${randomUUID()},${postingId},${input.orgId},${input.projectId},${idx+1},${line.accountCode},'CNY',${line.debitCents},${line.creditCents})`);
      }
      await tx.execute(sql`INSERT INTO journal_event (posting_id,org_id,project_id,line_count,total_cents) VALUES (${postingId},${input.orgId},${input.projectId},${journal.lines.length},${journal.totalCents})`);
      await tx.execute(sql`INSERT INTO idempotency (posting_id,org_id,project_id,actor_id,operation,idem_key,request_hash) VALUES (${postingId},${input.orgId},${input.projectId},${input.actorId},${input.eventKind},${input.idempotencyKey},${requestHash})`);
      await tx.execute(sql`INSERT INTO outbox (posting_id,org_id,project_id,topic) VALUES (${postingId},${input.orgId},${input.projectId},'POSTING_RECORDED')`);
      await tx.execute(sql`INSERT INTO posting_event (id,org_id,project_id,source_line_id,event_kind,occurrence,actor_id,business_day,posted_at,request_hash)
        VALUES (${postingId},${input.orgId},${input.projectId},${input.sourceLineId},${input.eventKind},${input.occurrence},${input.actorId},${input.businessDay},${postedAt},${requestHash})`);
      return {postingId,postedAt,reused:false};
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    // PG concurrent inserts may hit a unique constraint instead of a
    // serialization failure. Only an identical scoped digest reuses a result.
    const replay = await getReplay({query: stmt => db.read(stmt)},input,requestHash);
    if (replay) return replay;
    throw new PostingConflict('SOURCE_ALREADY_POSTED');
  }
}
