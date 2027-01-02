import { randomUUID, createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isAbsolute } from 'node:path';
import { readExampleCsv } from '@xph/domain';
import { DraftAccessError } from '../order-draft/capability.js';

export type Kind='DELIVERY_FILE'|'SMART_IMAGE';
export type Area=readonly [number,number,number,number];
export type SourceRow={ref:string;raw:string;physical:number|null;region:Area|null;cells?:readonly string[]};
export type Candidate={provider:string;status:string;headers?:readonly string[];rows:SourceRow[];size?:Area|readonly number[]};
export interface CaptureBody{warehouseId:string;customerId:string;mediaType:'text/csv'|'image/png'|'image/jpeg';originalBase64:string;
 namespace:string|null;externalRef:string|null;supersedes:null|{id:string;version:string};
 manualRows?:readonly {text:string;region:Area}[]}
export const invalid=(code:400|404|409|422|503=422):never=>{throw new DraftAccessError(code);};
export const sha=(data:Buffer|string)=>createHash('sha256').update(data).digest('hex');
const candidateRow=(raw:string,physical:number|null,region:Area|null):SourceRow=>({ref:randomUUID(),raw,physical,region});
export function bytesFor(kind:Kind,b:CaptureBody){
 const s=b.originalBase64;
 if(typeof s!=='string'||s.length===0||s.length>(kind==='DELIVERY_FILE'?349528:5592408)||s.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(s))return invalid();
 const bytes=Buffer.from(s,'base64');if(bytes.toString('base64')!==s)return invalid();
 if(kind==='DELIVERY_FILE'){if(b.mediaType!=='text/csv'||bytes.length>262144||b.manualRows?.length)return invalid();}
 else if(bytes.length>4194304||!((b.mediaType==='image/png'&&bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a')||(b.mediaType==='image/jpeg'&&bytes.subarray(0,3).toString('hex')==='ffd8ff')))return invalid();
 return bytes;
}
let activeWorkers=0;
async function imageCandidate(bytes:Buffer,b:CaptureBody):Promise<Candidate>{
 // Fixed, local program. No network fallback, no caller-controlled path or command.
 const py=process.env.OA_INTAKE_PYTHON||'/usr/bin/python3',models=process.env.OA_INTAKE_PADDLE_MODELS;
 if(!isAbsolute(py)||models&&!isAbsolute(models)||activeWorkers>=2)return invalid(503);
 const worker=fileURLToPath(new URL('../../../../../scripts/smart/offline-image-candidate.py',import.meta.url));
 type Result={imageSha256:string;orientedSize:[number,number];provider:string;status:string;observations:{text:string;regionXYWH:Area}[];
 visualTableLayout:{rows:{regionXYWH:Area;observationIndexes:number[]}[];unresolvedObservationIndexes:number[]}};
 activeWorkers++;let r:Result;
 try{
  r=await new Promise<Result>((resolve,reject)=>{
   const child=execFile(py,[worker,'--table-layout',...(models&&!b.manualRows?.length?['--paddle-local-dir',models]:[])],
    {timeout:145000,maxBuffer:2*1024*1024,env:{PATH:'/usr/bin:/bin',LANG:'C.UTF-8',PYTHONDONTWRITEBYTECODE:'1'}},(e,out)=>{
     if(e){reject(new DraftAccessError(e.code===2?422:503));return;} try{resolve(JSON.parse(out) as Result);}catch{reject(new DraftAccessError(503));}
    }); child.stdin?.on('error',()=>{});child.stdin?.end(bytes);
  });
 }finally{activeWorkers--;}
 if(r.imageSha256!==sha(bytes)||r.orientedSize?.length!==2||!Array.isArray(r.observations))return invalid(503);
 const [w,h]=r.orientedSize,rows:SourceRow[]=[];
 if(b.manualRows?.length){
  for(const row of b.manualRows){
   const [x,y,dx,dy]=row.region;
   if(!row.text.trim()||row.text.length>2048||![x,y,dx,dy].every(Number.isInteger)||x<0||y<0||dx<1||dy<1||x+dx>w||y+dy>h)return invalid();
   rows.push(candidateRow(row.text,null,row.region));
  }return {provider:'HUMAN_TRANSCRIPTION',status:'REQUIRES_REVIEW',rows,size:[w,h]};
 }
 for(const band of r.visualTableLayout.rows){
  const cells=band.observationIndexes.map(i=>r.observations[i]!.text);
  rows.push({...candidateRow(cells.join(' | '),null,band.regionXYWH),cells});
 }
 for(const i of r.visualTableLayout.unresolvedObservationIndexes){const row=r.observations[i]!;rows.push(candidateRow(row.text,null,row.regionXYWH));}
 if(rows.length>500)return invalid();
 return {provider:r.provider,status:r.status,rows,size:[w,h]};
}
export async function derive(kind:Kind,b:CaptureBody,bytes:Buffer):Promise<Candidate>{
 if(kind==='SMART_IMAGE')return imageCandidate(bytes,b);
 let parsed;try{parsed=readExampleCsv(bytes);}catch{return invalid();}
 const [header,...data]=parsed;if(!header||data.length>500||header.cells.some(c=>!c.trim())||new Set(header.cells).size!==header.cells.length)return invalid();
 const order=header.cells.indexOf('外部单号'),customer=header.cells.indexOf('客户编码');
 if(data.some(r=>r.cells.length!==header.cells.length))return invalid();
 if(order>=0&&data.some(r=>(r.cells[order]?.trim()||null)!==b.externalRef))return invalid();
 if(customer>=0&&new Set(data.map(r=>r.cells[customer]?.trim())).size!==1)return invalid();
 return {provider:'UTF8_CSV',status:'MANUAL_MAPPING_REQUIRED',headers:header.cells,rows:data.map(r=>({...candidateRow(r.cells.join(' | '),r.row,null),cells:r.cells}))};
}
