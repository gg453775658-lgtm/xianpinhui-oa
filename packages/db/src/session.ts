import {isBoundEvidenceFixture} from './core/evidence-storage.js';
import { createHash,createHmac,randomBytes,randomUUID,scrypt,timingSafeEqual } from 'node:crypto';
import { fieldBigInt,isFixtureDatabase,type Database,type Transaction } from './connection.js';
import { sql } from './sql.js';
import { assertNotProduction,TEST_CONFIRM } from './fixture-guard.js';
import { loadEnabledSubject,AuthorizationDenied,type AuthenticatedSubject,requireAccess,projectAuthorizedRecord } from './authorization.js';
import { isRoleCode } from './role-catalog.js';
import { listAuthorizedHeaders,type DocumentKind } from './authorized-documents.js';

export type SessionChannel='WEB'|'MINI';
export interface LoginInput { readonly orgCode:string; readonly login:string; readonly password:string }
export interface RequestContext { readonly requestId:string; readonly ip:string }
type LoginResult = { readonly kind:'invalid'|'limited' } | {
  readonly kind:'ok'; readonly token:string; readonly csrf?:string; readonly expiresMs:number;
};
interface StoredCredential {
  readonly orgId:string|null; readonly userId:string|null; readonly authVersion:bigint|null;
  readonly enabled:boolean; readonly saltHex:string; readonly digestHex:string; readonly hasCredential:boolean;
}
interface ActiveSession {
  readonly id:string; readonly subject:AuthenticatedSubject; readonly tokenHash:string;
  readonly absoluteMs:bigint; readonly expiresMs:bigint; readonly csrfHash:string|null;
}
type AuditCode='LOGIN_SUCCEEDED'|'LOGIN_REJECTED'|'LOGIN_LIMITED'|'SESSION_ROTATED'|'SESSION_LOGOUT'|'DOCUMENT_HEADERS_EXPORTED';
const WEB_TTL_MS=8n*60n*60n*1000n;
const MINI_TTL_MS=15n*60n*1000n;
const WINDOW_MS=5n*60n*1000n;
const MAX_IN_FLIGHT_HASHES=4;
const TOKEN=/^[A-Za-z0-9_-]{43}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HEX32=/^[0-9a-f]{32}$/;
const HEX64=/^[0-9a-f]{64}$/;
const ORG_CODE=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/;
const LOGIN=/^[a-z0-9][a-z0-9_.-]{0,63}$/;
function validToken(value:unknown):value is string { return typeof value==='string'&&value.length===43&&TOKEN.test(value); }
function validUuid(value:unknown):value is string { return typeof value==='string'&&value.length===36&&UUID.test(value); }
function digest(token:string):string { return createHash('sha256').update(token).digest('hex'); }
function token():string { return randomBytes(32).toString('base64url'); }
function validHex(value:unknown,n:32|64):value is string { return typeof value==='string'&&value.length===n&&(n===32?HEX32:HEX64).test(value); }
function equalDigest(left:string,right:string):boolean {
  return validHex(left,64)&&validHex(right,64)&&timingSafeEqual(Buffer.from(left,'hex'),Buffer.from(right,'hex'));
}
function safePassword(value:unknown):value is string {
  return typeof value==='string'&&value.length>0&&Buffer.byteLength(value,'utf8')<=256;
}
function derive(password:string,saltHex:string):Promise<Buffer> {
  // Node's mature scrypt implementation; memory-hard fixed parameters, random 128-bit salt.
  return new Promise((resolve,reject)=>scrypt(password,Buffer.from(saltHex,'hex'),32,{N:32768,r:8,p:3,maxmem:64*1024*1024},(error,result)=>error?reject(error):resolve(result)));
}
function assertContext(context:RequestContext):void {
  if(!validUuid(context.requestId)||typeof context.ip!=='string'||context.ip.length<1||context.ip.length>128) throw new TypeError('Invalid server request context');
}
function min(a:bigint,b:bigint):bigint { return a<b?a:b; }
class InvalidAuditPage extends Error {
  readonly statusCode=400;
  constructor(){super('Invalid audit page');}
}
function auditCursor(raw:string|undefined):{ms:bigint;id:string}|null {
  if(raw===undefined) return null;
  if(typeof raw!=='string'||raw.length>80||!(/^[A-Za-z0-9_-]+$/).test(raw)) throw new InvalidAuditPage();
  const bytes=Buffer.from(raw,'base64url');
  if(bytes.toString('base64url')!==raw) throw new InvalidAuditPage();
  const parts=bytes.toString('utf8').split(':');
  if(parts.length!==2||typeof parts[0]!=='string'||!(/^(?:0|[1-9][0-9]{0,15})$/).test(parts[0])||!validUuid(parts[1])) throw new InvalidAuditPage();
  const ms=BigInt(parts[0]);
  if(ms>8_640_000_000_000_000n) throw new InvalidAuditPage();
  return {ms,id:parts[1]};
}

