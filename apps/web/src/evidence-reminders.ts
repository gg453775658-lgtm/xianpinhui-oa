import type { EvidenceRecord } from './evidence-client';
export type ExpiryBand='EXPIRED'|'D7'|'D15'|'D30'|'UNKNOWN'|'FUTURE'|'LATER';
export type EvidenceFilter=ExpiryBand|'ALL'|'REVIEW';
export const expiryLabels:Record<EvidenceFilter,string>={
 ALL:'全部',REVIEW:'待独立审核',EXPIRED:'已失效',D7:'7天内',D15:'8–15天',D30:'16–30天',
 UNKNOWN:'效期待核',FUTURE:'尚未生效',LATER:'超过30天'
};
function calendarDay(raw:unknown):number|null{
 if(typeof raw!=='string'||!/^\d{4}-\d\d-\d\d$/.test(raw))return null;
 const ms=Date.parse(raw+'T00:00:00.000Z');
 return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===raw?ms/86400000:null;
}
export function expiryDays(row:EvidenceRecord,businessDay:string):number|null{
 const now=calendarDay(businessDay),end=calendarDay(row.endExclusive);
 return now===null||end===null?null:end-now;
}
export function expiryBand(row:EvidenceRecord,businessDay:string):ExpiryBand{
 if(row.dateState==='EXPIRED')return 'EXPIRED';
 if(row.dateState==='FUTURE')return 'FUTURE';
 const days=expiryDays(row,businessDay);
 if(row.dateState!=='CURRENT_PERIOD'||days===null||days<=0)return 'UNKNOWN';
 return days<=7?'D7':days<=15?'D15':days<=30?'D30':'LATER';
}
export function reviewPending(row:EvidenceRecord):boolean{return row.reviewState==='SUBMITTED';}
export function reminderText(row:EvidenceRecord,businessDay:string):string{
 const group=expiryBand(row,businessDay),days=expiryDays(row,businessDay);
 return ['D7','D15','D30','LATER'].includes(group)&&days!==null?'距失效日 '+days+' 天':expiryLabels[group];
}
