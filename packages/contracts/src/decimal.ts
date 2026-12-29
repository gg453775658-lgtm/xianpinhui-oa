/** Canonical API decimal-integer string <-> signed DB int64. No floating point. */
const MIN_INT64 = -(1n << 63n);
const MAX_INT64 = (1n << 63n) - 1n;

function checkInt64(value: bigint): bigint {
  if (typeof value !== 'bigint') throw new TypeError('Expected bigint');
  if (value < MIN_INT64 || value > MAX_INT64) throw new RangeError('Outside signed int64');
  return value;
}

export function parseInt64(value: unknown): bigint {
  if (typeof value !== 'string' || value.length > 20 || value.trim() !== value || !/^(?:0|-?[1-9][0-9]*)$/.test(value)) {
    throw new TypeError('Expected canonical decimal-integer string');
  }
  return checkInt64(BigInt(value));
}

export function parseNonNegativeInt64(value: unknown): bigint {
  const integer = parseInt64(value);
  if (integer < 0n) throw new RangeError('Negative business value');
  return integer;
}

export function formatInt64(value: bigint): string {
  return checkInt64(value).toString(10);
}
