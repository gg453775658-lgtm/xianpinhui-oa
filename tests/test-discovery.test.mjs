import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

function withFixture(run) {
  const cwd = mkdtempSync(join(tmpdir(), 'xph-test-discovery-'));
  try {
    mkdirSync(join(cwd, 'tests'));
    function writeCase(relativePath, name, fails = false) {
      const path = join(cwd, 'tests', relativePath);
      writeFileSync(path, [
        "import test from 'node:test';",
        "import assert from 'node:assert/strict';",
        // All fixture names, bodies, and paths are fixed below.
        `test(${JSON.stringify(name)}, () => assert.equal(1, ${fails ? 2 : 1}));`,
        '',
      ].join('\n'), 'utf8');
    }
    function execute() {
      // The outer node:test runner sets this internal child-process marker.
      // A standalone child run must perform its own discovery and report TAP.
      const env = { ...process.env };
      delete env.NODE_TEST_CONTEXT;
      const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 'tests/**/*.test.mjs'], {
        cwd, env, encoding: 'utf8', timeout: 15000, shell: false,
      });
      assert.ifError(result.error);
      assert.equal(result.signal, null);
      return result;
    }
    run({ cwd, writeCase, execute });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

test('recursive discovery retains root tests when the zone directories are absent or empty', () => {
  withFixture(({ cwd, writeCase, execute }) => {
    writeCase('root.test.mjs', 'FIXTURE_ROOT');
    const withoutZones = execute();
    assert.equal(withoutZones.status, 0, withoutZones.stdout + withoutZones.stderr);
    assert.match(withoutZones.stdout, /ok 1 - FIXTURE_ROOT\b/);
    assert.match(withoutZones.stdout, /^# tests 1$/m);
    for (const zone of ['core', 'delivery', 'smart']) {
      mkdirSync(join(cwd, 'tests', zone));
      assert.equal(execute().status, 0);
    }
    const result = execute();
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /ok 1 - FIXTURE_ROOT\b/);
    assert.match(result.stdout, /^# tests 1$/m);
  });
});

test('recursive discovery executes all root, core, delivery, smart and deeper tests', () => {
  withFixture(({ cwd, writeCase, execute }) => {
    writeCase('root.test.mjs', 'FIXTURE_ROOT');
    for (const zone of ['core', 'delivery', 'smart']) {
      mkdirSync(join(cwd, 'tests', zone));
      writeCase(`${zone}/zone.test.mjs`, `FIXTURE_${zone.toUpperCase()}`);
    }
    mkdirSync(join(cwd, 'tests', 'delivery', 'nested'));
    writeCase('delivery/nested/deep.test.mjs', 'FIXTURE_DEEP');
    const result = execute();
    assert.equal(result.status, 0, result.stdout + result.stderr);
    for (const name of ['ROOT', 'CORE', 'DELIVERY', 'SMART', 'DEEP']) {
      assert.match(result.stdout, new RegExp(`^ok \\d+ - FIXTURE_${name}$`, 'm'));
    }
    assert.match(result.stdout, /^# tests 5$/m);
    assert.match(result.stdout, /^# fail 0$/m);
  });
});

test('nested failing fixture makes the same recursive test command fail nonzero', () => {
  withFixture(({ cwd, writeCase, execute }) => {
    writeCase('root.test.mjs', 'FIXTURE_ROOT');
    mkdirSync(join(cwd, 'tests', 'delivery'));
    writeCase('delivery/failing.test.mjs', 'FIXTURE_EXPECTED_FAILURE', true);
    const result = execute();
    assert.equal(typeof result.status, 'number');
    assert.notEqual(result.status, 0);
    assert.match(result.stdout, /^not ok \d+ - FIXTURE_EXPECTED_FAILURE$/m);
    assert.match(result.stdout, /^# tests 2$/m);
    assert.match(result.stdout, /^# fail 1$/m);
  });
});
