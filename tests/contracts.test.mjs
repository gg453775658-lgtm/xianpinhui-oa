import test from 'node:test';
import assert from 'node:assert/strict';
import { parseInt64, parseNonNegativeInt64, formatInt64 } from '../packages/contracts/dist/index.js';

test('canonical signed int64 strings round-trip exactly at both DB bounds', () => {
  for (const value of ['0', '1', '-1', '9007199254740993', '9223372036854775807', '-9223372036854775808']) {
    assert.equal(formatInt64(parseInt64(value)), value);
  }
});

test('reject decimals, JS Number, noncanonical forms, missing and excessive values', () => {
  for (const bad of [0, 1n, undefined, null, {}, '', '01', '-0', '+1', ' 1', '1 ', '1.00', '1e3', '1\n', '１２', '999999999999999999999']) {
    assert.throws(() => parseInt64(bad), TypeError);
  }
  for (const bad of ['9223372036854775808', '-9223372036854775809']) {
    assert.throws(() => parseInt64(bad), RangeError);
  }
});

test('business values cannot be negative; formatting never silently rounds numbers', () => {
  assert.equal(parseNonNegativeInt64('0'), 0n);
  assert.equal(parseNonNegativeInt64('9223372036854775807'), 9223372036854775807n);
  assert.throws(() => parseNonNegativeInt64('-1'), RangeError);
  assert.throws(() => formatInt64(1), TypeError);
  assert.throws(() => formatInt64(9223372036854775808n), RangeError);
});
