import fs from 'node:fs'
import path from 'node:path'
import { randomBytes, createHash } from 'node:crypto'
import { MAX_FILE } from './lines.mjs'
import { check, editable, attachment, clean, protect, checkImports } from './protect.mjs'

export const hash = data => createHash('sha256').update(data).digest('hex')
export const nonce = (length=16) => randomBytes(length).toString('hex')
export const join = path.join
const MB = 1024*1024
const decode = new TextDecoder('utf-8', {fatal:true,ignoreBOM:true})
export const encode = value => Buffer.from(value,'utf8')
export function asText(b) {
 try { return decode.decode(b) } catch { throw Error('text') }
}
export function directory(folder) {
 const st=fs.lstatSync(folder)
 check(st.isDirectory() && !st.isSymbolicLink(),'link')
 return fs.realpathSync.native(folder)
}
const validName = name => {
 check(typeof name==='string' && name.length<=150 && name[0]!=='.' &&
  !/[<>:"/\\|?*\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069\u200b\ufeff]|[ .]$/u.test(name) &&
  !/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(name) &&
  !/(?:^|[._ -])(?:credential[s]?|secret[s]?|token[s]?|password[s]?|passwd|id_rsa|service[-_]?account|private[-_]?key|node_modules|auth|env)(?:[._ -]|$)/i.test(name),'scope')
}
function rel(file) {
 check(typeof file==='string' && file.length>0 && file.length<=220 && file.split('/').length<10)
 file.split('/').forEach(validName)
 check(editable.test(file)||attachment.test(file))
 return file
}
export function safePath(root,file) {
 rel(file)
 let dir=directory(root)
 for(const node of file.split('/').slice(0,-1)) dir=directory(join(dir,node))
 return join(dir,path.posix.basename(file))
}
export function readBytes(name, max=4*MB) {
 const st=fs.lstatSync(name)
 check(st.isFile() && !st.isSymbolicLink() && st.nlink===1,'link')
 check(st.size<=max,'size')
 const fd=fs.openSync(name,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0))
 try {
  const next=fs.fstatSync(fd)
  check(st.dev===next.dev && next.ino===st.ino && next.nlink===1 && next.isFile() && next.size===st.size,'drift')
  const buf=Buffer.alloc(st.size)
  let pos=0
  while(pos<buf.length) {
   const n=fs.readSync(fd,buf,pos,buf.length-pos,pos)
   check(n>0,'drift')
   pos+=n
  }
  const after=fs.fstatSync(fd)
  check(after.size===st.size && after.mtimeMs===st.mtimeMs && after.ctimeMs===st.ctimeMs,'drift')
  return buf
 } finally {fs.closeSync(fd)}
}
export function load(file,max=4*MB){return JSON.parse(asText(readBytes(file,max)))}
export function saveNew(file,data) {
 const fd=fs.openSync(file,'wx',0o600)
 try{fs.writeFileSync(fd,data);fs.fsyncSync(fd)} finally{fs.closeSync(fd)}
}
export function syncDir(dir) {
 if(process.platform==='win32')return
 const fd=fs.openSync(dir,fs.constants.O_RDONLY)
 try{fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
}
export function commit(file,value) {
 const dir=path.dirname(file)
 directory(dir)
 const temp=join(dir,'.swap-'+nonce())
 saveNew(temp,JSON.stringify(value))
 fs.renameSync(temp,file)
 syncDir(dir)
}
export function scan(root) {
 const out=new Map(),seen=new Set()
 let total=0,nodes=0
 function walk(folder,prefix) {
  directory(folder)
  const dir=fs.opendirSync(folder)
  try{
   for(let d;(d=dir.readSync());){
    if(d.name==='.DS_Store'&&d.isFile())continue
    check(++nodes<=180,'size')
    validName(d.name)
    const file=prefix+d.name, abs=join(folder,d.name)
    const canonical=file.normalize('NFC').toLowerCase()
    check(!seen.has(canonical) && !d.isSymbolicLink() && file.length<=220 && file.split('/').length<10,'scope')
    seen.add(canonical)
    if(d.isDirectory()){walk(abs,file+'/');continue}
    check(d.isFile() && out.size<128,'scope')
    rel(file)
    const body=readBytes(abs,editable.test(file)?MAX_FILE:8*MB)
    total+=body.length
    check(total<=24*MB,'size')
    out.set(file,body)
   }
  } finally {dir.closeSync()}
 }
 walk(root,'')
 check(out.size>0,'scope')
 return new Map([...out].sort(([a],[b])=>a<b?-1:a>b?1:0))
}
export const manifest = m => [...m].map(([name,body])=>[name,hash(body)])
export const fingerprint = m => hash(JSON.stringify(manifest(m)))
export function validate(files) {
 const names=new Set([...files.keys()].map(s=>s.normalize('NFC')))
 let hasText=false
 for (const [name,bytes] of files) {
  if(!editable.test(name))continue
  hasText=true
  const s=clean(asText(bytes))
  protect(name.normalize('NFC'),s,s,names)
 }
 check(hasText,'scope')
 checkImports(files)
}
function inside(a,b) {
 const r=path.relative(a,b)
 return !r || (!path.isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+path.sep))
}
export function setup(source,work) {
 const from=directory(path.resolve(source)), dest=path.resolve(work)
 const actual=join(directory(path.dirname(dest)),path.basename(dest))
 check(!inside(from,actual) && !inside(actual,from) && !fs.existsSync(actual),'scope')
 const files=scan(from)
 validate(files)
 fs.mkdirSync(actual,{mode:0o700})
 for(const lane of ['Approved','Proposals','Backups']){
  const root=join(actual,lane)
  fs.mkdirSync(root,{mode:0o700})
  if(lane==='Backups')continue
  for(const [name,bytes] of files){
   fs.mkdirSync(path.dirname(join(root,name)),{recursive:true,mode:0o700})
   saveNew(safePath(root,name),bytes)
  }
  check(fingerprint(scan(root))===fingerprint(files),'verify')
 }
 commit(join(actual,'.review.json'),{format:1,revision:nonce(),approved:fingerprint(files),receipt:null})
 return actual
}

