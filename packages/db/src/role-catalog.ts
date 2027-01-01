// Versioned, fixed system metadata. These are permissions, never evidence of approval or food safety.
export const ROLE_CODES = Object.freeze(["OWNER","FINANCE","ADMIN","WAREHOUSE","PURCHASER","SALESPERSON"] as const);
export type RoleCode = typeof ROLE_CODES[number];
type Scope = 'ORG' | 'PROJECT' | 'PROJECT_WAREHOUSE';
type Separation = 'NONE' | 'REVIEW' | 'POST';
type Profile = 'NONE' | 'STAFF' | 'AUDIT' | 'SUPPLIER' | 'PURCHASE' | 'PAYABLE_PROGRESS' | 'RECEIPT' | 'INVENTORY' | 'SALES' | 'DELIVERY' | 'RECEIVABLE' | 'PAYABLE' | 'INVOICE' | 'LEDGER' | 'MASTER_PROJECT' | 'MASTER_CUSTOMER' | 'MASTER_PROJECT_ADMIN' | 'MASTER_CUSTOMER_ADMIN' | 'MASTER_SKU' | 'MASTER_SKU_ADMIN' | 'MASTER_PARTY_ADMIN' | 'MASTER_WAREHOUSE' | 'MASTER_WAREHOUSE_ADMIN' | 'EVIDENCE_ATTACHMENT' | 'EVIDENCE_RECORD' | 'FEATURE_CONFIG' | 'COMPLIANCE_RULE' | 'RECEIPT_DISPOSITION' | 'GRADE_CATALOG' | 'GRADE_ASSIGNMENT' | 'SHELF_POLICY' | 'RESERVATION' | 'STOCK_DISPATCH' | 'DELIVERY_SIGNATURE' | 'DELIVERY_REFUSAL' | 'REJECTED_RETURN';
type ActionDefinition = Readonly<{
  scope: Scope; roles: readonly RoleCode[]; separation: Separation; own: boolean; profile: Profile;
}>;
const catalog = {
  'stock.reservation.policy.read': {scope:'PROJECT',roles:['OWNER'],separation:'NONE',own:false,profile:'SHELF_POLICY'},
  'stock.reservation.policy.request': {scope:'PROJECT',roles:['OWNER'],separation:'NONE',own:false,profile:'NONE'},
  'stock.reservation.policy.review': {scope:'PROJECT',roles:['OWNER'],separation:'REVIEW',own:false,profile:'NONE'},
  'stock.reservation.read': {scope:'PROJECT_WAREHOUSE',roles:['OWNER', 'FINANCE', 'WAREHOUSE', 'SALESPERSON'],separation:'NONE',own:false,profile:'RESERVATION'},
  'stock.reservation.request': {scope:'PROJECT_WAREHOUSE',roles:['SALESPERSON'],separation:'NONE',own:false,profile:'NONE'},
  'stock.reservation.cancel': {scope:'PROJECT_WAREHOUSE',roles:['SALESPERSON'],separation:'NONE',own:true,profile:'NONE'},
  'stock.reservation.confirm': {scope:'PROJECT_WAREHOUSE',roles:['WAREHOUSE'],separation:'REVIEW',own:false,profile:'NONE'},
  'stock.reservation.release': {scope:'PROJECT_WAREHOUSE',roles:['WAREHOUSE'],separation:'NONE',own:false,profile:'NONE'},
  'customer.grade.catalog.read': { scope: 'ORG', roles: ["OWNER"], separation: 'NONE', own: false, profile: 'GRADE_CATALOG' },
  'customer.grade.catalog.request': { scope: 'ORG', roles: ["OWNER"], separation: 'NONE', own: false, profile: 'NONE' },
  'customer.grade.catalog.review': { scope: 'ORG', roles: ["OWNER"], separation: 'REVIEW', own: false, profile: 'NONE' },
  'customer.grade.assignment.read': { scope: 'PROJECT', roles: ["OWNER","FINANCE","SALESPERSON"], separation: 'NONE', own: false, profile: 'GRADE_ASSIGNMENT' },
  'customer.grade.assignment.request': { scope: 'PROJECT', roles: ["OWNER"], separation: 'NONE', own: false, profile: 'NONE' },
  'customer.grade.assignment.review': { scope: 'PROJECT', roles: ["OWNER"], separation: 'REVIEW', own: false, profile: 'NONE' },
  'master.project.read': { scope: 'PROJECT', roles: ROLE_CODES, separation: 'NONE', own: false, profile: 'MASTER_PROJECT' },
  'master.customer.read': { scope: 'PROJECT', roles: ["OWNER","FINANCE","SALESPERSON"], separation: 'NONE', own: false, profile: 'MASTER_CUSTOMER' },
  'master.project.maintain': { scope: 'ORG', roles: ["OWNER"], separation: 'NONE', own: false, profile: 'MASTER_PROJECT_ADMIN' },
  'master.customer.maintain': { scope: 'ORG', roles: ["OWNER"], separation: 'NONE', own: false, profile: 'MASTER_CUSTOMER_ADMIN' },
  'master.sku.read': { scope: 'PROJECT', roles: ROLE_CODES, separation: 'NONE', own: false, profile: 'MASTER_SKU' },
  'master.sku.maintain': { scope: 'ORG', roles: ["OWNER"], separation: 'NONE', own: false, profile: 'MASTER_SKU_ADMIN' },
  'master.party.maintain': { scope: 'ORG', roles: ["OWNER"], separation: 'NONE', own: false, profile: 'MASTER_PARTY_ADMIN' },
  'master.warehouse.read': { scope: 'PROJECT_WAREHOUSE', roles: ["OWNER","FINANCE","WAREHOUSE","PURCHASER","SALESPERSON"], separation: 'NONE', own: false, profile: 'MASTER_WAREHOUSE' },
  'master.warehouse.maintain': { scope: 'ORG', roles: ["OWNER"], separation: 'NONE', own: false, profile: 'MASTER_WAREHOUSE_ADMIN' },
  'staff.read': { scope: 'ORG', roles: ["OWNER","ADMIN"], separation: 'NONE', own: false, profile: 'STAFF' },
  'staff.maintain': { scope: 'ORG', roles: ["ADMIN"], separation: 'NONE', own: false, profile: 'NONE' },
  'credential.archive': { scope: 'ORG', roles: ["ADMIN"], separation: 'NONE', own: false, profile: 'NONE' },
  'credential.review': { scope: 'ORG', roles: ["ADMIN"], separation: 'REVIEW', own: false, profile: 'NONE' },
  'role.grant.request': { scope: 'ORG', roles: ["OWNER"], separation: 'NONE', own: false, profile: 'NONE' },
  'role.grant.approve': { scope: 'ORG', roles: ["OWNER"], separation: 'REVIEW', own: false, profile: 'NONE' },
  'backup.request': { scope: 'ORG', roles: ["OWNER"], separation: 'NONE', own: false, profile: 'NONE' },
  'backup.approve': { scope: 'ORG', roles: ["OWNER"], separation: 'REVIEW', own: false, profile: 'NONE' },
  'audit.company.read': { scope: 'ORG', roles: ["OWNER"], separation: 'NONE', own: false, profile: 'AUDIT' },
  'supplier.read': { scope: 'PROJECT', roles: ["OWNER","PURCHASER"], separation: 'NONE', own: false, profile: 'SUPPLIER' },
  'supplier.maintain': { scope: 'PROJECT', roles: ["PURCHASER"], separation: 'NONE', own: false, profile: 'NONE' },
  'evidence.record.read': { scope: 'PROJECT', roles: ["OWNER","PURCHASER","ADMIN"], separation: 'NONE', own: false, profile: 'EVIDENCE_RECORD' },
  'evidence.attachment.read': { scope: 'PROJECT', roles: ["OWNER","PURCHASER"], separation: 'NONE', own: false, profile: 'EVIDENCE_ATTACHMENT' },
  'evidence.write': { scope: 'PROJECT', roles: ["PURCHASER"], separation: 'NONE', own: false, profile: 'NONE' },
  'evidence.review': { scope: 'PROJECT', roles: ["ADMIN"], separation: 'REVIEW', own: false, profile: 'NONE' },
  'purchase.read': { scope: 'PROJECT', roles: ["OWNER","FINANCE","PURCHASER"], separation: 'NONE', own: false, profile: 'PURCHASE' },
  'purchase.create': { scope: 'PROJECT', roles: ["PURCHASER"], separation: 'NONE', own: false, profile: 'NONE' },
  'purchase.approve': { scope: 'PROJECT', roles: ["OWNER"], separation: 'REVIEW', own: false, profile: 'NONE' },
  'purchase.payableProgress': { scope: 'PROJECT', roles: ["PURCHASER"], separation: 'NONE', own: true, profile: 'PAYABLE_PROGRESS' },
  'receipt.read': { scope: 'PROJECT_WAREHOUSE', roles: ["OWNER","FINANCE","WAREHOUSE","PURCHASER"], separation: 'NONE', own: false, profile: 'RECEIPT' },
  'receipt.record': { scope: 'PROJECT_WAREHOUSE', roles: ["WAREHOUSE"], separation: 'NONE', own: false, profile: 'NONE' },
  'receipt.approve': { scope: 'PROJECT_WAREHOUSE', roles: ["OWNER"], separation: 'REVIEW', own: false, profile: 'NONE' },
  'compliance.policy.read': {scope:'PROJECT',roles:["OWNER"],separation:'NONE',own:false,profile:'COMPLIANCE_RULE'},
  'compliance.policy.request': {scope:'PROJECT',roles:["OWNER"],separation:'NONE',own:false,profile:'NONE'},
  'compliance.policy.review': {scope:'PROJECT',roles:["OWNER"],separation:'REVIEW',own:false,profile:'NONE'},
  'receipt.disposition.read': {scope:'PROJECT_WAREHOUSE',roles:["OWNER","FINANCE","ADMIN","WAREHOUSE","PURCHASER"],separation:'NONE',own:false,profile:'RECEIPT_DISPOSITION'},
  'receipt.disposition.quality.review': {scope:'PROJECT_WAREHOUSE',roles:["ADMIN"],separation:'REVIEW',own:false,profile:'NONE'},
  'receipt.disposition.finance.review': {scope:'PROJECT_WAREHOUSE',roles:["FINANCE"],separation:'REVIEW',own:false,profile:'NONE'},
  'inventory.read': { scope: 'PROJECT_WAREHOUSE', roles: ["OWNER","FINANCE","WAREHOUSE"], separation: 'NONE', own: false, profile: 'INVENTORY' },
  'stock.release': { scope: 'PROJECT_WAREHOUSE', roles: ["WAREHOUSE"], separation: 'POST', own: false, profile: 'NONE' },
  'stock.dispatch.read': {scope:'PROJECT_WAREHOUSE',roles:['OWNER','FINANCE','WAREHOUSE','SALESPERSON'],separation:'NONE',own:false,profile:'STOCK_DISPATCH'},
  'stock.dispatch': { scope: 'PROJECT_WAREHOUSE', roles: ["WAREHOUSE"], separation: 'POST', own: false, profile: 'NONE' },
  'stock.transfer': { scope: 'PROJECT_WAREHOUSE', roles: ["WAREHOUSE"], separation: 'POST', own: false, profile: 'NONE' },
  'sales.read': { scope: 'PROJECT', roles: ["OWNER","FINANCE","SALESPERSON"], separation: 'NONE', own: false, profile: 'SALES' },
  'sales.create': { scope: 'PROJECT', roles: ["SALESPERSON"], separation: 'NONE', own: false, profile: 'NONE' },
  'sales.approve': { scope: 'PROJECT', roles: ["OWNER"], separation: 'REVIEW', own: false, profile: 'NONE' },
  'delivery.read': { scope: 'PROJECT_WAREHOUSE', roles: ["OWNER","FINANCE","WAREHOUSE","SALESPERSON"], separation: 'NONE', own: false, profile: 'DELIVERY' },
  'delivery.draft': { scope: 'PROJECT', roles: ["SALESPERSON"], separation: 'NONE', own: false, profile: 'NONE' },
  'delivery.print': { scope: 'PROJECT_WAREHOUSE', roles: ["OWNER","WAREHOUSE","SALESPERSON"], separation: 'NONE', own: false, profile: 'DELIVERY' },
  'delivery.signature.read': {scope:'PROJECT_WAREHOUSE',roles:['OWNER','FINANCE','WAREHOUSE','SALESPERSON'],separation:'NONE',own:false,profile:'DELIVERY_SIGNATURE'},
  'delivery.signature.review': {scope:'PROJECT_WAREHOUSE',roles:['OWNER'],separation:'REVIEW',own:false,profile:'NONE'},
  'delivery.refusal.read': {scope:'PROJECT_WAREHOUSE',roles:['OWNER','FINANCE','WAREHOUSE','SALESPERSON'],separation:'NONE',own:false,profile:'DELIVERY_REFUSAL'},
  'delivery.refusal.request': {scope:'PROJECT_WAREHOUSE',roles:['WAREHOUSE','SALESPERSON'],separation:'NONE',own:false,profile:'NONE'},
  'delivery.refusal.review': {scope:'PROJECT_WAREHOUSE',roles:['OWNER'],separation:'REVIEW',own:false,profile:'NONE'},
  'stock.rejectedReturn.read': {scope:'PROJECT_WAREHOUSE',roles:['OWNER','FINANCE','WAREHOUSE','SALESPERSON'],separation:'NONE',own:false,profile:'REJECTED_RETURN'},
  'stock.rejectedReturn.record': {scope:'PROJECT_WAREHOUSE',roles:['WAREHOUSE'],separation:'NONE',own:false,profile:'NONE'},
  'stock.rejectedReturn.review': {scope:'PROJECT_WAREHOUSE',roles:['OWNER'],separation:'REVIEW',own:false,profile:'NONE'},
  'stock.rejectedReturn.post': {scope:'PROJECT_WAREHOUSE',roles:['WAREHOUSE'],separation:'POST',own:false,profile:'NONE'},
  'delivery.signature.post': {scope:'PROJECT_WAREHOUSE',roles:['FINANCE'],separation:'POST',own:false,profile:'NONE'},
  'delivery.sign': { scope: 'PROJECT_WAREHOUSE', roles: ["WAREHOUSE","SALESPERSON"], separation: 'NONE', own: false, profile: 'NONE' },
  'receivable.read': { scope: 'PROJECT', roles: ["OWNER","FINANCE","SALESPERSON"], separation: 'NONE', own: false, profile: 'RECEIVABLE' },
  'payable.read': { scope: 'PROJECT', roles: ["OWNER","FINANCE"], separation: 'NONE', own: false, profile: 'PAYABLE' },
  'cash.record': { scope: 'PROJECT', roles: ["FINANCE"], separation: 'NONE', own: false, profile: 'NONE' },
  'cash.allocate': { scope: 'PROJECT', roles: ["FINANCE"], separation: 'POST', own: false, profile: 'NONE' },
  'cash.allocation.reverse': { scope: 'PROJECT', roles: ["FINANCE"], separation: 'POST', own: false, profile: 'NONE' },
  'invoice.read': { scope: 'PROJECT', roles: ["OWNER","FINANCE"], separation: 'NONE', own: false, profile: 'INVOICE' },
  'invoice.match': { scope: 'PROJECT', roles: ["FINANCE"], separation: 'POST', own: false, profile: 'NONE' },
  'project.ledger.read': { scope: 'PROJECT', roles: ["OWNER","FINANCE"], separation: 'NONE', own: false, profile: 'LEDGER' },
  'audit.finance.read': { scope: 'PROJECT', roles: ["OWNER","FINANCE"], separation: 'NONE', own: false, profile: 'AUDIT' },
  'feature.config.read': { scope: 'ORG', roles: ["OWNER"], separation: 'NONE', own: false, profile: 'FEATURE_CONFIG' },
  'feature.config.request': { scope: 'ORG', roles: ["OWNER"], separation: 'NONE', own: false, profile: 'NONE' },
  'feature.config.review': { scope: 'ORG', roles: ["OWNER"], separation: 'REVIEW', own: false, profile: 'NONE' },
  'stock.receive': { scope: 'PROJECT_WAREHOUSE', roles: ["WAREHOUSE"], separation: 'POST', own: false, profile: 'NONE' },
} as const satisfies Record<string,ActionDefinition>;

export type ActionCode = keyof typeof catalog;
export const ACTION_CODES = Object.freeze(Object.keys(catalog) as ActionCode[]);
export function isRoleCode(value: unknown): value is RoleCode {
  return typeof value==='string' && (ROLE_CODES as readonly string[]).includes(value);
}
export function definition(action: unknown): ActionDefinition | undefined {
  if (typeof action!=='string' || !Object.hasOwn(catalog,action)) return undefined;
  const source = catalog[action as ActionCode];
  // Do not let a caller mutate the shared runtime policy.
  return Object.freeze({...source,roles:Object.freeze([...source.roles])});
}
