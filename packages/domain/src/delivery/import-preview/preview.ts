import { createHash } from 'node:crypto';
import { exampleHeaders, prepareExampleImport, resolveOrder, type PreviewContext, type Headers } from './preflight.js';
export { exampleHeaders } from './preflight.js';
export type { PreviewContext, Headers, CandidateLine } from './preflight.js';
const hash = (value: string|Uint8Array) => createHash('sha256').update(value).digest('hex');
export function previewExampleImport(bytes: Uint8Array, context: PreviewContext, headerMap: Headers = exampleHeaders) {
  const prepared = prepareExampleImport(bytes, context, headerMap);
  return { ...prepared, fileDigest: hash(bytes), orders: prepared.orders.map(o =>
    resolveOrder(o, hash(o.identityInput), hash(o.digestInput), context)) };
}
