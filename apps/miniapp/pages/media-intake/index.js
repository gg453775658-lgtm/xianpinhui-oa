const {request}=require('../../lib/api'),{uuid,qty,requestKey,finish}=require('../../lib/sign-tools');
const call=(fn,opts)=>new Promise((yes,no)=>fn({...opts,success:yes,fail:no}));
async function options(path){const rows=[];let after='';for(;;){const v=await request(path+'?limit=100'+(after?'&after='+after:''));rows.push(...v.items);if(v.items.length<100||rows.length>=Number(v.total))return rows;const next=v.items[v.items.length-1].id;if(!uuid(next)||next===after)throw Error('档案游标异常');after=next;}}
Page({
 data:{whs:[],customers:[],skus:[],wid:'',customer:'',day:'',rows:[],actionLabels:['保留','剔除','备注'],enabled:false,busy:false,err:'',phase:'',manual:'',src:'',ack:false,done:'',gross:''},
 async work(fn){if(this.data.busy)return;this.setData({busy:true,err:''});try{await fn();}catch(e){if(this.alive)this.setData({err:e.message||'操作未完成'});}finally{if(this.alive)this.setData({busy:false});}},
 onLoad(q){this.alive=true;if(!uuid(q.projectId))return;this.pid=q.projectId;this.master='/api/v1/core/master/projects/'+this.pid+'/';this.base='/api/v1/smart/projects/'+this.pid+'/image-intake';
  this.work(async()=>{const me=await request('/api/v1/auth/mini/me');if(!me.roles.includes('SALESPERSON'))throw Error('此岗位没有录单权限。');this.uid=me.id||me.userId;
  this.setData({whs:await options(this.master+'warehouses')});});},
 onUnload(){this.alive=false;this.raw='';this.file='';},
 wh(e){this.work(async()=>{const w=this.data.whs[Number(e.detail.value)],wid=w.warehouseId||w.id;this.setData({wid,enabled:false,customer:'',rows:[]});
  const cap=await request('/api/v1/delivery/projects/'+this.pid+'/capabilities?warehouseId='+wid);if(!cap.imageIntake)throw Error('此范围未启用图片录单。');
  const [customers,skus]=await Promise.all([options(this.master+'customers'),options(this.master+'skus')]);this.setData({enabled:true,customers,skus});});},
 cust(e){this.setData({customer:this.data.customers[Number(e.detail.value)].id});},
 date(e){this.unreview();this.setData({day:e.detail.value});}, manual(e){this.setData({manual:e.detail.value});},
 unreview(){this.fingerprint='';this.setData({gross:'',ack:false});},
 choose(){this.work(async()=>{if(!this.data.customer)throw Error('先选择客户。');
  const sel=await call(wx.chooseMedia,{count:1,mediaType:['image'],sourceType:['album','camera']}),file=sel.tempFiles[0];if(!file||file.size>4194304)throw Error('单张 PNG/JPEG 不能超过 4 MiB。');
  const fs=wx.getFileSystemManager(),data=await call(fs.readFile.bind(fs),{filePath:file.tempFilePath,encoding:'base64'});
  const type=data.data.startsWith('iVBORw0KGgo')?'image/png':data.data.startsWith('/9j/')?'image/jpeg':'';
  if(!type)throw Error('请选择 PNG 或 JPEG。');this.raw=data.data;this.type=type;this.file=file.tempFilePath;this.setData({src:this.file,phase:'SELECTED'});});},
 capture(){this.work(async()=>{
  const revision=this.data.phase==='CAPTURED',r=revision?this.data.manual.trim().split('\n').map(x=>x.trim()).filter(Boolean):[];
  if(revision&&!r.length)throw Error('每行填写一项人工转写。');const key=await requestKey(this.uid,this.pid,this.data.wid,this.data.customer,'media-capture');
  const b={customerId:this.data.customer,warehouseId:this.data.wid,mediaType:this.type,originalBase64:this.raw,namespace:null,externalRef:null,supersedes:revision?{id:this.task,version:this.ver}:null,
   ...(revision?{manualRows:r.map(text=>({text,region:[0,0,...this.size]}))}:{})};
  const x=await request(this.base,{method:'POST',key:key.key,data:b,timeout:155000});this.task=x.id;this.ver=x.version;const v=await request(this.base+'/'+x.id+'/'+x.version);
  this.size=v.candidate.size;this.unreview();this.setData({phase:'CAPTURED',manual:'',rows:v.candidate.rows.map(z=>({...z,where:z.region.join(','),corrected:z.raw,action:'',reason:'',sku:'',unit:'',units:[],qty:''}))});
  finish(key.slot,key.key);});},
 put(i,k,v){this.unreview();this.setData({['rows['+i+'].'+k]:v});},
 edit(e){const {i,k}=e.currentTarget.dataset;if(['corrected','reason','qty'].includes(k))this.put(i,k,e.detail.value);},
 action(e){const i=e.currentTarget.dataset.i;this.put(i,'action',['KEEP','DROP','NOTE'][Number(e.detail.value)]);},
 sku(e){const i=e.currentTarget.dataset.i,s=this.data.skus[Number(e.detail.value)];this.work(async()=>{const units=await options(this.master+'skus/'+s.id+'/units');this.put(i,'sku',s);this.put(i,'unit','');this.put(i,'units',units);});},
 unit(e){const i=e.currentTarget.dataset.i;this.put(i,'unit',this.data.rows[i].units[Number(e.detail.value)]);},
 review(){this.work(async()=>{this.unreview();if(!this.data.day)throw Error('请选择配送日期。');const decisions=this.data.rows.map(r=>{const keep=r.action==='KEEP';if(!r.action||!r.reason.trim()||keep&&!r.unit.unitVersion)throw Error('仍有未核行。');
   return {ref:r.ref,action:r.action,reason:r.reason,corrected:r.corrected,skuId:keep?r.sku.id:null,unitId:keep?r.unit.id:null,unitVersion:keep?r.unit.unitVersion:null,qtyE3:keep?qty(r.qty,'9223372036854775807'):null};});
  const v=await request(this.base+'/'+this.task+'/review',{method:'POST',data:{version:this.ver,deliveryDate:this.data.day,decisions}});this.fingerprint=v.fingerprint;const n=v.plan.grossCents.padStart(3,'0');this.setData({gross:n.slice(0,-2)+'.'+n.slice(-2)});});},
 check(e){this.setData({ack:e.detail.value.includes('yes')});},
 confirm(){this.work(async()=>{if(!this.fingerprint||!this.data.ack)throw Error('请确认报价。');const key=await requestKey(this.uid,this.pid,this.data.wid,this.task,'media-confirm');
 const x=await request(this.base+'/'+this.task+'/confirm',{method:'POST',key:key.key,data:{fingerprint:this.fingerprint,version:this.ver,totalsChecked:true,reviewedLineRefs:this.data.rows.map(r=>r.ref)}});
 if(x.status!=='DRAFT')throw Error('未收到草稿回执');finish(key.slot,key.key);this.raw='';this.setData({done:x.id,src:''});});},
});