export class SessionUnauthorized extends Error {
  readonly code='UNAUTHENTICATED';
  readonly statusCode=401;
  constructor(){super('Unauthenticated');}
}

/** Explicit isolated bootstrap ONLY. No default accounts or password, no HTTP provisioning.
 * A future approved personnel/password-reset workflow must independently approve and audit changes.
 */
export async function setFixturePassword(db:Database,confirm:string,orgId:string,userId:string,password:string):Promise<void> {
  assertNotProduction(process.env);
  if(confirm!==TEST_CONFIRM||!isFixtureDatabase(db)||!validUuid(orgId)||!validUuid(userId)||!safePassword(password)||Buffer.byteLength(password,'utf8')<12) throw new Error('Explicit isolated strong fixture password required');
  const salt=randomBytes(16).toString('hex'),hash=(await derive(password,salt)).toString('hex');
  await db.transaction(async tx=>{
    const existing=await tx.query(sql`SELECT user_id FROM employee_credential WHERE org_id=${orgId} AND user_id=${userId}`);
    if(existing.length===0) await tx.execute(sql`INSERT INTO employee_credential(org_id,user_id,algorithm,salt_hex,digest_hex) VALUES(${orgId},${userId},'scrypt-v1',${salt},${hash})`);
    else await tx.execute(sql`UPDATE employee_credential SET algorithm='scrypt-v1',salt_hex=${salt},digest_hex=${hash} WHERE org_id=${orgId} AND user_id=${userId}`);
  });
}

async function writeAudit(tx:Transaction,channel:SessionChannel,event:AuditCode,context:RequestContext,now:bigint,orgId:string|null,actorId:string|null,projectId:string|null=null):Promise<void> {
  const outcome=event==='LOGIN_REJECTED'?'REJECTED':event==='LOGIN_LIMITED'?'THROTTLED':'SUCCESS';
  const before=event==='SESSION_ROTATED'||event==='SESSION_LOGOUT'||event==='DOCUMENT_HEADERS_EXPORTED'?'ACTIVE':'NONE';
  const after=event==='SESSION_LOGOUT'?'REVOKED':event==='LOGIN_SUCCEEDED'||event==='SESSION_ROTATED'||event==='DOCUMENT_HEADERS_EXPORTED'?'ACTIVE':'NONE';
  // Only fixed codes and server IDs. Never store username guesses, passwords, tokens, CSRF, raw IP or free text.
  await tx.execute(sql`INSERT INTO auth_audit_event(id,org_id,actor_id,project_id,request_id,channel,event_code,outcome,before_state,after_state,occurred_ms)
    VALUES(${randomUUID()},${orgId},${actorId},${projectId},${context.requestId},${channel},${event},${outcome},${before},${after},${now})`);
}

