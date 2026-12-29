import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { sql, recordFoundationPosting, PostingConflict, fieldBigInt } from '../packages/db/dist/index.js';

async function count(db, query) {
  const row=(await db.read(query))[0];
  return fieldBigInt(row.n);
}
async function state(db) {
  return Promise.all([
    count(db,sql`SELECT COUNT(*) AS n FROM posting_event`),
    count(db,sql`SELECT COUNT(*) AS n FROM journal_event`),
    count(db,sql`SELECT COUNT(*) AS n FROM journal_line`),
    count(db,sql`SELECT COUNT(*) AS n FROM idempotency`),
    count(db,sql`SELECT COUNT(*) AS n FROM outbox`)
  ]);
}
async function seed(db, scope, approved=true) {
  const orgId=scope?.orgId??randomUUID(), projectId=scope?.projectId??randomUUID();
  const headerId=randomUUID(), sourceLineId=randomUUID(), makerId=randomUUID(), approverId=randomUUID(), actorId=randomUUID();
  await db.transaction(async tx=>{
    if(!scope) {
      await tx.execute(sql`INSERT INTO organization(id,code) VALUES (${orgId},${'DEMO-'+randomUUID()})`);
      await tx.execute(sql`INSERT INTO project(id,org_id,code) VALUES (${projectId},${orgId},${'DEMO-'+randomUUID()})`);
    }
    await tx.execute(sql`INSERT INTO doc_header(id,org_id,project_id,doc_type,doc_no,status,version,maker_id,approver_id) VALUES (${headerId},${orgId},${projectId},'TEST',${'DEMO-'+randomUUID()},${approved?'APPROVED':'DRAFT'},1,${makerId},${approved?approverId:null})`);
    await tx.execute(sql`INSERT INTO doc_line(id,org_id,project_id,header_id,line_no) VALUES (${sourceLineId},${orgId},${projectId},${headerId},1)`);
  });
  return {orgId,projectId,sourceLineId,headerId,makerId,approverId,actorId,eventKind:'FOUNDATION_TEST',occurrence:randomUUID(),expectedVersion:1,idempotencyKey:'DEMO-'+randomUUID(),businessDay:'2026-12-30',
    lines:[{accountCode:'DEMO_DEBIT',debitCents:'9007199254740993',creditCents:'0'},{accountCode:'DEMO_FEE',debitCents:'7',creditCents:'0'},{accountCode:'DEMO_CREDIT',debitCents:'0',creditCents:'9007199254741000'}]};
}
const hasCode = code=>error=>error instanceof PostingConflict&&error.code===code;

