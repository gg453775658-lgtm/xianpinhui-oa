import {test} from 'node:test';
import {createSQLiteFixture} from '../../packages/db/dist/fixture.js';
import {runHistoricalDraftUpgrade} from './historical-draft-upgrade-suite.mjs';
test('[示例] SQLite populated 023→024→025 retains manual sale and prior feature decision',async t=>runHistoricalDraftUpgrade(t,await createSQLiteFixture({throughInvoiceMatching:true})));