const fixtureServiceKey=Symbol("isolated auth service");
export class AuthSessions {
  readonly #db:Database;
  readonly #rateKey:Buffer;
  readonly #clock:()=>number;
  readonly #dummySalt=randomBytes(16).toString('hex');
  readonly #dummyDigest=randomBytes(32).toString('hex');
  #inFlight=0;
  private constructor(key:symbol,db:Database,rateKey:Uint8Array,clock:()=>number) {
    if(key!==fixtureServiceKey||!isFixtureDatabase(db)) throw new Error("Auth requires isolated fixture database");
    this.#db=db;this.#rateKey=Buffer.from(rateKey);this.#clock=clock;
  }
  /** Fixture-only construction; current Database has no production factory. Share a random
   * per-environment rate key across test instances so concurrent process quotas are consistent.
   */
  static fixture(db:Database,confirm:string,rateKey:Uint8Array,clock:()=>number=Date.now):AuthSessions {
    assertNotProduction(process.env);
    if(confirm!==TEST_CONFIRM||!(rateKey instanceof Uint8Array)||rateKey.byteLength!==32) throw new Error('Explicit isolated session service required');
    return new AuthSessions(fixtureServiceKey,db,rateKey,clock);
  }
  /** Internal fixture binding only; exposes neither DB handles nor filesystem paths. */
  matchesEvidenceFixture(store:unknown):boolean{return isBoundEvidenceFixture(this.#db,store);}
  #now():bigint {
    const n=this.#clock();
    if(!Number.isSafeInteger(n)||n<0||n>8_640_000_000_000_000-Number(WEB_TTL_MS)) throw new Error('Invalid server clock');
    return BigInt(n);
  }
  #rateHash(kind:string,value:string):string {
    return createHmac('sha256',this.#rateKey).update(kind+'\0'+value).digest('hex');
  }
  async #reserve(tx:Transaction,channel:SessionChannel,input:LoginInput,context:RequestContext,now:bigint):Promise<boolean> {
    const window=now-now%WINDOW_MS;
    await tx.execute(sql`DELETE FROM login_rate_bucket WHERE window_start<${window-WINDOW_MS}`);
    const rules=[['GLOBAL','all',120],['IP',context.ip,30],['ACCOUNT',input.orgCode+'\0'+input.login,5]] as const;
    for(const [kind,value,max] of rules) {
      const hash=this.#rateHash(kind,value);
      const rows=await tx.query(sql`INSERT INTO login_rate_bucket(kind,key_hash,window_start,hits,reported)
        VALUES(${kind},${hash},${window},1,0)
        ON CONFLICT(kind,key_hash) DO UPDATE SET
          window_start=excluded.window_start,
          hits=CASE WHEN login_rate_bucket.window_start<excluded.window_start THEN 1 ELSE login_rate_bucket.hits+1 END,
          reported=CASE WHEN login_rate_bucket.window_start<excluded.window_start THEN 0 ELSE login_rate_bucket.reported END
        WHERE login_rate_bucket.window_start<excluded.window_start OR
          (login_rate_bucket.window_start=excluded.window_start AND login_rate_bucket.hits<${max})
        RETURNING hits`);
      if(rows.length===0) {
        // One throttling audit per exhausted bucket/window, not an unbounded write per blocked request.
        const marked=await tx.query(sql`UPDATE login_rate_bucket SET reported=1 WHERE kind=${kind} AND key_hash=${hash} AND window_start=${window} AND hits>=${max} AND reported=0 RETURNING kind`);
        if(marked.length) await writeAudit(tx,channel,'LOGIN_LIMITED',context,now,null,null);
        return false;
      }
    }
    return true;
  }
  async #credential(tx:Transaction,orgCode:string,login:string):Promise<StoredCredential> {
    const org=(await tx.query(sql`SELECT id FROM organization WHERE code=${orgCode}`))[0];
    if(!org||typeof org.id!=='string') return {orgId:null,userId:null,authVersion:null,enabled:false,saltHex:this.#dummySalt,digestHex:this.#dummyDigest,hasCredential:false};
    const row=(await tx.query(sql`SELECT u.id,u.enabled,u.auth_version,c.algorithm,c.salt_hex,c.digest_hex FROM app_user u
      LEFT JOIN employee_credential c ON c.org_id=u.org_id AND c.user_id=u.id WHERE u.org_id=${org.id} AND u.login=${login}`))[0];
    const hasCredential=Boolean(row&&row.algorithm==='scrypt-v1'&&validHex(row.salt_hex,32)&&validHex(row.digest_hex,64));
    return {
      orgId:org.id,userId:typeof row?.id==='string'?row.id:null,
      authVersion:row?fieldBigInt(row.auth_version):null,enabled:row?fieldBigInt(row.enabled)===1n:false,
      saltHex:hasCredential?String(row?.salt_hex):this.#dummySalt,
      digestHex:hasCredential?String(row?.digest_hex):this.#dummyDigest,hasCredential,
    };
  }
  async login(channel:SessionChannel,input:LoginInput,context:RequestContext):Promise<LoginResult> {
    assertContext(context);
    if((channel!=='WEB'&&channel!=='MINI')||!input||typeof input.orgCode!=='string'||input.orgCode.length>64||!ORG_CODE.test(input.orgCode)||
      typeof input.login!=='string'||input.login.length>64||!safePassword(input.password)) return {kind:'invalid'};
    const canonical=input.login.toLowerCase();
    if(!LOGIN.test(canonical)||canonical.trim()!==canonical||input.orgCode.trim()!==input.orgCode) return {kind:'invalid'};
    // In-process memory-hard hashing concurrency cap, plus durable global/IP/account limits.
    if(this.#inFlight>=MAX_IN_FLIGHT_HASHES) return {kind:'limited'};
    this.#inFlight++;
    try {
      const normalized={...input,login:canonical};
      const snapshot=await this.#db.loginRateTransaction(async tx=>{
        if(!await this.#reserve(tx,channel,normalized,context,this.#now())) return null;
        return this.#credential(tx,normalized.orgCode,normalized.login);
      });
      if(!snapshot) return {kind:'limited'};
      // Expensive password derivation happens OUTSIDE all database transactions.
      const calculated=(await derive(normalized.password,snapshot.saltHex)).toString('hex');
      const valid=equalDigest(calculated,snapshot.digestHex)&&snapshot.hasCredential&&snapshot.enabled&&snapshot.userId!==null&&snapshot.orgId!==null;
      return await this.#db.transaction(async tx=>{
        const now=this.#now();
        if(!valid||!snapshot.orgId||!snapshot.userId) {
          await writeAudit(tx,channel,'LOGIN_REJECTED',context,now,snapshot.orgId,null);
          return {kind:'invalid'} as const;
        }
        // Concurrent password reset/disable/ACL change during hashing cannot issue obsolete credentials.
        const current=await this.#credential(tx,normalized.orgCode,normalized.login);
        if(!current.enabled||!current.hasCredential||current.userId!==snapshot.userId||current.orgId!==snapshot.orgId||
           current.authVersion!==snapshot.authVersion||current.saltHex!==snapshot.saltHex||!equalDigest(current.digestHex,snapshot.digestHex)) {
          await writeAudit(tx,channel,'LOGIN_REJECTED',context,now,snapshot.orgId,null);
          return {kind:'invalid'} as const;
        }
        const bearer=token(),csrf=channel==='WEB'?token():undefined;
        const absolute=now+WEB_TTL_MS,expires=channel==='WEB'?absolute:min(now+MINI_TTL_MS,absolute);
        await tx.execute(sql`INSERT INTO auth_session(id,org_id,user_id,channel,auth_version,token_hash,csrf_hash,created_ms,expires_ms,absolute_expires_ms,revoked_ms)
          VALUES(${randomUUID()},${current.orgId},${current.userId},${channel},${current.authVersion},${digest(bearer)},${csrf?digest(csrf):null},${now},${expires},${absolute},NULL)`);
        await writeAudit(tx,channel,'LOGIN_SUCCEEDED',context,now,current.orgId,current.userId);
        return {kind:'ok',token:bearer,...(csrf?{csrf}:{}),expiresMs:Number(expires)} as const;
      });
    } finally { this.#inFlight--; }
  }

  async #active(tx:Transaction,channel:SessionChannel,bearer:unknown,now:bigint):Promise<ActiveSession> {
    if(!validToken(bearer)||(channel!=='WEB'&&channel!=='MINI')) throw new SessionUnauthorized();
    const tokenHash=digest(bearer);
    const row=(await tx.query(sql`SELECT id,org_id,user_id,auth_version,channel,csrf_hash,created_ms,expires_ms,absolute_expires_ms,revoked_ms
      FROM auth_session WHERE token_hash=${tokenHash}`))[0];
    if(!row||row.channel!==channel||row.revoked_ms!==null||typeof row.id!=='string'||typeof row.org_id!=='string'||typeof row.user_id!=='string'||
      fieldBigInt(row.created_ms)>now||fieldBigInt(row.expires_ms)<=now||fieldBigInt(row.absolute_expires_ms)<=now) throw new SessionUnauthorized();
    const subject=await loadEnabledSubject(tx,row.org_id,row.user_id);
    if(!subject||subject.authVersion!==fieldBigInt(row.auth_version)) throw new SessionUnauthorized();
    return {id:row.id,subject,tokenHash,absoluteMs:fieldBigInt(row.absolute_expires_ms),expiresMs:fieldBigInt(row.expires_ms),
      csrfHash:typeof row.csrf_hash==='string'?row.csrf_hash:null};
  }
  #csrf(channel:SessionChannel,session:ActiveSession,header:unknown):void {
    if(channel==='WEB'&&(!session.csrfHash||!validToken(header)||!equalDigest(digest(header),session.csrfHash))) throw new AuthorizationDenied();
    if(channel==='MINI'&&header!==undefined) throw new AuthorizationDenied();
  }
  /** Read request auth and resource authorization share exactly one live transaction. */
  async withReadSession<T>(channel:SessionChannel,bearer:unknown,work:(tx:Transaction,subject:AuthenticatedSubject)=>Promise<T>):Promise<T> {
    return this.#db.transaction(async tx=>{
      const active=await this.#active(tx,channel,bearer,this.#now());
      return work(tx,active.subject);
    });
  }
  /** Future mutating business routes must use this and check Origin at the HTTP boundary. */
  async withWriteSession<T>(channel:SessionChannel,bearer:unknown,csrf:unknown,work:(tx:Transaction,subject:AuthenticatedSubject)=>Promise<T>):Promise<T> {
    return this.#db.transaction(async tx=>{
      const active=await this.#active(tx,channel,bearer,this.#now());
      this.#csrf(channel,active,csrf);
      return work(tx,active.subject);
    });
  }
  async identity(channel:SessionChannel,bearer:unknown) {
    return this.withReadSession(channel,bearer,async(tx,subject)=>{
      const rows=await tx.query(sql`SELECT role_code FROM user_role WHERE org_id=${subject.orgId} AND user_id=${subject.userId} ORDER BY role_code`);
      return {orgId:subject.orgId,userId:subject.userId,roles:rows.map(r=>r.role_code).filter(isRoleCode)};
    });
  }
  async rotateMini(bearer:unknown,context:RequestContext):Promise<{token:string;expiresMs:number}> {
    assertContext(context);
    return this.#db.transaction(async tx=>{
      const now=this.#now(),active=await this.#active(tx,'MINI',bearer,now);
      const replacement=token(),expires=min(now+MINI_TTL_MS,active.absoluteMs);
      const changed=await tx.query(sql`UPDATE auth_session SET token_hash=${digest(replacement)},expires_ms=${expires}
        WHERE id=${active.id} AND token_hash=${active.tokenHash} AND revoked_ms IS NULL AND expires_ms>${now} RETURNING id`);
      if(changed.length!==1) throw new SessionUnauthorized();
      await writeAudit(tx,'MINI','SESSION_ROTATED',context,now,active.subject.orgId,active.subject.userId);
      return {token:replacement,expiresMs:Number(expires)};
    });
  }
  async logout(channel:SessionChannel,bearer:unknown,csrf:unknown,context:RequestContext):Promise<void> {
    assertContext(context);
    await this.#db.transaction(async tx=>{
      const now=this.#now(),active=await this.#active(tx,channel,bearer,now);
      this.#csrf(channel,active,csrf);
      const changed=await tx.query(sql`UPDATE auth_session SET revoked_ms=${now} WHERE id=${active.id} AND token_hash=${active.tokenHash} AND revoked_ms IS NULL RETURNING id`);
      if(changed.length!==1) throw new SessionUnauthorized();
      await writeAudit(tx,channel,'SESSION_LOGOUT',context,now,active.subject.orgId,active.subject.userId);
    });
  }
  async exportHeaders(channel:SessionChannel,bearer:unknown,kind:DocumentKind,projectId:string,limit:number,after:string,context:RequestContext) {
    assertContext(context);
    return this.#db.transaction(async tx=>{
      const now=this.#now(),active=await this.#active(tx,channel,bearer,now);
      const result=await listAuthorizedHeaders(tx,active.subject,kind,projectId,limit,after);
      // Business data is read-only. Log the authorised snapshot generation before handing it off.
      await writeAudit(tx,channel,'DOCUMENT_HEADERS_EXPORTED',context,now,active.subject.orgId,active.subject.userId,projectId);
      return result;
    });
  }
  async securityAudit(channel:SessionChannel,bearer:unknown,limit=20,cursor?:string) {
    if(!Number.isInteger(limit)||limit<1||limit>200) throw new InvalidAuditPage();
    const before=auditCursor(cursor);
    return this.withReadSession(channel,bearer,async(tx,subject)=>{
      const grant=await requireAccess(tx,subject,{orgId:subject.orgId,action:'audit.company.read'});
      const rows=before?await tx.query(sql`SELECT id,org_id,actor_id,project_id,request_id,channel,event_code,outcome,before_state,after_state,occurred_ms
        FROM auth_audit_event WHERE org_id=${subject.orgId} AND (occurred_ms<${before.ms} OR (occurred_ms=${before.ms} AND id<${before.id}))
        ORDER BY occurred_ms DESC,id DESC LIMIT ${limit+1}`):await tx.query(sql`SELECT id,org_id,actor_id,project_id,request_id,channel,event_code,outcome,before_state,after_state,occurred_ms
        FROM auth_audit_event WHERE org_id=${subject.orgId} ORDER BY occurred_ms DESC,id DESC LIMIT ${limit+1}`);
      const page=rows.slice(0,limit),last=page.at(-1);
      const nextCursor=rows.length>limit&&last?Buffer.from(fieldBigInt(last.occurred_ms).toString()+':'+String(last.id)).toString('base64url'):null;
      const items=page.map(row=>projectAuthorizedRecord(tx,grant,{profile:'AUDIT',id:row.id,orgId:row.org_id,actorId:row.actor_id,
        requestId:row.request_id,scopeProjectId:row.project_id,channel:row.channel,eventCode:row.event_code,outcome:row.outcome,beforeState:row.before_state,afterState:row.after_state,
        occurredAt:new Date(Number(fieldBigInt(row.occurred_ms))).toISOString()}));
      return {items,nextCursor};
    });
  }
}
