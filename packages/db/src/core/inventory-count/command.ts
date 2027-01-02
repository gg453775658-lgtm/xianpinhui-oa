import {d2date,d2enum,d2fail,d2id,d2int,d2object} from '../compliance-rule.js';
import {sourceKinds,reasons} from './facts.js';
function hasTitleControl(text:string){
 for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);if(c<=0x1f||c===0x7f)return true;}
 return false;
}
export type Operation='CREATE'|'PRIMARY'|'SECONDARY'|'REVIEW'|'CANCEL';
export function command(op:Operation,raw:unknown){
 if(op==='CREATE'){
  const b=d2object(raw,['title','sourceRefs','primaryAssigneeId','secondaryAssigneeId']);
  if(typeof b.title!=='string'||!b.title.trim()||b.title.trim().length>80||hasTitleControl(b.title))d2fail(400);
  const primary=d2id(b.primaryAssigneeId),secondary=d2id(b.secondaryAssigneeId);
  if(primary===secondary)d2fail(422);
  if(!Array.isArray(b.sourceRefs)||b.sourceRefs.length<1||b.sourceRefs.length>200)d2fail(400);
  const refs=b.sourceRefs.map(x=>{const a=d2object(x,['sourceKind','sourceLayerId']);return {sourceKind:d2enum(a.sourceKind,sourceKinds),sourceLayerId:d2id(a.sourceLayerId)};}).sort((a,b)=>(a.sourceKind+a.sourceLayerId).localeCompare(b.sourceKind+b.sourceLayerId));
  if(new Set(refs.map(x=>x.sourceKind+x.sourceLayerId)).size!==refs.length)d2fail(422);
  return {op,title:b.title.trim(),primary,secondary,refs} as const;
 }
 if(op==='PRIMARY'||op==='SECONDARY'){
  const b=d2object(raw,['expectedVersion','actualCountDay','counts'],['reasonCode']);
  if(!Array.isArray(b.counts)||b.counts.length<1||b.counts.length>200)d2fail(400);
  const counts=b.counts.map(x=>{const a=d2object(x,['lineId','observedQtyE3']);return {id:d2id(a.lineId),qty:d2int(a.observedQtyE3,true)};}).sort((a,b)=>a.id.localeCompare(b.id));
  if(new Set(counts.map(x=>x.id)).size!==counts.length)d2fail(422);
  return {op,ver:d2int(b.expectedVersion),day:d2date(b.actualCountDay),counts,reason:b.reasonCode===undefined?null:d2enum(b.reasonCode,reasons)} as const;
 }
 const b=d2object(raw,['expectedVersion'],['reasonCode']);
 return {op,ver:d2int(b.expectedVersion),reason:b.reasonCode===undefined?null:d2enum(b.reasonCode,reasons)} as const;
}
