import { createHash } from 'node:crypto';
import { parseTextCandidates } from '../text-intake.js';
import { isDraftId, isVersion, DraftRuleError, planOrdinaryDraft, type CurrentLine, type DraftPlan, type DraftScope } from '../../delivery/order-draft/plan.js';

export interface ScopedAlias {
  readonly id: string;readonly version:string;readonly kind:'CUSTOMER'|'SKU_UNIT';readonly alias:string;readonly orgId:string;
  readonly projectId:string;readonly customerId:string;readonly skuId:string|null;readonly unitId:string|null;readonly unitText:string|null;
}
export interface AliasChoice {readonly aliasId:string;readonly aliasVersion:string;readonly customerId:string;readonly skuId:string|null;readonly unitId:string|null}
const norm = (v:string)=>v.normalize('NFC').trim().toLocaleLowerCase('en').replace(/\s+/gu,' ');
const hash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const ambiguous=new Set(['MULTIPLE_SCOPE_HINTS','MULTIPLE_ORDER_HINTS','MULTIPLE_INLINE_HEADINGS','AMBIGUOUS_ITEM_TEXT']);
/** Only compare exact normalized scoped, approved records. Never infer KG from a local nickname. */
export function parseScopedText(source:string,scope:Pick<DraftScope,'orgId'|'projectId'|'customerId'>,approved:readonly ScopedAlias[]){
  const parsed=parseTextCandidates(source);if(!parsed.ok)throw new DraftRuleError(parsed.code);
  if(parsed.reasons.some(r=>ambiguous.has(r)))throw new DraftRuleError('SPLIT_REQUIRED');
  const rows=parsed.lines.filter(row=>row.kind!=='BLANK').map(row=>{
    let matches:readonly ScopedAlias[]=[];
    if(row.kind==='CUSTOMER_HINT'||row.kind==='ITEM_HINT'){
      matches=approved.filter(a=>a.orgId===scope.orgId&&a.projectId===scope.projectId&&a.customerId===scope.customerId
        &&isDraftId(a.id)&&isVersion(a.version)&&(row.kind==='CUSTOMER_HINT'
          ?a.kind==='CUSTOMER'&&a.skuId===null&&a.unitId===null&&a.unitText===null&&norm(a.alias)===norm(row.label)
          :row.kind==='ITEM_HINT'&&a.kind==='SKU_UNIT'&&isDraftId(a.skuId)&&isDraftId(a.unitId)&&a.unitText!==null
            &&norm(a.alias)===norm(row.productText)&&norm(a.unitText)===norm(row.unitText)));
    }
    const choices:AliasChoice[]=matches.map(a=>({aliasId:a.id,aliasVersion:a.version,customerId:a.customerId,skuId:a.skuId,unitId:a.unitId}))
      .sort((a,b)=>a.aliasId<b.aliasId?-1:a.aliasId>b.aliasId?1:0);
    return {line:row.lineNumber,kind:row.kind,match:choices.length===0?'NONE':choices.length===1?'EXACT':'AMBIGUOUS',choices,
      observedGrossCents:row.kind==='ITEM_HINT'?row.observedSubtotalCents:row.kind==='TOTAL_HINT'?row.observedCents:null,
      observedPriceE4:row.kind==='ITEM_HINT'?row.observedPriceE4:null,enteredQtyE3:row.kind==='ITEM_HINT'?row.enteredQtyE3:null};
  });
  return {sourceFingerprint:hash(parsed.source),parserVersion:parsed.parserVersion,rows};
}
export interface ReviewDecision {
  readonly line:number;readonly action:'KEEP'|'DROP'|'NOTE';readonly aliasId:string|null;readonly aliasVersion:string|null;
  readonly lineRef:string|null;readonly reason:string;readonly manualCustomerId?:string;
}
interface TextInput {
  readonly taskId:string;readonly taskVersion:string;readonly source:string;readonly scope:DraftScope;
  readonly approvedAliases:readonly ScopedAlias[];readonly decisions:readonly ReviewDecision[];readonly currentLines:readonly CurrentLine[];
}
function why(value:string){return typeof value==='string'&&value.trim()===value&&value.length>0&&value.length<=256&&!/[\p{Cc}\p{Cf}]/u.test(value);}
/** Internal preview after a human has selected/dismissed every physical row. Actual original data stays in private storage. */
export function prepareTextReview(input:TextInput){
  if(!isDraftId(input.taskId)||!isVersion(input.taskVersion))throw new DraftRuleError('TASK_VERSION');
  const parsed=parseScopedText(input.source,input.scope,input.approvedAliases);
  if(input.decisions.length!==parsed.rows.length)throw new DraftRuleError('ALL_ROWS_REQUIRED');
  const rows=new Map(input.decisions.map(d=>[d.line,d]));
  const current=new Map(input.currentLines.map(l=>[l.input.lineRef,l]));
  if(rows.size!==input.decisions.length||current.size!==input.currentLines.length)throw new DraftRuleError('DUPLICATE_LINE');
  const selections:CurrentLine[]=[]; const deltas:{line:number;observedGrossCents:string|null;systemGrossCents:string;differenceCents:string|null}[]=[];
  const evidence:ReviewDecision[]=[];let totalObserved:string|null=null;
  for(const row of parsed.rows){
    const d=rows.get(row.line);if(!d||!why(d.reason))throw new DraftRuleError('HUMAN_DECISION');
    if(d.manualCustomerId!==undefined&&row.kind!=='CUSTOMER_HINT')throw new DraftRuleError('CUSTOMER_REVIEW');
    const item=row.kind==='MANUAL'||row.kind==='ITEM_HINT';if(row.kind==='TOTAL_HINT')totalObserved=row.observedGrossCents;
    if(row.kind==='CUSTOMER_HINT'){
      const explicitManual=d.manualCustomerId===input.scope.customerId&&d.aliasId===null&&d.aliasVersion===null;
      const selectedAlias=d.manualCustomerId===undefined&&row.choices.some(c=>c.aliasId===d.aliasId&&c.aliasVersion===d.aliasVersion);
      if(d.action!=='NOTE'||d.lineRef!==null||!explicitManual&&!selectedAlias)throw new DraftRuleError('CUSTOMER_REVIEW');
    }else if(d.action==='KEEP'){
      if(!item||d.lineRef===null)throw new DraftRuleError('ITEM_REVIEW');
      const l=current.get(d.lineRef);
      if(!l)throw new DraftRuleError('STALE_LINE');
      if(d.aliasId!==null||d.aliasVersion!==null){
        if(!row.choices.some(c=>c.aliasId===d.aliasId&&c.aliasVersion===d.aliasVersion&&c.skuId===l.input.skuId&&c.unitId===l.input.unitId))throw new DraftRuleError('STALE_ALIAS');
      }
      current.delete(d.lineRef);selections.push(l);
      deltas.push({line:d.line,observedGrossCents:row.observedGrossCents,systemGrossCents:'0',differenceCents:null});
    }else if((item?d.action!=='DROP':d.action!=='NOTE')||d.aliasId!==null||d.aliasVersion!==null||d.lineRef!==null)throw new DraftRuleError('HUMAN_DECISION');
    evidence.push({line:d.line,action:d.action,aliasId:d.aliasId,aliasVersion:d.aliasVersion,lineRef:d.lineRef,reason:d.reason,...(d.manualCustomerId===undefined?{}:{manualCustomerId:d.manualCustomerId})});
  }
  if(current.size||selections.length===0)throw new DraftRuleError('LINE_SELECTION');
  const plan:DraftPlan=planOrdinaryDraft(input.scope,'SMART_TEXT',input.taskId,input.taskVersion,selections);
  for(const [i,row] of deltas.entries()){
    const line=plan.lines[i];if(!line)throw new DraftRuleError('LINE_SELECTION');row.systemGrossCents=line.quote.grossCents;
    if(row.observedGrossCents!==null)row.differenceCents=(BigInt(row.observedGrossCents)-BigInt(row.systemGrossCents)).toString();
  }
  const totalDifferenceCents=totalObserved===null?null:(BigInt(totalObserved)-BigInt(plan.grossCents)).toString();
  const reviewFingerprint=hash([input.taskId,input.taskVersion,parsed.sourceFingerprint,parsed.parserVersion,evidence,plan,deltas,totalObserved,totalDifferenceCents]);
  return {taskVersion:input.taskVersion,sourceFingerprint:parsed.sourceFingerprint,reviewFingerprint,plan,deltas,totalObserved,totalDifferenceCents};
}
/** Recalculate from current server data; produces only a plan for the caller's *same* atomic ordinary-draft transaction. */
export function confirmTextPlan(input:TextInput,confirmation:{reviewFingerprint:string;taskVersion:string;reviewedLineRefs:readonly string[];totalsChecked:boolean}){
  const result=prepareTextReview(input);
  if(!confirmation.totalsChecked||result.reviewFingerprint!==confirmation.reviewFingerprint||input.taskVersion!==confirmation.taskVersion)
    throw new DraftRuleError('REVIEW_CHANGED');
  const refs=new Set(confirmation.reviewedLineRefs);
  if(refs.size!==confirmation.reviewedLineRefs.length||refs.size!==result.plan.lines.length||result.plan.lines.some(l=>!refs.has(l.lineRef)))
    throw new DraftRuleError('CONFIRM_ALL_LINES');
  return result;
}
