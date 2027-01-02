Integrate on the combined final-test branch in tests/postgres.dbtest.mjs (do not separately modify that shared file in this candidate):
```js
import {runSupplierReceiptPerformance} from './core/supplier-receipt-performance-suite.mjs';
test('PostgreSQL [示例] supplier receipt facts: date denominator, independent disposition, scope and immutable history',async t=>runSupplierReceiptPerformance(t,await createPostgresFixture()));
```
The SQLite test has a real recursive discovery entry. Both use fresh complete fixture and all normal write/read services. All tests are unexecuted in this candidate. The >1000 complete facts capacity path and separate all-immediate-reject-only sample are still in manual acceptance, not claimed by these tests.

Combined final-test candidate based on 09929c6: both entries are registered exactly once. No acceptance execution or certification yet.
