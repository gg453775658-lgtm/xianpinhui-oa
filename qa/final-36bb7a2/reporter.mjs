// Node v24.24 TestStream metadata only; omit inputs, errors, logs and fixture records.
import {relative,resolve} from 'node:path';
const root=process.cwd();
const safe=v=>typeof v==='string'?relative(root,resolve(v)).split('\\').join('/'):null;
export default async function* report(source){
 for await(const {type,data} of source){
  if(type==='test:summary')yield JSON.stringify({kind:'summary',file:safe(data.file),counts:data.counts,success:data.success,duration_ms:data.duration_ms})+'\n';
  else if((type==='test:pass'||type==='test:fail')&&data.nesting===0)yield JSON.stringify({kind:'top',name:data.name,file:safe(data.file),entry:safe(data.entryFile),passed:type==='test:pass',duration_ms:data.details?.duration_ms})+'\n';
  else if(type==='test:interrupted')yield JSON.stringify({kind:'interrupted'})+'\n';
 }
}
