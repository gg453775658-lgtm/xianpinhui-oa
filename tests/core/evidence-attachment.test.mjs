import test from 'node:test';
import {createSQLiteFixture} from '../../packages/db/dist/fixture.js';
import {runEvidenceSuite,runEvidenceCapacity,runEvidenceUpgrade} from './evidence-attachment-suite.mjs';
test('SQLite actual 00800 immutable safe evidence originals, scoped two-channel HTTP and offline copied references',async t=>runEvidenceSuite(t,await createSQLiteFixture(),createSQLiteFixture));
test('SQLite actual isolated bounded evidence store',async t=>runEvidenceCapacity(t,createSQLiteFixture));
test('SQLite actual nonempty 00700 upgrade: existing records and precise OWNER/PURCHASER invalidation',async t=>runEvidenceUpgrade(t,await createSQLiteFixture({throughWarehouse:true})));
