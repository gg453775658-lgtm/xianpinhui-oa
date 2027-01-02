const {request}=require('../../lib/api');
const {pretty,qty,requestKey,finish}=require('../../lib/sign-tools');
const status={WAIT_PRIMARY:'待初盘',WAIT_SECONDARY:'待独立复盘',WAIT_REVIEW:'待确认',REVIEWED_MATCH:'账实相符',REVIEWED_VARIANCE:'已确认差异',RECOUNT_REQUIRED:'两次计数不一致，请重新开单',STALE_RECOUNT:'盘点期间水位变化，请重新开单',CANCELLED:'已取消'};
const kind={PROCUREMENT:'采购入库',REFUSED_RETURN:'拒收实物返仓',SIGNED_RETURN:'已签实物退回'};
const format=v=>v==null?'待确认':String(v).startsWith('-')?'-'+pretty(String(v).slice(1)):pretty(String(v));
Page({
 data:{busy:false,error:'',ack:'',scopes:[],tasks:[],lines:[],scope:null,item:null,day:'',scopeNext:'',taskNext:'',mayRecord:false},
 onLoad(){this.live=true;const me=getApp().globalData.identity;if(!me){wx.reLaunch({url:'/pages/login/index'});return;}this.user=me.userId;this.org=me.orgId;this.job(()=>this.scopeList(false));},onUnload(){this.live=false;},
 set(o){if(this.live)this.setData(o);},async job(f){if(this.data.busy||!this.live)return;this.set({busy:true,error:'',ack:''});try{await f();}catch(e){this.set({error:e.message||'未能确认请求，请稍后重试。'});}finally{this.set({busy:false});}},
 async scopeList(add){const v=await request('/api/v1/core/my/inventory-count-scopes?limit=30'+(add?'&after='+encodeURIComponent(this.data.scopeNext):''));this.set({scopes:[...(add?this.data.scopes:[]),...v.items],scopeNext:v.next||''});},
 moreScopes(){this.job(()=>this.scopeList(true));},choose(e){this.job(async()=>{const scope=this.data.scopes[e.currentTarget.dataset.index];this.set({scope,item:null,tasks:[],lines:[],taskNext:'',day:'',mayRecord:false});await this.list(false);});},
 base(){const s=this.data.scope;if(!s)throw Error('请先选项目仓库。');return '/api/v1/core/projects/'+s.projectId+'/warehouses/'+s.warehouseId+'/inventory-count-tasks';},
 async list(add){const v=await request(this.base()+'?limit=30'+(add?'&after='+this.data.taskNext:''));this.set({tasks:[...(add?this.data.tasks:[]),...v.items.map(x=>({...x,label:status[x.status]}))],taskNext:v.next||''});},
 moreTasks(){this.job(()=>this.list(true));},refresh(){this.job(async()=>{await this.list(false);if(this.data.item)await this.detail(this.data.item.id);});},open(e){this.job(()=>this.detail(e.currentTarget.dataset.id));},
 draftKey(item){return ['xph:count:draft',this.org,this.user,this.data.scope.key,item.id,item.version,item.assignedStage].join(':');},
 async detail(id){const {item}=await request(this.base()+'/'+id);const may=item.assignedStage==='PRIMARY'&&item.status==='WAIT_PRIMARY'||item.assignedStage==='SECONDARY'&&item.status==='WAIT_SECONDARY';
  let saved=null;if(may){try{saved=wx.getStorageSync(this.draftKey(item))||null;}catch{}}
  const lines=item.lines.map(l=>({...l,kindName:kind[l.sourceKind],quality:l.qualityBucket==='QUARANTINE'?'隔离桶':'原合格桶（非当前可售判定）',value:may&&typeof saved?.counts?.[l.lineId]==='string'?saved.counts[l.lineId]:'',expected:format(l.expectedQtyE3),primary:format(l.primaryQtyE3),secondary:format(l.secondaryQtyE3),difference:format(l.varianceQtyE3)}));
  this.set({item:{...item,label:status[item.status]},lines,mayRecord:may,day:may&&typeof saved?.day==='string'?saved.day:''});},
 pickDay(e){this.set({day:e.detail.value});},edit(e){const idx=Number(e.currentTarget.dataset.index);if(this.data.mayRecord&&Number.isInteger(idx)&&idx>=0&&idx<this.data.lines.length)this.set({['lines['+idx+'].value']:e.detail.value});},
 saveDraft(){if(!this.data.mayRecord||this.data.busy)return;const counts={};for(const l of this.data.lines)counts[l.lineId]=l.value;try{wx.setStorageSync(this.draftKey(this.data.item),{counts,day:this.data.day});this.set({ack:'仅本机保存本轮计数；尚未提交。'});}catch{this.set({error:'此设备无法保存；请保留页面，联网后提交。'});}},
 submit(){this.job(async()=>{const d=this.data,r=d.item;if(!d.mayRecord||!r||!d.day)throw Error('请选择实际盘点日期。');
  const counts=d.lines.map(l=>{const v=String(l.value||'').trim();if(!v)throw Error('每层须填写实点数，无货请明确填 0。');return {lineId:l.lineId,observedQtyE3:qty(v,'9223372036854775807')};});
  const path=r.assignedStage.toLowerCase();const slot=await requestKey(this.user,d.scope.projectId,d.scope.warehouseId,r.id,'count-'+path);
  let ack;try{ack=await request(this.base()+'/'+r.id+'/'+path,{method:'POST',key:slot.key,data:{expectedVersion:r.version,actualCountDay:d.day,counts}});}
  catch(e){if(e.status>=400&&e.status<500)finish(slot.slot,slot.key);throw e;}
  if(ack.id!==r.id||!ack.auditEventId)throw Error('没有核实回执，暂不清除草稿。');finish(slot.slot,slot.key);try{wx.removeStorageSync(this.draftKey(r));}catch{}
  await Promise.all([this.list(false),this.detail(r.id)]);this.set({ack:'本轮实点已提交。未调整库存或记账。'});});}
});
