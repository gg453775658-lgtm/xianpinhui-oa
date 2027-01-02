/** OA-01100 input normalization: configuration proposals, NEVER access grants. */
import {formatInt64,parseNonNegativeInt64} from '@xph/contracts';
import {FEATURE_RUNTIME_CATALOG,type FeaturePlanningKey} from './feature-planning.js';

export const FEATURE_CONFIGURATION_ROLE_ORDER=Object.freeze(['OWNER','FINANCE','ADMIN','WAREHOUSE','PURCHASER','SALESPERSON'] as const);
export type FeatureConfigurationRole=typeof FEATURE_CONFIGURATION_ROLE_ORDER[number];
export function normalizeFeatureRoles(value:unknown):readonly FeatureConfigurationRole[]|null{
  if(!Array.isArray(value)||value.length>FEATURE_CONFIGURATION_ROLE_ORDER.length||Reflect.ownKeys(value).length!==value.length+1)return null;
  const set=new Set<FeatureConfigurationRole>();
  for(let i=0;i<value.length;i++){
    const d=Object.getOwnPropertyDescriptor(value,String(i)),role=d&&Object.hasOwn(d,'value')?d.value:undefined;
    if(typeof role!=='string'||!(FEATURE_CONFIGURATION_ROLE_ORDER as readonly string[]).includes(role)||set.has(role as FeatureConfigurationRole))return null;
    set.add(role as FeatureConfigurationRole);
  }
  return Object.freeze(FEATURE_CONFIGURATION_ROLE_ORDER.filter(role=>set.has(role)));
}
export function exactFeatureObject(value:unknown,fields:readonly string[]):value is Record<string,unknown>{
  if(value===null||typeof value!=='object'||Array.isArray(value))return false;
  const proto=Object.getPrototypeOf(value),keys=Reflect.ownKeys(value);
  return (proto===Object.prototype||proto===null)&&keys.length===fields.length&&fields.every(f=>Object.hasOwn(value,f))&&
    keys.every(k=>typeof k==='string'&&fields.includes(k)&&Object.hasOwn(Object.getOwnPropertyDescriptor(value,k)??{},'value'));
}
export type FeatureConfigurationProposal=Readonly<{key:FeaturePlanningKey;expectedVersion:string;state:'DISABLED'|'ENABLED';allowedRoles:readonly FeatureConfigurationRole[]}>;
type Refusal='INVALID_INPUT'|'UNKNOWN_KEY'|'CORE_UNCONFIGURABLE'|'NOT_IMPLEMENTED'|'INVALID_STATE'|'INVALID_VERSION'|'INVALID_ROLES';
export type FeatureConfigurationNormalization=Readonly<{ok:true;proposal:FeatureConfigurationProposal}>|Readonly<{ok:false;reason:Refusal}>;
export function normalizeFeatureConfiguration(key:unknown,body:unknown,implemented=false):FeatureConfigurationNormalization{
  const deny=(reason:Refusal)=>({ok:false,reason} as const);
  const item=FEATURE_RUNTIME_CATALOG.find(x=>x.key===key);
  if(!item)return deny('UNKNOWN_KEY');
  if(!exactFeatureObject(body,['expectedVersion','state','allowedRoles']))return deny('INVALID_INPUT');
  if(item.status==='CORE_UNCONFIGURABLE')return deny('CORE_UNCONFIGURABLE');
  const permitted=implemented&&(key==='delivery.prices'||key==='delivery.orders'||key==='smart.aiIntake'||key==='smart.imageIntake'||key==='delivery.fileImport');
  if((body.state==='ENABLED'&&!permitted)||body.state==='DRAINING')return deny('NOT_IMPLEMENTED');
  if(body.state!=='DISABLED'&&body.state!=='ENABLED')return deny('INVALID_STATE');
  let expectedVersion:string;
  try{expectedVersion=formatInt64(parseNonNegativeInt64(body.expectedVersion));}catch(error){if(!(error instanceof TypeError||error instanceof RangeError))throw error;return deny('INVALID_VERSION');}
  const allowedRoles=normalizeFeatureRoles(body.allowedRoles);
  if(allowedRoles===null||body.state==='ENABLED'&&allowedRoles.length===0)return deny('INVALID_ROLES');
  return Object.freeze({ok:true,proposal:Object.freeze({key:item.key,expectedVersion,state:body.state,allowedRoles})});
}