// No client-supplied filename participates in a write. Move each original into
// the private transaction directory first. Create the replacement only
// if nothing else has appeared at that path. A conflicting edit is never
// silently overwritten by a recovery or by Undo.
const rootOf=(base,row)=>{
 check(['Approved','Proposals'].includes(row.lane)&&editable.test(rel(row.file)))
 return safePath(join(base,row.lane),row.file)
}
function digest(file) {return hash(readBytes(file,MAX_FILE))}
function install(bytes,dest) {
 // O_EXCL guarantees a simultaneous editor's creation wins.
 saveNew(dest,bytes)
 syncDir(path.dirname(dest))
 check(digest(dest)===hash(bytes),'verify')
}
export function recover(base) {
 const journal=join(base,'.transaction.json')
 if(!fs.existsSync(journal))return
 const {id,rows,prev,next}=load(journal,8*MB)
 check(/^[0-9a-f]{32}$/.test(id) && Array.isArray(rows) && rows.length<=256,'recovery')
 const dir=join(base,'.txn-'+id)
 directory(dir)
 const state=load(join(base,'.review.json'),8*MB)
 if(state.revision===prev){
  for(let i=rows.length-1;i>=0;i--){
   const row=rows[i],old=join(dir,String(i))
   if(!fs.existsSync(old))continue
   const dest=rootOf(base,row)
   const original=readBytes(old,MAX_FILE)
   // The moved original may contain a last-second external edit. Restore
   // those exact bytes, not an earlier copy.
   if(fs.existsSync(dest)){
    const now=digest(dest)
    if(now===hash(original))continue
    check(now===row.after,'recovery')
    const interrupted=join(dir,'aborted-'+nonce())
    fs.renameSync(dest,interrupted)
    if(digest(interrupted)!==row.after) {
     install(readBytes(interrupted,MAX_FILE),dest)
     throw Error('recovery')
    }
   }
   install(original,dest)
  }
 }else check(state.revision===next,'recovery')
 fs.unlinkSync(journal)
 syncDir(base)
 for(let i=0;i<rows.length;i++){
  const moved=join(dir,String(i))
  if(fs.existsSync(moved))fs.unlinkSync(moved)
 }
 for(const n of fs.readdirSync(dir))if(/^aborted-[0-9a-f]{32}$/.test(n)) fs.unlinkSync(join(dir,n))
 if(fs.readdirSync(dir).length===0)fs.rmdirSync(dir)
}
export function transact(base,previous,state,approved,staged,final,checkpoint=()=>{}) {
 const id=nonce(),dir=join(base,'.txn-'+id),rows=[]
 const statePath=join(base,'.review.json')
 check(load(statePath,8*MB).revision===previous.revision,'drift')
 for(const [lane,files] of [['Approved',approved],['Proposals',staged]]){
  for(const [file,before] of files){
   const target=final.get(file)
   if(before.equals(target))continue
   check(editable.test(file),'link')
   rows.push({lane,file,before:hash(before),after:hash(target)})
  }
 }
 check(rows.length>0 && rows.length<=256,'selection')
 fs.mkdirSync(dir,{mode:0o700})
 const start=join(base,'.transaction.json')
 saveNew(start,JSON.stringify({id,rows,prev:previous.revision,next:state.revision}))
 syncDir(base)
 try{
  for(let i=0;i<rows.length;i++){
   const row=rows[i],dest=rootOf(base,row),old=join(dir,String(i))
   check(digest(dest)===row.before,'drift')
   fs.renameSync(dest,old)
   syncDir(dir)
   check(digest(old)===row.before,'drift')
   checkpoint('moved',i)
   install(final.get(row.file),dest)
   checkpoint('written',i)
  }
  for(const lane of ['Approved','Proposals'])check(fingerprint(scan(join(base,lane)))===state.approved,'verify')
  check(load(statePath,8*MB).revision===previous.revision,'drift')
  commit(statePath,state)
 }finally{recover(base)}
}
