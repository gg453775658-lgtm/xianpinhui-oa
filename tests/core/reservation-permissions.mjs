// Exact schema17 delta: older historical-catalogue tests exclude these eight only.
export const roles17=Object.freeze({
 'stock.reservation.policy.read':['OWNER'], 'stock.reservation.policy.request':['OWNER'], 'stock.reservation.policy.review':['OWNER'],
 'stock.reservation.read':['OWNER','FINANCE','WAREHOUSE','SALESPERSON'], 'stock.reservation.request':['SALESPERSON'],
 'stock.reservation.cancel':['SALESPERSON'], 'stock.reservation.confirm':['WAREHOUSE'], 'stock.reservation.release':['WAREHOUSE']
});
export const holdAction=code=>Object.hasOwn(roles17,code);
