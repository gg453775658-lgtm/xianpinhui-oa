// Exact schema17 delta: older historical-catalogue tests exclude these eight only.
export const roles17=Object.freeze({
 'stock.reservation.policy.read':['OWNER'], 'stock.reservation.policy.request':['OWNER'], 'stock.reservation.policy.review':['OWNER'],
 'stock.reservation.read':['OWNER','FINANCE','WAREHOUSE','SALESPERSON'], 'stock.reservation.request':['SALESPERSON'],
 'stock.reservation.cancel':['SALESPERSON'], 'stock.reservation.confirm':['WAREHOUSE'], 'stock.reservation.release':['WAREHOUSE']
});
export const holdAction=code=>Object.hasOwn(roles17,code);
// Single new read capability in 018; keep the exact 017 historical action list.
export const afterGradeAction=code=>holdAction(code)||code==='stock.dispatch.read'||signatureAction(code)||outcomeAction(code)||Object.hasOwn(roles21,code)||Object.hasOwn(roles22,code)||Object.hasOwn(roles23,code)||Object.hasOwn(roles26,code)||Object.hasOwn(roles27,code)||Object.hasOwn(roles29,code);

export const roles19=Object.freeze({'delivery.signature.read':['OWNER','FINANCE','WAREHOUSE','SALESPERSON'],'delivery.signature.review':['OWNER'],'delivery.signature.post':['FINANCE']});
export const signatureAction=code=>Object.hasOwn(roles19,code);

export const roles20=Object.freeze({'delivery.refusal.read':['OWNER','FINANCE','WAREHOUSE','SALESPERSON'],'delivery.refusal.request':['WAREHOUSE','SALESPERSON'],'delivery.refusal.review':['OWNER'],'stock.rejectedReturn.read':['OWNER','FINANCE','WAREHOUSE','SALESPERSON'],'stock.rejectedReturn.record':['WAREHOUSE'],'stock.rejectedReturn.review':['OWNER'],'stock.rejectedReturn.post':['WAREHOUSE']});
export const outcomeAction=code=>Object.hasOwn(roles20,code);


export const roles21=Object.freeze({
 'delivery.signedReturn.read':['OWNER','FINANCE','WAREHOUSE','SALESPERSON'],
 'delivery.signedReturn.request':['WAREHOUSE','FINANCE'],
 'delivery.signedReturn.review':['OWNER'],
 'delivery.signedReturn.post':['FINANCE'],
});

export const roles22=Object.freeze({
 'cash.registration.request':['FINANCE'],
 'cash.registration.review':['OWNER'],
 'cash.registration.post':['FINANCE'],
 'cash.registration.read':['OWNER','FINANCE'],
 'cash.allocation.request':['FINANCE'],
 'cash.allocation.review':['OWNER'],
 'cash.allocation.post':['FINANCE'],
 'cash.allocation.read':['OWNER','FINANCE'],
 'cash.allocation.reverse.request':['FINANCE'],
 'cash.allocation.reverse.review':['OWNER'],
 'cash.allocation.reverse.post':['FINANCE'],
});

export const roles23=Object.freeze({
 'invoice.register.read':['OWNER', 'FINANCE'],
 'invoice.register.request':['FINANCE'],
 'invoice.register.review':['OWNER'],
 'invoice.register.post':['FINANCE'],
 'invoice.match.read':['OWNER', 'FINANCE'],
 'invoice.match.request':['FINANCE'],
 'invoice.match.review':['OWNER'],
 'invoice.match.post':['FINANCE'],
 'invoice.match.reverse.read':['OWNER', 'FINANCE'],
 'invoice.match.reverse.request':['FINANCE'],
 'invoice.match.reverse.review':['OWNER'],
 'invoice.match.reverse.post':['FINANCE'],
});

export const roles26=Object.freeze({
 'quarantine.recheck.read':['OWNER','ADMIN','WAREHOUSE'],
 'quarantine.recheck.record':['WAREHOUSE'],
 'quarantine.recheck.review':['ADMIN']
});

export const roles27=Object.freeze({'inventory.count.read':['OWNER', 'FINANCE', 'WAREHOUSE'],'inventory.count.assign':['OWNER'],'inventory.count.record':['WAREHOUSE'],'inventory.count.review':['OWNER']});
export const roles29=Object.freeze({'delivery.pick.read':['OWNER', 'WAREHOUSE'],'delivery.pick.assign':['OWNER'],'delivery.pick.record':['WAREHOUSE'],'delivery.pick.review':['WAREHOUSE'],'delivery.trip.read':['OWNER', 'WAREHOUSE', 'SALESPERSON'],'delivery.trip.assign':['OWNER']});
