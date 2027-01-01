// Exact schema17 delta: older historical-catalogue tests exclude these eight only.
export const roles17=Object.freeze({
 'stock.reservation.policy.read':['OWNER'], 'stock.reservation.policy.request':['OWNER'], 'stock.reservation.policy.review':['OWNER'],
 'stock.reservation.read':['OWNER','FINANCE','WAREHOUSE','SALESPERSON'], 'stock.reservation.request':['SALESPERSON'],
 'stock.reservation.cancel':['SALESPERSON'], 'stock.reservation.confirm':['WAREHOUSE'], 'stock.reservation.release':['WAREHOUSE']
});
export const holdAction=code=>Object.hasOwn(roles17,code);
// Single new read capability in 018; keep the exact 017 historical action list.
export const afterGradeAction=code=>holdAction(code)||code==='stock.dispatch.read'||signatureAction(code)||outcomeAction(code);

export const roles19=Object.freeze({'delivery.signature.read':['OWNER','FINANCE','WAREHOUSE','SALESPERSON'],'delivery.signature.review':['OWNER'],'delivery.signature.post':['FINANCE']});
export const signatureAction=code=>Object.hasOwn(roles19,code);

export const roles20=Object.freeze({'delivery.refusal.read':['OWNER','FINANCE','WAREHOUSE','SALESPERSON'],'delivery.refusal.request':['WAREHOUSE','SALESPERSON'],'delivery.refusal.review':['OWNER'],'stock.rejectedReturn.read':['OWNER','FINANCE','WAREHOUSE','SALESPERSON'],'stock.rejectedReturn.record':['WAREHOUSE'],'stock.rejectedReturn.review':['OWNER'],'stock.rejectedReturn.post':['WAREHOUSE']});
export const outcomeAction=code=>Object.hasOwn(roles20,code);