export async function runDatabaseSuite(t,fixture) {
  const {db}=fixture;
  t.after(()=>fixture.close());
  let sample,posted;
  await t.test('[示例] independent fresh migration, re-deploy is idempotent, no demo seed',async()=>{
    assert.deepEqual(await state(db),[0n,0n,0n,0n,0n]);
    assert.equal(await count(db,sql`SELECT COUNT(*) AS n FROM organization`),0n);
    await fixture.migrate();
    assert.deepEqual(await state(db),[0n,0n,0n,0n,0n]);
    if(db.dialect==='sqlite') {
      assert.equal((await db.read(sql`PRAGMA foreign_keys`))[0].foreign_keys,1n);
      assert.equal((await db.read(sql`PRAGMA recursive_triggers`))[0].recursive_triggers,1n);
      assert.equal((await db.read(sql`PRAGMA journal_mode`))[0].journal_mode,'wal');
      assert.equal((await db.read(sql`PRAGMA integrity_check`))[0].integrity_check,'ok');
      assert.equal((await db.read(sql`PRAGMA foreign_key_check`)).length,0);
    } else {
      assert.match((await db.read(sql`SELECT current_database() AS name`))[0].name,/^xph_oa_test_[a-f0-9]{32}$/);
      const version=(await db.read(sql`SELECT current_setting('server_version_num') AS version`))[0].version;
      assert.match(version,/^[0-9]+$/);
      console.log('PostgreSQL actual server_version_num:',version);
    }
  });
  await t.test('[示例] balanced immutable event and journal preserve int64 precision beyond JS safe number',async()=>{
    sample=await seed(db);
    posted=await recordFoundationPosting(db,sample);
    assert.equal(posted.reused,false);
    assert.deepEqual(await state(db),[1n,1n,3n,1n,1n]);
    const row=(await db.read(sql`SELECT total_cents,line_count FROM journal_event WHERE posting_id=${posted.postingId}`))[0];
    assert.equal(fieldBigInt(row.total_cents),9007199254741000n);
    assert.equal(fieldBigInt(row.line_count),3n);
    const lines=await db.read(sql`SELECT debit_cents,credit_cents FROM journal_line WHERE posting_id=${posted.postingId}`);
    assert.equal(lines.reduce((sum,line)=>sum+fieldBigInt(line.debit_cents),0n),9007199254741000n);
    assert.equal(lines.reduce((sum,line)=>sum+fieldBigInt(line.credit_cents),0n),9007199254741000n);
  });
  await t.test('[示例] replay, conflicting payload and alternate key cannot double post',async()=>{
    const repeated=await recordFoundationPosting(db,sample);
    assert.deepEqual(repeated,{...posted,reused:true});
    const lines=[{accountCode:'DEMO_A',debitCents:'1',creditCents:'0'},{accountCode:'DEMO_B',debitCents:'0',creditCents:'1'}];
    await assert.rejects(recordFoundationPosting(db,{...sample,lines}),hasCode('IDEMPOTENCY_CONFLICT'));
    await assert.rejects(recordFoundationPosting(db,{...sample,idempotencyKey:'OTHER'}),hasCode('SOURCE_ALREADY_POSTED'));
    assert.deepEqual(await state(db),[1n,1n,3n,1n,1n]);
  });
  await t.test('[示例] source approval, version, two-way project scope, actor and journal validation fail closed',async()=>{
    const fresh=await seed(db,sample),other=await seed(db),draft=await seed(db,sample,false);
    await assert.rejects(recordFoundationPosting(db,{...fresh,projectId:other.projectId}),hasCode('SOURCE_NOT_APPROVED'));
    await assert.rejects(recordFoundationPosting(db,{...fresh,expectedVersion:2}),hasCode('VERSION_CONFLICT'));
    await assert.rejects(recordFoundationPosting(db,{...fresh,actorId:fresh.makerId}),hasCode('ACTOR_CONFLICT'));
    await assert.rejects(recordFoundationPosting(db,{...fresh,actorId:fresh.approverId}),hasCode('ACTOR_CONFLICT'));
    await assert.rejects(recordFoundationPosting(db,draft),hasCode('SOURCE_NOT_APPROVED'));
    await assert.rejects(recordFoundationPosting(db,{...fresh,businessDay:'2026-02-30'}),/business date/);
    await assert.rejects(recordFoundationPosting(db,{...fresh,lines:[{accountCode:'X',debitCents:'1',creditCents:'0'},{accountCode:'Y',debitCents:'0',creditCents:'2'}]}),/balance/);
    await assert.rejects(recordFoundationPosting(db,{...fresh,lines:[{accountCode:'X',debitCents:'9223372036854775807',creditCents:'0'},{accountCode:'Y',debitCents:'1',creditCents:'0'},{accountCode:'Z',debitCents:'0',creditCents:'1'}]}),/int64/);
    await assert.rejects(recordFoundationPosting(db,{...fresh,lines:[{accountCode:'X',debitCents:1,creditCents:'0'},{accountCode:'Y',debitCents:'0',creditCents:'1'}]}),TypeError);
    await assert.rejects(db.transaction(tx=>tx.execute(sql`INSERT INTO doc_line(id,org_id,project_id,header_id,line_no) VALUES (${randomUUID()},${fresh.orgId},${fresh.projectId},${other.headerId},2)`)));
    assert.deepEqual(await state(db),[1n,1n,3n,1n,1n]);
  });
  await t.test('[示例] database constraints reject orphan, incomplete/imbalanced seal, float and late mutation',async()=>{
    const id=randomUUID(),h='0'.repeat(64);
    await assert.rejects(db.transaction(tx=>tx.execute(sql`INSERT INTO outbox(posting_id,org_id,project_id,topic) VALUES (${id},${sample.orgId},${sample.projectId},'POSTING_RECORDED')`)));
    await assert.rejects(db.transaction(tx=>tx.execute(sql`INSERT INTO journal_event(posting_id,org_id,project_id,line_count,total_cents) VALUES (${id},${sample.orgId},${sample.projectId},2,12)`)),/journal imbalance/);
    await assert.rejects(db.transaction(tx=>tx.execute(sql`INSERT INTO journal_line(id,posting_id,org_id,project_id,line_no,account_code,currency,debit_cents,credit_cents) VALUES (${randomUUID()},${id},${sample.orgId},${sample.projectId},1,'TEST','CNY',${1.5},0)`)),/CHECK constraint failed|invalid input syntax/);
    await assert.rejects(db.transaction(async tx=>{
      await tx.execute(sql`INSERT INTO journal_line(id,posting_id,org_id,project_id,line_no,account_code,currency,debit_cents,credit_cents) VALUES (${randomUUID()},${id},${sample.orgId},${sample.projectId},1,'TEST','CNY',100,0)`);
      await tx.execute(sql`INSERT INTO journal_line(id,posting_id,org_id,project_id,line_no,account_code,currency,debit_cents,credit_cents) VALUES (${randomUUID()},${id},${sample.orgId},${sample.projectId},2,'TEST','CNY',0,99)`);
      await tx.execute(sql`INSERT INTO journal_event(posting_id,org_id,project_id,line_count,total_cents) VALUES (${id},${sample.orgId},${sample.projectId},2,100)`);
    }),/journal imbalance/);
    await assert.rejects(db.transaction(tx=>tx.execute(sql`INSERT INTO posting_event(id,org_id,project_id,source_line_id,event_kind,occurrence,actor_id,business_day,posted_at,request_hash) VALUES (${id},${sample.orgId},${sample.projectId},${sample.sourceLineId},'FOUNDATION_TEST',${randomUUID()},${sample.actorId},'2026-12-30','2026-12-30T00:00:00.000Z',${h})`)),/complete children/);
    for(const statement of [
      sql`UPDATE posting_event SET event_kind='CHANGED' WHERE id=${posted.postingId}`,
      sql`DELETE FROM posting_event WHERE id=${posted.postingId}`,
      sql`UPDATE journal_event SET total_cents=1 WHERE posting_id=${posted.postingId}`,
      sql`UPDATE journal_line SET debit_cents=0 WHERE posting_id=${posted.postingId}`,
      sql`DELETE FROM journal_line WHERE posting_id=${posted.postingId}`,
      sql`DELETE FROM outbox WHERE posting_id=${posted.postingId}`,
      sql`UPDATE idempotency SET idem_key='CHANGED' WHERE posting_id=${posted.postingId}`,
      sql`UPDATE doc_header SET version=2 WHERE id=${sample.headerId}`,
      sql`DELETE FROM doc_line WHERE id=${sample.sourceLineId}`,
      sql`INSERT INTO doc_line(id,org_id,project_id,header_id,line_no) VALUES (${randomUUID()},${sample.orgId},${sample.projectId},${sample.headerId},2)`,
      sql`INSERT INTO journal_line(id,posting_id,org_id,project_id,line_no,account_code,currency,debit_cents,credit_cents) VALUES (${randomUUID()},${posted.postingId},${sample.orgId},${sample.projectId},4,'TEST','CNY',1,0)`
    ]) await assert.rejects(db.transaction(tx=>tx.execute(statement)));
    assert.deepEqual(await state(db),[1n,1n,3n,1n,1n]);
  });
  await t.test('[示例] conflict replacement cannot rewrite sealed history even with SQLite recursive triggers disabled',async()=>{
    const prior=(await db.read(sql`SELECT * FROM idempotency WHERE posting_id=${posted.postingId}`))[0];
    if (db.dialect==='sqlite') {
      const fresh=await seed(db,sample,false);
      const original=(await db.read(sql`SELECT doc_type,doc_no FROM doc_header WHERE id=${sample.headerId}`))[0];
      const newPosting=randomUUID();
      const newHash='f'.repeat(64);
      const requests=[
        sql`INSERT OR REPLACE INTO idempotency(posting_id,org_id,project_id,actor_id,operation,idem_key,request_hash)
          SELECT posting_id,org_id,project_id,actor_id,operation,'REPLACED',${newHash} FROM idempotency WHERE posting_id=${posted.postingId}`,
        sql`INSERT OR REPLACE INTO idempotency(posting_id,org_id,project_id,actor_id,operation,idem_key,request_hash)
          SELECT ${newPosting},org_id,project_id,actor_id,operation,idem_key,${newHash} FROM idempotency WHERE posting_id=${posted.postingId}`,
        sql`INSERT OR REPLACE INTO posting_event SELECT * FROM posting_event WHERE id=${posted.postingId}`,
        sql`INSERT OR REPLACE INTO journal_event SELECT * FROM journal_event WHERE posting_id=${posted.postingId}`,
        sql`INSERT OR REPLACE INTO journal_line SELECT * FROM journal_line WHERE posting_id=${posted.postingId} AND line_no=1`,
        sql`INSERT OR REPLACE INTO journal_line(id,posting_id,org_id,project_id,line_no,account_code,currency,debit_cents,credit_cents)
          SELECT id,${newPosting},org_id,project_id,line_no,account_code,currency,debit_cents,credit_cents FROM journal_line WHERE posting_id=${posted.postingId} AND line_no=1`,
        sql`INSERT OR REPLACE INTO outbox SELECT * FROM outbox WHERE posting_id=${posted.postingId}`,
        sql`INSERT OR REPLACE INTO doc_header SELECT * FROM doc_header WHERE id=${sample.headerId}`,
        sql`INSERT OR REPLACE INTO doc_line SELECT * FROM doc_line WHERE id=${sample.sourceLineId}`,
        sql`UPDATE OR REPLACE doc_header SET doc_type=${original.doc_type},doc_no=${original.doc_no} WHERE id=${fresh.headerId}`,
        sql`UPDATE OR REPLACE doc_line SET id=${sample.sourceLineId} WHERE id=${fresh.sourceLineId}`
      ];
      for (const statement of requests) {
        await assert.rejects(db.transaction(async tx=>{
          await tx.execute(sql`PRAGMA recursive_triggers=OFF`);
          assert.equal((await tx.query(sql`PRAGMA recursive_triggers`))[0].recursive_triggers,0n);
          await tx.execute(statement);
        }),/immutable conflict/);
      }
      assert.equal((await db.read(sql`PRAGMA recursive_triggers`))[0].recursive_triggers,1n);
    } else {
      await assert.rejects(db.transaction(tx=>tx.execute(sql`INSERT INTO idempotency SELECT * FROM idempotency WHERE posting_id=${posted.postingId}
        ON CONFLICT (posting_id) DO UPDATE SET idem_key='REPLACED'`)),/posted record is immutable/);
    }
    const after=(await db.read(sql`SELECT * FROM idempotency WHERE posting_id=${posted.postingId}`))[0];
    assert.deepEqual(after,prior);
    assert.deepEqual(await recordFoundationPosting(db,sample),{...posted,reused:true});
    assert.deepEqual(await state(db),[1n,1n,3n,1n,1n]);
  });
  await t.test('[示例] accepted draft-child writes fully roll back after outbox failure; retry same key succeeds',async()=>{
    const fresh=await seed(db,sample);
    if(db.dialect==='sqlite') {
      await db.transaction(tx=>tx.execute(sql`CREATE TRIGGER fixture_fail_outbox BEFORE INSERT ON outbox BEGIN SELECT RAISE(ABORT,'fixture outbox failure'); END`));
    } else {
      await db.transaction(async tx=>{
        await tx.execute(sql`CREATE FUNCTION fixture_fail_outbox() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture outbox failure'; END; $$`);
        await tx.execute(sql`CREATE TRIGGER fixture_fail_outbox BEFORE INSERT ON outbox FOR EACH ROW EXECUTE FUNCTION fixture_fail_outbox()`);
      });
    }
    try {
      await assert.rejects(recordFoundationPosting(db,fresh),/fixture outbox failure/);
      assert.deepEqual(await state(db),[1n,1n,3n,1n,1n]);
    } finally {
      if(db.dialect==='sqlite') await db.transaction(tx=>tx.execute(sql`DROP TRIGGER fixture_fail_outbox`));
      else await db.transaction(async tx=>{
        await tx.execute(sql`DROP TRIGGER fixture_fail_outbox ON outbox`);
        await tx.execute(sql`DROP FUNCTION fixture_fail_outbox()`);
      });
    }
    assert.equal((await recordFoundationPosting(db,fresh)).reused,false);
    assert.deepEqual(await state(db),[2n,2n,6n,2n,2n]);
  });
  await t.test('[示例] same command concurrent across independent connection handles records once',async()=>{
    const fresh=await seed(db,sample),other=fixture.fork();
    const results=await Promise.all(Array.from({length:6},(_,index)=>recordFoundationPosting(index%2===0?db:other,fresh)));
    assert.equal(results.filter(r=>!r.reused).length,1);
    assert.equal(new Set(results.map(r=>r.postingId)).size,1);
    assert.deepEqual(await state(db),[3n,3n,9n,3n,3n]);
  });
  await t.test('[示例] migration repeat preserves committed data and hashes',async()=>{
    await fixture.migrate();
    assert.deepEqual(await state(db),[3n,3n,9n,3n,3n]);
    if(db.dialect==='sqlite') assert.equal((await db.read(sql`PRAGMA foreign_key_check`)).length,0);
  });
}
