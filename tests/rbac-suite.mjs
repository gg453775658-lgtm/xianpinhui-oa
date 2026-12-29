import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  ACTION_CODES,ROLE_CODES,definition,authorize,requireAccess,loadEnabledSubject,
  projectAuthorizedRecord,AuthorizationDenied,readAuthorizedHeader,listAuthorizedHeaders,sql,fieldBigInt,
} from '../packages/db/dist/index.js';

export async function runRbacSuite(t,fixture) {
  const {db}=fixture;
  t.after(()=>fixture.close());
  const org=randomUUID(),otherOrg=randomUUID(),department=randomUUID();
  const p1=randomUUID(),p2=randomUUID(),p3=randomUUID(),w1=randomUUID(),w2=randomUUID(),w3=randomUUID();
  const ids=Object.fromEntries([...ROLE_CODES,'OWNER2','DUAL','NOROLE','DISABLED','FOREIGN'].map(role=>[role,randomUUID()]));
  const scope={orgId:org,projectIds:[p1]};
  const physical={...scope,warehouseIds:[w1]};
  const orgScope={orgId:org};
  const subjects={};
  const req=(action,specific=scope,extra={})=>({action,...specific,...extra});
  const decision=(role,request)=>db.transaction(tx=>authorize(tx,subjects[role],request));
  async function refresh(role) {
    subjects[role]=await db.transaction(tx=>loadEnabledSubject(tx,role==='FOREIGN'?otherOrg:org,ids[role]));
    return subjects[role];
  }
  const change=(query)=>db.transaction(tx=>tx.execute(query));

  await t.test('[示例] actual migration: no employees or assignments seeded; exact six-role catalog and permission pairs',async()=>{
    for(const name of ['organization','app_user','user_role','project_member','warehouse_member']) {
      // Static fixture-only table names, not supplied by an external caller.
      const q={sqlite:'SELECT COUNT(*) AS n FROM '+name,postgres:'SELECT COUNT(*) AS n FROM '+name,values:[]};
      assert.equal(fieldBigInt((await db.read(q))[0].n),0n,name);
    }
    assert.deepEqual((await db.read(sql`SELECT code FROM role ORDER BY code`)).map(r=>r.code),[...ROLE_CODES].sort());
    assert.deepEqual((await db.read(sql`SELECT code FROM permission ORDER BY code`)).map(r=>r.code),[...ACTION_CODES].sort());
    const pairs=(await db.read(sql`SELECT role_code,permission_code FROM role_permission ORDER BY role_code,permission_code`)).map(r=>r.role_code+':'+r.permission_code);
    assert.deepEqual(pairs.sort(),ACTION_CODES.flatMap(action=>definition(action).roles.map(role=>role+':'+action)).sort());
    await fixture.migrate();
    assert.equal((await db.read(sql`SELECT code FROM role`)).length,6);
  });

  await t.test('[示例] seed isolated identities and per-role project/warehouse ACLs; no credentials',async()=>{
    await db.transaction(async tx=>{
      for(const [id,code] of [[org,'EXAMPLE_ORG'],[otherOrg,'EXAMPLE_OTHER']]) await tx.execute(sql`INSERT INTO organization(id,code) VALUES(${id},${code})`);
      for(const [id,orgId,code] of [[p1,org,'EXAMPLE_P1'],[p2,org,'EXAMPLE_P2'],[p3,otherOrg,'EXAMPLE_P3']]) await tx.execute(sql`INSERT INTO project(id,org_id,code) VALUES(${id},${orgId},${code})`);
      for(const [id,orgId,code] of [[w1,org,'EXAMPLE_W1'],[w2,org,'EXAMPLE_W2'],[w3,otherOrg,'EXAMPLE_W3']]) await tx.execute(sql`INSERT INTO warehouse(id,org_id,code) VALUES(${id},${orgId},${code})`);
      await tx.execute(sql`INSERT INTO department(id,org_id,code) VALUES(${department},${org},'EXAMPLE_DEPT')`);
      for(const [role,id] of Object.entries(ids)) {
        const orgId=role==='FOREIGN'?otherOrg:org;
        await tx.execute(sql`INSERT INTO app_user(id,org_id,department_id,login,enabled) VALUES(${id},${orgId},${orgId===org?department:null},${'example_'+role.toLowerCase()},${role==='DISABLED'?0:1})`);
      }
      for(const role of [...ROLE_CODES,'OWNER2','FOREIGN','DISABLED']) {
        const orgId=role==='FOREIGN'?otherOrg:org;
        const code=role==='OWNER2'||role==='FOREIGN'||role==='DISABLED'?'OWNER':role;
        await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${orgId},${ids[role]},${code})`);
        if(!['OWNER','OWNER2','FOREIGN','DISABLED'].includes(role)) {
          await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${org},${ids[role]},${code},${p1})`);
          await tx.execute(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${org},${ids[role]},${code},${w1})`);
        }
      }
      for(const [role,project,warehouse] of [['FINANCE',p2,w2],['WAREHOUSE',p1,w1]]) {
        await tx.execute(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${org},${ids.DUAL},${role})`);
        await tx.execute(sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${org},${ids.DUAL},${role},${project})`);
        await tx.execute(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${org},${ids.DUAL},${role},${warehouse})`);
      }
    });
    for(const role of Object.keys(ids)) {
      const result=await refresh(role);
      assert.equal(Boolean(result),role!=='DISABLED',role);
    }
    assert(subjects.WAREHOUSE.authVersion>1n);
    assert.equal(await decision('NOROLE',req('purchase.read')),null);
  });

  await t.test('[示例] all six independent role principals: real allowed and denied decisions incl. default denial',async()=>{
    const positive=[
      ['OWNER',req('purchase.approve',scope,{makerId:ids.PURCHASER})],
      ['OWNER',req('project.ledger.read',{orgId:org,projectIds:[p2]})],
      ['FINANCE',req('cash.allocate',scope,{makerId:ids.SALESPERSON,approverId:ids.OWNER})],
      ['FINANCE',req('invoice.read')],
      ['ADMIN',req('staff.maintain',orgScope)],
      ['ADMIN',req('evidence.review',scope,{makerId:ids.PURCHASER})],
      ['WAREHOUSE',req('receipt.record',physical)],
      ['WAREHOUSE',req('stock.dispatch',physical,{makerId:ids.SALESPERSON,approverId:ids.OWNER})],
      ['PURCHASER',req('purchase.create')],
      ['PURCHASER',req('purchase.payableProgress',scope,{makerId:ids.PURCHASER})],
      ['SALESPERSON',req('sales.create')],
      ['SALESPERSON',req('receivable.read')],
      ['SALESPERSON',req('delivery.print',physical)],
    ];
    for(const [role,request] of positive) assert(await decision(role,request),role+' '+request.action);
    const negative=[
      ['OWNER',req('stock.release',physical,{makerId:ids.PURCHASER,approverId:ids.ADMIN})],
      ['OWNER',req('stock.forceRelease',physical)],
      ['FINANCE',req('role.grant.request',orgScope,{targetUserId:ids.ADMIN})],
      ['ADMIN',req('project.ledger.read')],
      ['ADMIN',req('role.grant.request',orgScope,{targetUserId:ids.FINANCE})],
      ['WAREHOUSE',req('cash.record')],
      ['WAREHOUSE',req('purchase.read')],
      ['PURCHASER',req('receivable.read')],
      ['PURCHASER',req('purchase.payableProgress',scope,{makerId:ids.SALESPERSON})],
      ['SALESPERSON',req('project.ledger.read')],
      ['SALESPERSON',req('cash.allocate',scope,{makerId:ids.PURCHASER,approverId:ids.OWNER})],
      ['NOROLE',req('staff.read',orgScope)],
      ['OWNER',req('__proto__',orgScope)],
      ['OWNER',req('toString',orgScope)],
    ];
    for(const [role,request] of negative) assert.equal(await decision(role,request),null,role+' '+request.action);
    await assert.rejects(db.transaction(tx=>requireAccess(tx,subjects.ADMIN,req('cash.record'))),error=>error instanceof AuthorizationDenied&&error.statusCode===403);
  });

  await t.test('[示例] cross-org, missing and multi-scope rejection; role-specific project and warehouse intersection',async()=>{
    for(const request of [
      req('inventory.read',{orgId:org,projectIds:[p1]}),
      req('inventory.read',{orgId:org,projectIds:[p1,p2],warehouseIds:[w1]}),
      req('inventory.read',{orgId:org,projectIds:[p1,p1],warehouseIds:[w1]}),
      req('inventory.read',{orgId:org,projectIds:[p1],warehouseIds:[w2]}),
      req('inventory.read',{orgId:otherOrg,projectIds:[p3],warehouseIds:[w3]}),
    ]) assert.equal(await decision('WAREHOUSE',request),null);
    for(const request of [
      req('inventory.read',{orgId:org,projectIds:[p3],warehouseIds:[w1]}),
      req('inventory.read',{orgId:org,projectIds:[p1],warehouseIds:[w3]}),
      req('inventory.read',{orgId:org,projectIds:[randomUUID()],warehouseIds:[w1]}),
      req('staff.read',{orgId:org,projectIds:[p1]}),
    ]) assert.equal(await decision('OWNER',request),null);
    assert.equal(await decision('FOREIGN',req('purchase.read')),null);
    assert.equal(await decision('DUAL',req('receipt.read',{orgId:org,projectIds:[p1],warehouseIds:[w2]})),null);
    assert.equal(await decision('DUAL',req('receipt.read',{orgId:org,projectIds:[p2],warehouseIds:[w1]})),null);
    assert.deepEqual((await decision('DUAL',req('receipt.read',physical))).roles,['WAREHOUSE']);
    assert.deepEqual((await decision('DUAL',req('receipt.read',{orgId:org,projectIds:[p2],warehouseIds:[w2]}))).roles,['FINANCE']);
    assert.equal(await decision('WAREHOUSE',req('stock.transfer',physical,{makerId:ids.PURCHASER,approverId:ids.OWNER})),null);
    assert.equal(await decision('WAREHOUSE',req('stock.transfer',{orgId:org,projectIds:[p1],warehouseIds:[w1,w2]},{makerId:ids.PURCHASER,approverId:ids.OWNER})),null);
  });

  await t.test('[示例] typed positive field projection rejects cross-scope, forged and cross-transaction grant; no nested secret/cost',async()=>{
    let oldGrant;
    const row={id:randomUUID(),orgId:org,projectId:p1,warehouseId:w1,profile:'RECEIPT',status:'DRAFT',
      quantityE3:1000n,purchasePriceE4:'12000',totalCents:'120',costCents:'99',grossProfitCents:'10',
      passwordHash:'[示例] masked',token:'[示例] masked',nested:{totalCents:'120'},
      skuId:{hidden:'[示例] masked'}};
    await db.transaction(async tx=>{
      const grant=await requireAccess(tx,subjects.DUAL,req('receipt.read',physical));
      oldGrant=grant;
      assert.deepEqual(projectAuthorizedRecord(tx,grant,row),{id:row.id,orgId:org,projectId:p1,warehouseId:w1,status:'DRAFT',quantityE3:'1000'});
      assert.throws(()=>projectAuthorizedRecord(tx,grant,{...row,orgId:otherOrg}),AuthorizationDenied);
      assert.throws(()=>projectAuthorizedRecord(tx,grant,{...row,projectId:p2}),AuthorizationDenied);
      assert.throws(()=>projectAuthorizedRecord(tx,grant,{...row,warehouseId:w2}),AuthorizationDenied);
      assert.throws(()=>projectAuthorizedRecord(tx,grant,{...row,profile:'PAYABLE'}),AuthorizationDenied);
      assert.throws(()=>projectAuthorizedRecord(tx,grant,{...row,quantityE3:'01'}),TypeError);
      assert.throws(()=>projectAuthorizedRecord(tx,grant,{...row,quantityE3:'9223372036854775808'}),RangeError);
      assert.throws(()=>projectAuthorizedRecord(tx,{...grant},row),AuthorizationDenied);
      const finance=await requireAccess(tx,subjects.FINANCE,req('receipt.read',physical));
      const dto=projectAuthorizedRecord(tx,finance,row);
      assert.equal(dto.purchasePriceE4,'12000');
      assert.equal(dto.totalCents,'120');
      assert.equal(dto.passwordHash,undefined);
      assert.equal(dto.nested,undefined);
      const own=await requireAccess(tx,subjects.PURCHASER,req('purchase.payableProgress',scope,{makerId:ids.PURCHASER}));
      assert.throws(()=>projectAuthorizedRecord(tx,own,{orgId:org,projectId:p1,profile:'PAYABLE_PROGRESS',makerId:ids.SALESPERSON,id:row.id}),AuthorizationDenied);
      assert.deepEqual(projectAuthorizedRecord(tx,own,{orgId:org,projectId:p1,profile:'PAYABLE_PROGRESS',makerId:ids.PURCHASER,outstandingCents:25n,cashAccount:'[示例] masked'}),{orgId:org,projectId:p1,outstandingCents:'25'});
    });
    await db.transaction(async tx=>assert.throws(()=>projectAuthorizedRecord(tx,oldGrant,row),AuthorizationDenied));
  });

  await t.test('[示例] real repository detail and paginated list/count use same authorised project; inaccessible/missing indistinguishable',async()=>{
    const a1=randomUUID(),a2=randomUUID(),b1=randomUUID(),c1=randomUUID(),q1=randomUUID();
    await db.transaction(async tx=>{
      for(const [id,o,p,kind,maker,no] of [
        [a1,org,p1,'SALES_ORDER',ids.SALESPERSON,'EXAMPLE_A1'],
        [a2,org,p1,'SALES_ORDER',ids.SALESPERSON,'EXAMPLE_A2'],
        [b1,org,p2,'SALES_ORDER',ids.SALESPERSON,'EXAMPLE_B1'],
        [c1,otherOrg,p3,'SALES_ORDER',ids.FOREIGN,'EXAMPLE_C1'],
        [q1,org,p1,'PURCHASE_ORDER',ids.PURCHASER,'EXAMPLE_Q1'],
      ]) await tx.execute(sql`INSERT INTO doc_header(id,org_id,project_id,doc_type,doc_no,status,version,maker_id,approver_id)
        VALUES(${id},${o},${p},${kind},${no},'DRAFT',1,${maker},NULL)`);
    });
    await db.transaction(async tx=>{
      assert.equal((await readAuthorizedHeader(tx,subjects.SALESPERSON,a1)).id,a1);
      for(const id of [b1,c1,q1,randomUUID()]) assert.equal(await readAuthorizedHeader(tx,subjects.SALESPERSON,id),null);
      assert.equal((await readAuthorizedHeader(tx,subjects.PURCHASER,q1)).id,q1);
      const page1=await listAuthorizedHeaders(tx,subjects.SALESPERSON,'SALES_ORDER',p1,1);
      const page2=await listAuthorizedHeaders(tx,subjects.SALESPERSON,'SALES_ORDER',p1,1,page1.items[0].id);
      assert.equal(page1.total,'2');
      assert.equal(page2.total,'2');
      assert.deepEqual([page1.items[0].id,page2.items[0].id],[a1,a2].sort());
      assert.equal((await listAuthorizedHeaders(tx,subjects.OWNER,'SALES_ORDER',p2)).total,'1');
      await assert.rejects(listAuthorizedHeaders(tx,subjects.SALESPERSON,'SALES_ORDER',p2),AuthorizationDenied);
      await assert.rejects(listAuthorizedHeaders(tx,subjects.SALESPERSON,'SALES_ORDER',p3),AuthorizationDenied);
      await assert.rejects(listAuthorizedHeaders(tx,subjects.SALESPERSON,'PURCHASE_ORDER',p1),AuthorizationDenied);
    });
  });

  await t.test('[示例] separation of duties and high permission checks, including self-grant and missing independent actors',async()=>{
    const owner=ids.OWNER,buyer=ids.PURCHASER,staff=ids.WAREHOUSE;
    for(const extra of [{},{makerId:owner},{makerId:ids.FOREIGN},{makerId:randomUUID()}]) assert.equal(await decision('OWNER',req('purchase.approve',scope,extra)),null);
    for(const extra of [{makerId:buyer},{makerId:staff,approverId:owner},{makerId:buyer,approverId:staff},{makerId:buyer,approverId:buyer},{makerId:buyer,approverId:ids.FOREIGN}]) assert.equal(await decision('WAREHOUSE',req('stock.dispatch',physical,extra)),null);
    assert(await decision('WAREHOUSE',req('stock.dispatch',physical,{makerId:buyer,approverId:owner})));
    assert.equal(await decision('OWNER',req('role.grant.request',orgScope,{targetUserId:owner})),null);
    assert.equal(await decision('OWNER',req('role.grant.request',orgScope,{targetUserId:ids.FOREIGN})),null);
    assert.equal(await decision('OWNER',req('role.grant.request',orgScope,{targetUserId:ids.DISABLED})),null);
    assert(await decision('OWNER',req('role.grant.request',orgScope,{targetUserId:buyer})));
    assert.equal(await decision('OWNER',req('role.grant.approve',orgScope,{targetUserId:buyer,makerId:owner})),null);
    assert.equal(await decision('OWNER2',req('role.grant.approve',orgScope,{targetUserId:owner,makerId:owner})),null);
    assert(await decision('OWNER2',req('role.grant.approve',orgScope,{targetUserId:buyer,makerId:owner})));
  });

  await t.test('[示例] committed changes invalidate old principals immediately; revoke-all and regrant do not restore scopes; rollback preserves version',async()=>{
    const subject=subjects.WAREHOUSE;
    // The other handle simulates an independent request, not a cached role object.
    await fixture.fork().transaction(tx=>tx.execute(sql`DELETE FROM warehouse_member WHERE org_id=${org} AND user_id=${ids.WAREHOUSE} AND role_code='WAREHOUSE' AND warehouse_id=${w1}`));
    assert.equal(await decision('WAREHOUSE',req('receipt.record',physical)),null);
    const fresh=await refresh('WAREHOUSE');
    assert(fresh.authVersion>subject.authVersion);
    assert.equal(await decision('WAREHOUSE',req('receipt.record',physical)),null);
    await change(sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${org},${ids.WAREHOUSE},'WAREHOUSE',${w1})`);
    await refresh('WAREHOUSE');
    assert(await decision('WAREHOUSE',req('receipt.record',physical)));
    const before=subjects.WAREHOUSE.authVersion;
    await assert.rejects(db.transaction(async tx=>{
      await tx.execute(sql`DELETE FROM user_role WHERE org_id=${org} AND user_id=${ids.WAREHOUSE} AND role_code='WAREHOUSE'`);
      throw new Error('fixture rollback');
    }),/fixture rollback/);
    assert.equal((await refresh('WAREHOUSE')).authVersion,before);
    assert(await decision('WAREHOUSE',req('receipt.record',physical)));
    await change(sql`DELETE FROM user_role WHERE org_id=${org} AND user_id=${ids.WAREHOUSE} AND role_code='WAREHOUSE'`);
    assert.equal(await decision('WAREHOUSE',req('receipt.record',physical)),null);
    await refresh('WAREHOUSE');
    assert.equal(await decision('WAREHOUSE',req('receipt.record',physical)),null);
    assert.equal((await db.read(sql`SELECT project_id FROM project_member WHERE org_id=${org} AND user_id=${ids.WAREHOUSE}`)).length,0);
    assert.equal((await db.read(sql`SELECT warehouse_id FROM warehouse_member WHERE org_id=${org} AND user_id=${ids.WAREHOUSE}`)).length,0);
    await change(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${org},${ids.WAREHOUSE},'WAREHOUSE')`);
    await refresh('WAREHOUSE');
    assert.equal(await decision('WAREHOUSE',req('receipt.record',physical)),null);
    const sales=subjects.SALESPERSON;
    await change(sql`UPDATE app_user SET enabled=0 WHERE org_id=${org} AND id=${ids.SALESPERSON}`);
    assert.equal(await decision('SALESPERSON',req('sales.create')),null);
    assert.equal(await refresh('SALESPERSON'),null);
    await change(sql`UPDATE app_user SET enabled=1 WHERE org_id=${org} AND id=${ids.SALESPERSON}`);
    assert.equal(await db.transaction(tx=>authorize(tx,sales,req('sales.create'))),null);
    assert((await refresh('SALESPERSON')).authVersion>sales.authVersion);
    assert(await decision('SALESPERSON',req('sales.create')));
  });

  await t.test('[示例] database constraints reject invalid identities, cross-org membership, catalogue edits and historical identity loss',async()=>{
    const version=(await refresh('OWNER')).authVersion;
    const attacks=[
      sql`INSERT INTO app_user(id,org_id,department_id,login,enabled) VALUES(${randomUUID()},${otherOrg},${department},'example_wrong_department',1)`,
      sql`INSERT INTO app_user(id,org_id,login,enabled) VALUES(${randomUUID()},${org},'EXAMPLE_UPPERCASE',1)`,
      sql`INSERT INTO app_user(id,org_id,login,enabled) VALUES(${randomUUID()},${org},'example_owner',1)`,
      sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${otherOrg},${ids.OWNER},'OWNER')`,
      sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${org},${ids.NOROLE},'SUPERUSER')`,
      sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${org},${ids.PURCHASER},'PURCHASER',${p3})`,
      sql`INSERT INTO warehouse_member(org_id,user_id,role_code,warehouse_id) VALUES(${org},${ids.PURCHASER},'PURCHASER',${w3})`,
      sql`INSERT INTO project_member(org_id,user_id,role_code,project_id) VALUES(${org},${ids.NOROLE},'FINANCE',${p1})`,
      sql`INSERT INTO role_permission(role_code,permission_code) VALUES('ADMIN','cash.record')`,
      sql`DELETE FROM role_permission WHERE role_code='OWNER' AND permission_code='staff.read'`,
      sql`UPDATE app_user SET auth_version=1 WHERE id=${ids.OWNER}`,
      sql`DELETE FROM app_user WHERE id=${ids.OWNER}`,
      sql`UPDATE user_role SET role_code='FINANCE' WHERE org_id=${org} AND user_id=${ids.PURCHASER}`,
    ];
    for(const attack of attacks) await assert.rejects(change(attack));
    if(db.dialect==='sqlite') {
      // Check defensive conflict guards even if a raw fixture connection disables recursive triggers.
      for(const attack of [
        sql`INSERT OR REPLACE INTO app_user(id,org_id,login,enabled) VALUES(${randomUUID()},${org},'example_owner',1)`,
        sql`INSERT OR REPLACE INTO user_role(org_id,user_id,role_code) VALUES(${org},${ids.OWNER},'OWNER')`,
        sql`INSERT OR REPLACE INTO project_member(org_id,user_id,role_code,project_id) VALUES(${org},${ids.PURCHASER},'PURCHASER',${p1})`,
      ]) await assert.rejects(db.transaction(async tx=>{await tx.execute(sql`PRAGMA recursive_triggers=OFF`);await tx.execute(attack);}));
    } else {
      await assert.rejects(change(sql`INSERT INTO user_role(org_id,user_id,role_code) VALUES(${org},${ids.OWNER},'OWNER') ON CONFLICT(org_id,user_id,role_code) DO UPDATE SET role_code='FINANCE'`));
    }
    assert.equal((await refresh('OWNER')).authVersion,version);
    assert(await decision('OWNER',req('staff.read',orgScope)));
    await fixture.migrate();
    assert.equal((await refresh('OWNER')).authVersion,version);
  });
}
