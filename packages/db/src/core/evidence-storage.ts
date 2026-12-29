import {constants as fs,mkdtempSync,chmodSync,realpathSync,lstatSync,statSync,fstatSync,openSync,closeSync,fsyncSync,opendirSync,unlinkSync,rmdirSync} from 'node:fs';
import {open} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
import {isFixturePrimary,sameLiveFixtureDatabase,type Database} from '../connection.js';
import {assertNotProduction} from '../fixture-guard.js';

export const EVIDENCE_LIMIT=8*1024*1024;
const TOTAL_LIMIT=64*1024*1024, FILE_LIMIT=128, WRITE_LIMIT=2;
export const EVIDENCE_MIMES=['application/pdf','image/jpeg','image/png'] as const;
export type EvidenceMime=typeof EVIDENCE_MIMES[number];
const HEX=/^[0-9a-f]{64}$/;
export class EvidenceError extends Error {
  constructor(readonly statusCode:400|404|409|413|415|422|429|500|503){super('Evidence request rejected');}
}
export interface EvidenceObject { readonly objectKey:string;readonly sha256:string;readonly byteLength:number;readonly mime:EvidenceMime }
export function isEvidenceMime(value:unknown):value is EvidenceMime {
  return typeof value==='string'&&(EVIDENCE_MIMES as readonly string[]).includes(value);
}
export function sha256(bytes:Uint8Array):string{return createHash('sha256').update(bytes).digest('hex');}
function u32(b:Buffer,offset:number):number{return b.readUInt32BE(offset);}
function crc32(data:Buffer,start:number,end:number):number{
  let crc=0xffffffff;
  for(let i=start;i<end;i++){crc^=data[i]!;for(let k=0;k<8;k++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
  return (crc^0xffffffff)>>>0;
}
/** Minimal framing, NOT image decoding, PDF sanitization, or malware scanning. */
function pngFramed(b:Buffer):boolean {
  if(b.length<45||!b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return false;
  let offset=8,first=true,hasData=false;
  while(offset+12<=b.length){
    const length=u32(b,offset),end=offset+12+length;
    if(end>b.length)return false;
    const name=b.toString('latin1',offset+4,offset+8);
    if(!/^[A-Za-z]{4}$/.test(name)||crc32(b,offset+4,end-4)!==u32(b,end-4))return false;
    if(first){
      if(name!=='IHDR'||length!==13||u32(b,offset+8)===0||u32(b,offset+12)===0)return false;
      first=false;
    } else if(name==='IHDR')return false;
    if(name==='IDAT'&&length>0)hasData=true;
    if(name==='IEND')return length===0&&hasData&&end===b.length;
    offset=end;
  }
  return false;
}
function jpegFramed(b:Buffer):boolean {
  if(b.length<16||b[0]!==0xff||b[1]!==0xd8||b[b.length-2]!==0xff||b[b.length-1]!==0xd9)return false;
  let i=2,frame=false,scan=false,inScan=false,scanBytes=false;
  while(i<b.length){
    if(inScan&&b[i]!==0xff){scanBytes=true;i++;continue;}
    if(b[i]!==0xff)return false;
    while(i<b.length&&b[i]===0xff)i++;
    const marker=b[i++];
    if(marker===undefined)return false;
    if(inScan&&(marker===0||marker>=0xd0&&marker<=0xd7)){scanBytes=true;continue;}
    inScan=false;
    if(marker===0xd9)return i===b.length&&frame&&scan&&scanBytes;
    if(marker===0||marker===0xd8||marker>=0xd0&&marker<=0xd7||i+2>b.length)return false;
    const n=b.readUInt16BE(i);
    if(n<2||i+n>b.length-2)return false;
    // Actual start-of-frame and scan markers, not embedded SOI/EOI lookalikes.
    if(marker>=0xc0&&marker<=0xcf&&![0xc4,0xc8,0xcc].includes(marker)){
      if(n<8||b.readUInt16BE(i+3)===0||b.readUInt16BE(i+5)===0)return false;
      frame=true;
    }
    if(marker===0xda){if(!frame||n<6)return false;scan=true;inScan=true;}
    i+=n;
  }
  return false;
}
function pdfFramed(b:Buffer):boolean {
  // Header and the terminal startxref/EOF are mandatory. No parsing or evaluation.
  if(b.length<48||!/^%PDF-(?:1\.[0-7]|2\.0)(?:\r\n|\r|\n)/.test(b.subarray(0,16).toString('latin1')))return false;
  const tail=b.subarray(Math.max(0,b.length-1024)).toString('latin1');
  const m=/startxref[\x20\t\r\n]+([0-9]{1,10})[\x20\t\r\n]+%%EOF[\x20\t\r\n]*$/.exec(tail);
  if(!m)return false;
  const at=Number(m[1]),end=b.length-Math.min(1024,b.length)+(m.index??0);
  if(at<9||at>=end)return false;
  return /^(?:xref(?:[\x20\t\r\n]|$)|[0-9]+[\x20\t]+[0-9]+[\x20\t]+obj(?:[\x20\t\r\n]|$))/.test(b.subarray(at,Math.min(at+80,end)).toString('latin1'));
}
export function validateEvidenceBytes(bytes:unknown,mime:unknown):asserts bytes is Buffer{
  if(!isEvidenceMime(mime))throw new EvidenceError(415);
  if(!Buffer.isBuffer(bytes)||bytes.length===0)throw new EvidenceError(400);
  if(bytes.length>EVIDENCE_LIMIT)throw new EvidenceError(413);
  if(!(mime==='image/png'?pngFramed(bytes):mime==='image/jpeg'?jpegFramed(bytes):pdfFramed(bytes)))throw new EvidenceError(415);
}
const mintKey=Symbol('fixture evidence root');
const liveStores=new WeakSet<EvidenceFixtureStore>();
const storePrimaries=new WeakMap<EvidenceFixtureStore,Database>();
const primaryStores=new WeakMap<Database,EvidenceFixtureStore>();
const boundStores=new WeakMap<Database,EvidenceFixtureStore>();
function validDescriptor(d:EvidenceObject):boolean{
  return d.objectKey.length===64&&HEX.test(d.objectKey)&&d.sha256.length===64&&HEX.test(d.sha256)&&isEvidenceMime(d.mime)&&Number.isSafeInteger(d.byteLength)&&d.byteLength>0&&d.byteLength<=EVIDENCE_LIMIT;
}
/** An isolated fixture-owned root, never a production storage adapter. No configurable root or key from HTTP. */
export class EvidenceFixtureStore {
  readonly #root:string;
  readonly #rootFd:number;
  readonly #anchor:string;
  readonly #dev:bigint;
  readonly #ino:bigint;
  readonly #pending=new Map<string,number>();
  #readers=0;
  #uploadRequests=0;
  #closed=false;
  #offline=false;
  private constructor(key:symbol,root:string,fd:number,primary:Database){
    if(key!==mintKey)throw new Error('Internal fixture store only');
    this.#root=root;this.#rootFd=fd;this.#anchor='/proc/self/fd/'+fd;
    const st=fstatSync(fd,{bigint:true});this.#dev=st.dev;this.#ino=st.ino;
    this.#validateRoot();
    liveStores.add(this);storePrimaries.set(this,primary);primaryStores.set(primary,this);boundStores.set(primary,this);Object.freeze(this);
  }
  static isolated(primary:Database):EvidenceFixtureStore{
    assertNotProduction(process.env);
    if(!isFixturePrimary(primary)||primaryStores.has(primary)||boundStores.has(primary))throw new Error('One evidence root per genuine active fixture primary');
    if(process.platform!=='linux'||typeof fs.O_NOFOLLOW!=='number'||typeof fs.O_DIRECTORY!=='number')throw new Error('No safe fixture storage platform');
    const root=mkdtempSync(join(realpathSync(tmpdir()),'xph-oa-evidence-'));
    chmodSync(root,0o700);
    let fd:number|undefined;
    try{
      const before=lstatSync(root,{bigint:true});
      fd=openSync(root,fs.O_RDONLY|fs.O_DIRECTORY|fs.O_NOFOLLOW);
      const actual=fstatSync(fd,{bigint:true});
      if(!before.isDirectory()||before.isSymbolicLink()||before.dev!==actual.dev||before.ino!==actual.ino)throw new Error('Fixture root changed');
      return new EvidenceFixtureStore(mintKey,root,fd,primary);
    }catch{
      if(fd!==undefined)closeSync(fd);
      // An uncertain root is never recursively cleaned by its pathname.
      throw new Error('Could not establish a pinned isolated evidence root');
    }
  }
  /** Test-only discovery for physically inspecting synthetic files; never exposed by a route. */
  fixtureRootForTests():string{this.#assertRoot();return this.#root;}
  #validateRoot():void{
    try{
      const st=lstatSync(this.#root,{bigint:true}),pinned=fstatSync(this.#rootFd,{bigint:true}),anchor=statSync(this.#anchor,{bigint:true});
      for(const actual of [st,pinned,anchor]){
        if(!actual.isDirectory()||actual.isSymbolicLink()||actual.dev!==this.#dev||actual.ino!==this.#ino||(actual.mode&0o7777n)!==0o700n||actual.uid!==BigInt(process.getuid?.()??-1))throw new Error('Invalid root');
      }
      if(realpathSync(this.#root)!==this.#root||realpathSync(this.#anchor)!==this.#root)throw new Error('Root no longer matches held directory');
    }catch{throw new EvidenceError(503);}
  }
  #assertRoot():void{if(this.#closed)throw new EvidenceError(503);this.#validateRoot();}
  #path(key:string):string{
    if(key.length!==64||!HEX.test(key))throw new EvidenceError(503);
    this.#assertRoot();
    // Linux procfs resolves this held directory descriptor, not a mutable root pathname.
    return join(this.#anchor,key);
  }
  #inspect(key:string):{size:number;dev:bigint;ino:bigint}{
    const p=this.#path(key),st=lstatSync(p,{bigint:true});
    if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1n||st.uid!==BigInt(process.getuid?.()??-1)||(st.mode&0o7777n)!==0o600n||st.size<0n||st.size>BigInt(EVIDENCE_LIMIT)||realpathSync(p)!==join(this.#root,key))throw new EvidenceError(503);
    return {size:Number(st.size),dev:st.dev,ino:st.ino};
  }
  #inventory():Map<string,number>{
    this.#assertRoot();const found=new Map<string,number>(),dir=opendirSync(this.#anchor);
    try{
      for(let e=dir.readSync();e;e=dir.readSync()){
        if(found.size>=FILE_LIMIT||e.name.length!==64||!HEX.test(e.name))throw new EvidenceError(503);
        found.set(e.name,this.#inspect(e.name).size);
      }
    }finally{dir.closeSync();}
    return found;
  }
  /** A shared pre-parser capacity slot held until response/error/abort by each fixture app. */
  beginUploadRequest():()=>void{
    this.#assertRoot();
    if(this.#offline||this.#uploadRequests>=WRITE_LIMIT)throw new EvidenceError(429);
    this.#uploadRequests++;let released=false;
    return ()=>{if(!released){released=true;this.#uploadRequests--;}};
  }
  /** All pending/committed/orphan files count; synchronous reservation shared by all handles. */
  #reserve(key:string,length:number,offline:boolean):void{
    if(this.#offline!==offline||this.#pending.size>=WRITE_LIMIT)throw new EvidenceError(429);
    const found=this.#inventory();
    for(const [k,n] of this.#pending)found.set(k,Math.max(n,found.get(k)??0));
    if(found.has(key))throw new EvidenceError(409);
    if(found.size>=FILE_LIMIT||[...found.values()].reduce((sum,n)=>sum+n,0)+length>TOTAL_LIMIT)throw new EvidenceError(413);
    this.#pending.set(key,length);
  }
  async writeOriginal(bytes:Buffer,mime:EvidenceMime):Promise<EvidenceObject>{
    validateEvidenceBytes(bytes,mime);
    const data=Buffer.from(bytes),d=Object.freeze({objectKey:randomBytes(32).toString('hex'),sha256:sha256(data),byteLength:data.length,mime});
    await this.#write(d,data,false);
    return d;
  }
  async #write(d:EvidenceObject,bytes:Buffer,offline:boolean):Promise<void>{
    if(!validDescriptor(d)||bytes.length!==d.byteLength||sha256(bytes)!==d.sha256)throw new EvidenceError(503);
    try{this.#reserve(d.objectKey,d.byteLength,offline);}
    catch(error){if(error instanceof EvidenceError)throw error;throw new EvidenceError(503);}
    try{
      const p=this.#path(d.objectKey),file=await open(p,fs.O_WRONLY|fs.O_CREAT|fs.O_EXCL|fs.O_NOFOLLOW,0o600);
      try{
        // Before ANY bytes: verify the open inode is the actual empty, single-link entry
        // of the held root. Even if the root changes after an await, open never follows a replacement.
        const actual=await file.stat({bigint:true}),entry=this.#inspect(d.objectKey);
        if(!actual.isFile()||actual.nlink!==1n||actual.uid!==BigInt(process.getuid?.()??-1)||(actual.mode&0o7777n)!==0o600n||actual.size!==0n||entry.size!==0||actual.dev!==entry.dev||actual.ino!==entry.ino)throw new EvidenceError(503);
        this.#assertRoot();await file.writeFile(bytes);await file.sync();
      }finally{await file.close();}
      this.#assertRoot();fsyncSync(this.#rootFd);this.#assertRoot();
      await this.#read(d,offline);
    }catch{throw new EvidenceError(503);}
    finally{this.#pending.delete(d.objectKey);}
    // Do not delete a partial, ambiguous or unreferenced file: it counts toward capacity.
  }
  async readVerified(d:EvidenceObject):Promise<Buffer>{return this.#read(d,false);}
  async #read(d:EvidenceObject,offline:boolean):Promise<Buffer>{
    if(!validDescriptor(d)||this.#offline!==offline||this.#readers>=8)throw new EvidenceError(503);
    this.#readers++;
    try{
      const p=this.#path(d.objectKey),before=this.#inspect(d.objectKey);
      if(before.size!==d.byteLength)throw new EvidenceError(503);
      const file=await open(p,fs.O_RDONLY|fs.O_NOFOLLOW|fs.O_NONBLOCK);
      try{
        const st=await file.stat({bigint:true}),entry=this.#inspect(d.objectKey);
        if(!st.isFile()||st.nlink!==1n||st.uid!==BigInt(process.getuid?.()??-1)||st.dev!==before.dev||st.ino!==before.ino||entry.dev!==st.dev||entry.ino!==st.ino||entry.size!==d.byteLength||st.size!==BigInt(d.byteLength)||(st.mode&0o7777n)!==0o600n)throw new EvidenceError(503);
        this.#assertRoot();
        const bytes=Buffer.alloc(d.byteLength);let offset=0;
        while(offset<bytes.length){const r=await file.read(bytes,offset,bytes.length-offset,offset);if(r.bytesRead===0)throw new EvidenceError(503);offset+=r.bytesRead;}
        if((await file.read(Buffer.alloc(1),0,1,offset)).bytesRead!==0)throw new EvidenceError(503);
        const end=await file.stat({bigint:true}),after=this.#inspect(d.objectKey);
        if(end.nlink!==1n||end.size!==BigInt(d.byteLength)||end.mtimeNs!==st.mtimeNs||end.ctimeNs!==st.ctimeNs||after.dev!==st.dev||after.ino!==st.ino||after.size!==d.byteLength||sha256(bytes)!==d.sha256)throw new EvidenceError(503);
        return bytes;
      }finally{await file.close();}
    }catch{throw new EvidenceError(503);}
    finally{this.#readers--;}
  }
  /** Explicit offline operation: freeze I/O during a quiescent fixture manifest or copy. */
  async withOffline<T>(work:()=>Promise<T>):Promise<T>{
    this.#assertRoot();if(this.#offline||this.#pending.size||this.#readers||this.#uploadRequests)throw new EvidenceError(409);
    this.#offline=true;try{return await work();}finally{this.#offline=false;}
  }
  async offlineRead(d:EvidenceObject):Promise<Buffer>{if(!this.#offline)throw new EvidenceError(409);return this.#read(d,true);}
  async offlineWrite(d:EvidenceObject,bytes:Buffer):Promise<void>{if(!this.#offline)throw new EvidenceError(409);await this.#write(d,bytes,true);}
  offlineKeys():readonly string[]{
    if(!this.#offline)throw new EvidenceError(409);this.#assertRoot();
    const keys:string[]=[],dir=opendirSync(this.#anchor);
    try{for(let e=dir.readSync();e;e=dir.readSync()){if(keys.length>=FILE_LIMIT||e.name.length!==64||!HEX.test(e.name))throw new EvidenceError(503);keys.push(e.name);}}
    finally{dir.closeSync();}
    // Enumerate names only; referenced symlink/nonregular/hardlink/size errors are identified by offlineRead.
    return keys.sort();
  }
  close():void{
    if(this.#closed)throw new EvidenceError(503);
    // Busy rejection preserves the live store and its sole descriptor.
    if(this.#offline||this.#pending.size||this.#readers||this.#uploadRequests)throw new EvidenceError(409);
    // A quiescent close is final even with a missing/changed root; old fd numbers cannot be reused here.
    this.#closed=true;liveStores.delete(this);
    try{
      this.#validateRoot();
      const dir=opendirSync(this.#anchor);
      try{
        for(let e=dir.readSync();e;e=dir.readSync()){
          this.#validateRoot();
          if(e.name.length!==64||!HEX.test(e.name))throw new Error('Unrecognized fixture entry');
          const p=join(this.#anchor,e.name);
          if(lstatSync(p).isDirectory())throw new Error('Unexpected fixture subdirectory');
          unlinkSync(p); // held directory only; never follows a symlink or recurses into a substitute
        }
      }finally{dir.closeSync();}
      this.#validateRoot();fsyncSync(this.#rootFd);this.#validateRoot();
      // Only an empty, still-identical private directory; no recursive pathname deletion.
      rmdirSync(this.#root);
    }catch{throw new EvidenceFixtureCloseError();}
    finally{closeSync(this.#rootFd);}
  }
}
class EvidenceFixtureCloseError extends Error {
  readonly statusCode=503;
  constructor(){super('Isolated evidence store closed; private root not fully cleaned');}
}
export function bindEvidenceFixture(db:Database,store:EvidenceFixtureStore):void {
  const primary=storePrimaries.get(store);
  if(!primary||!liveStores.has(store)||boundStores.has(db)||!sameLiveFixtureDatabase(db,primary))throw new Error('Invalid evidence fixture binding');
  boundStores.set(db,store);
}
export function isBoundEvidenceFixture(db:Database,store:unknown):store is EvidenceFixtureStore {
  if(typeof store!=='object'||store===null||!liveStores.has(store as EvidenceFixtureStore)||boundStores.get(db)!==store)return false;
  return sameLiveFixtureDatabase(db,storePrimaries.get(store as EvidenceFixtureStore));
}
