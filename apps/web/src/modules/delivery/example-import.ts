// Offline fixture UI only. No API, store, file persistence or actual customer master data.
import { exampleHeaders, prepareExampleImport, resolveOrder, type PreviewContext, type Headers } from '../../../../../packages/domain/src/delivery/import-preview/preflight';
export { exampleHeaders, type Headers };
export { readExampleCsv } from '../../../../../packages/domain/src/delivery/import-preview/csv';
const templateContext = {
  scope: { companyId: 'EXAMPLE-COMPANY', projectId: 'EXAMPLE-PROJECT', warehouseId: 'EXAMPLE-WAREHOUSE', sourceNamespace: 'EXAMPLE-CSV' },
  mappings: [
    { customer: 'C-01', sku: 'S-01', unit: '箱', customerId: '[示例]客户01', skuId: '[示例]商品01', unitId: '箱' },
    { customer: 'C-01', sku: 'S-02', unit: '袋', customerId: '[示例]客户01', skuId: '[示例]商品02', unitId: '袋' },
  ],
};
export const sample = Object.values(exampleHeaders).join(',') + '\n[示例]订单-01,1,C-01,S-01,箱,2.125,10.00\n[示例]订单-01,2,C-01,S-02,袋,1,2.10\n[示例]订单-02,1,C-01,S-03,箱,3,10.00';
export async function preview(bytes: ArrayBuffer, headers: Headers, known: PreviewContext['known']) {
  const context: PreviewContext = { ...templateContext, known };
  const prepared = prepareExampleImport(new Uint8Array(bytes), context, headers);
  function digest(data: ArrayBuffer) {
    return crypto.subtle.digest('SHA-256', data).then(result => Array.from(new Uint8Array(result), x => x.toString(16).padStart(2,'0')).join(''));
  }
  const hashText = (value: string) => digest(new TextEncoder().encode(value).buffer);
  const orders = await Promise.all(prepared.orders.map(async o =>
    resolveOrder(o, await hashText(o.identityInput), await hashText(o.digestInput), context)));
  return { ...prepared, fileDigest: await digest(bytes), orders };
}
