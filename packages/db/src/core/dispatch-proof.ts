import type {Row} from './compliance-rule.js';
import {fieldBigInt} from '../connection.js';
import {EvidenceError} from './evidence-storage.js';
export interface DispatchProofBinding{moveId:string;dispatchId:string;transitLineId:string;orgId:string;projectId:string;layerId:string;lotId:string;dispositionId:string;slot:string;recordId:string|null;version:string|null;revision:string|null;attachmentId:string;uploaderId:string;sha256:string;byteLength:string}
const uuid=(v:unknown)=>{if(typeof v!=='string'||!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v))throw new EvidenceError(503);return v;};
export function verifiedProof(r:Row):DispatchProofBinding{
 if(r.verified!==1&&r.verified!==1n)throw new EvidenceError(503);
 return {moveId:uuid(r.move_id),dispatchId:uuid(r.dispatch_id),transitLineId:uuid(r.transit_id),orgId:uuid(r.org_id),projectId:uuid(r.project_id),layerId:uuid(r.layer_id),lotId:uuid(r.lot_id),dispositionId:uuid(r.disposition_id),slot:String(r.slot),recordId:r.record_id===null?null:uuid(r.record_id),version:r.evidence_version===null?null:fieldBigInt(r.evidence_version).toString(),revision:r.revision===null?null:fieldBigInt(r.revision).toString(),attachmentId:uuid(r.attachment_id),uploaderId:uuid(r.uploader_id),sha256:String(r.content_hash),byteLength:fieldBigInt(r.byte_length).toString()};
}
