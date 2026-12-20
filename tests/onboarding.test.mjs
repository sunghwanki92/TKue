import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {Workspaces} from '../src/workspaces.mjs'
import {Guide} from '../src/onboarding.mjs'
import {serve} from '../src/server.mjs'
import {setupServer} from '../src/setup-server.mjs'
import {detect,classify} from '../src/readiness.mjs'
import {downloadChecked,installerInfo} from '../src/installer.mjs'

const name='device.example.ts.net'
const info={BackendState:'Running',Self:{Online:true,DNSName:name+'.',UserID:7},User:{7:{LoginName:'owner@example.org'}},CertDomains:[name]}
const ready={...classify(info,{}),bin:'app'}
function fixture(t,initial='missing',extra={}){
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'Tkue-guide-'))
 const d={state:initial,opened:0,app:0,released:0,discarded:0,checks:0,calls:0,reachable:false}
 const driver={
  detect:async()=>d.state==='ready'?ready:{state:d.state},
  prepareInstaller:async({progress})=>{
   d.checks++;progress(100)
   return {open:async()=>d.opened++,discard:async()=>d.discarded++}
  },
  gui:async()=>{d.app++},
  startServe:(bin,local,end,admin)=>{
   d.calls++;d.end=end;d.admin=admin
   return async()=>{d.released++}
  },
  checkReachable:async()=>d.reachable,
  ...extra
 }
 const folders=new Workspaces(home)
 const guide=new Guide({driver,port:0,folders})
 t.after(async()=>{await guide.close();fs.rmSync(home,{recursive:true,force:true})})
 const tick=async()=>{guide.next=0;await guide.tick()}
 return {d,guide,home,folders,tick}
}
test('system readiness distinguishes an absent install, pending access, login, offline, disabled HTTPS, active port and account readiness',async()=>{
 assert.equal((await detect(()=>({}))).state,'missing')
 assert.equal((await detect(()=>({gui:'present'}))).state,'unavailable')
 assert.equal(classify({BackendState:'NeedsLogin'}).state,'login')
 assert.equal(classify({BackendState:'NeedsMachineAuth'}).state,'deviceApproval')
 assert.equal(classify({...info,BackendState:'Stopped'}).state,'offline')
 assert.equal(classify({...info,User:{}}).state,'identity')
 assert.equal(classify({...info,CertDomains:[]}).state,'https')
 assert.equal(classify(info,{AllowFunnel:{[name+':8479']:true}}).state,'busy')
 assert.equal(classify(info,{TCP:{8477:{}}}).state,'ready')
})
test('install is explicitly requested, requested once, resumes after login and HTTPS; no code until reachable',async t=>{
 const {d,guide,tick}=fixture(t)
 await guide.init()
 assert.equal(d.checks,0)
 await guide.action('phone')
 assert.equal(d.checks,0)
 await guide.action('install')
 assert.equal(guide.view().stage,'waiting')
 assert.equal(d.opened,1)
 await tick()
 d.state='login';await tick();await tick()
 assert.equal(d.app,1)
 d.state='https';await tick()
 assert.equal(d.calls,0)
 assert.equal(guide.view().digits,undefined)
 d.state='ready';await tick()
 assert.equal(d.checks,1)
 assert.equal(d.discarded,1)
 assert.equal(d.calls,1)
 assert.equal(guide.view().stage,'starting')
 assert.equal(guide.view().address,undefined)
 await tick();assert.equal(guide.view().digits,undefined)
 d.reachable=true
 await tick()
 const snapshot=guide.view()
 assert.equal(snapshot.stage,'ready')
 assert.equal(snapshot.address,'https://device.example.ts.net:8479')
 assert.match(snapshot.digits,/^[0-9]{8}$/)
 assert.equal(snapshot.lifetime<=300&&snapshot.lifetime>0,true)
 assert.ok(!JSON.stringify(snapshot).includes('owner@example.org'))
 d.end()
 assert.equal(guide.view().stage,'starting')
 assert.equal(guide.view().qr,undefined)
 await tick()
 assert.equal(guide.view().stage,'home')
 assert.equal(guide.view().digits,undefined)
 assert.equal(d.released,1)
})
test('client already present never starts the installer; installation race is harmless',async t=>{
 const {guide,d}=fixture(t,'ready')
 await guide.init()
 await guide.action('install')
 assert.equal(d.checks,0)
 assert.equal(guide.view().error,'denied')
 let pass=0,launch=0
 const b=fixture(t,'missing',{detect:async()=>++pass<3?{state:'missing'}:ready,
  prepareInstaller:async()=>({open:async()=>launch++,discard:async()=>{}})})
 await b.guide.init();await b.guide.action('install')
 assert.equal(launch,0)
 await b.tick()
 assert.equal(b.d.calls,1)
})
test('cancel or signature errors do not launch an installer, expose a session or write demo folders',async t=>{
 for(const reason of ['signature','checksum','download']){
  const {guide,folders}=fixture(t,'missing',{prepareInstaller:async()=>{throw Error(reason)}})
  await guide.init();await guide.action('install')
  assert.equal(guide.view().error,reason)
  assert.equal(guide.view().stage,'home')
  assert.equal(fs.existsSync(folders.base),false)
 }
 const {guide,folders}=fixture(t,'missing',{prepareInstaller:async({signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('canceled'))))})
 await guide.init()
 const action=guide.action('install')
 await new Promise(r=>setImmediate(r))
 await guide.action('cancel')
 await action
 assert.equal(guide.view().error,'canceled')
 assert.equal(fs.existsSync(folders.base),false)
 await guide.action('pc')
 assert.equal(guide.view().mode,'pc')
})
test('signed package download only accepts the pinned origin, size and expected bytes',async()=>{
 for(const os of ['darwin','win32']){
  const m=installerInfo(os)
  assert.equal(new URL(m.url).origin,'https://pkgs.tailscale.com')
  assert.match(m.hash,/^[a-f0-9]{64}$/)
 }
 assert.throws(()=>installerInfo('other'))
 const bytes=Buffer.from('abcdef')
 const spec={url:'https://example.org/test',bytes:6,hash:createHash('sha256').update(bytes).digest('hex')}
 const resp={url:spec.url,headers:new Headers(),status:200,ok:true,body:[bytes.subarray(0,3),bytes.subarray(3)]}
 let s=''
 const sink={writeFile:async b=>{s+=b.toString()}}
 await downloadChecked(spec,resp,sink)
 assert.equal(s,'abcdef')
 for(const overrides of [{url:'https://wrong.example'},{redirected:true},{headers:new Headers({'content-length':'2'})},{status:206},{body:[Buffer.from('abcde')]},{body:[Buffer.from('abcdeg')]},{body:[Buffer.from('abcdefg')]}]){
  await assert.rejects(downloadChecked(spec,{...resp,...overrides},sink))
 }
})
test('a PC-only session does not need a network client or expose a reusable mobile PIN',async t=>{
 const {guide,d,folders}=fixture(t)
 await guide.init()
 await guide.action('pc')
 const s=guide.view()
 assert.equal(s.mode,'pc')
 assert.ok(!s.address&&!s.digits&&!s.qr)
 assert.equal(d.calls+d.checks,0)
 const {url}=await guide.action('desktop')
 const u=new URL(url)
 const pass=u.hash.slice('#desktop='.length)
 const claim=()=>fetch(u.origin+'/tkue/pair',{method:'POST',headers:{origin:u.origin,'x-tkue':'web','content-type':'application/json'},body:JSON.stringify({desktop:pass})})
 const r=await claim()
 assert.equal(r.status,200)
 assert.equal((await claim()).status,403)
 assert.equal(guide.view().seen,false)
 const cookie=r.headers.get('set-cookie').split(';')[0]
 const used=await fetch(u.origin+'/tkue/native',{method:'POST',headers:{origin:u.origin,'x-tkue':'web','content-type':'application/json',cookie},body:'{"action":"inbox"}'})
 assert.equal(used.status,200)
 assert.equal(guide.view().seen,true)
 assert.equal((await used.json()).tasks[0].parts[0].ranges,2)
 const original=guide.view().workspace.id
 await guide.action('back')
 assert.ok(!fs.existsSync(path.join(folders.base,original,'.active.json')))
 await guide.action('pc')
 assert.equal(guide.view().workspace.id,original)
 assert.equal(guide.view().connections,1)
 await guide.action('revoke','confirm')
 assert.equal(guide.view().connections,0)
})
test('setup control is local to this window and rejects commands without correct context',async t=>{
 const {guide,d}=fixture(t)
 const local=await setupServer(guide)
 t.after(()=>local.close())
 const u=new URL(local.url),key=u.hash.slice('#start='.length)
 const cmd=(override={},body={op:'view'})=>fetch(u.origin+'/command',{method:'POST',headers:{origin:u.origin,'content-type':'application/json','x-tkue-setup':key,...override},body:JSON.stringify(body)})
 const r=await fetch(u.origin)
 assert.equal(r.status,200)
 assert.match(r.headers.get('cache-control'),/no-store/)
 assert.ok(!(await r.text()).includes(key))
 for(const alt of [{'x-tkue-setup':'not-the-window'},{origin:'https://example.org'},{'x-forwarded-for':'127.0.0.1'},{'content-type':'text/plain'}]){
  assert.equal((await cmd(alt,{op:'install'})).status,403)
 }
 assert.equal((await cmd({},{op:'choose',path:'test'})).status,403)
 assert.equal(d.checks,0)
 assert.equal((await cmd()).status,200)
})
test('importing makes a private copy, leaves the adjacent directory alone and preserves previous proposals',async t=>{
 const {guide,home,folders}=fixture(t,'ready',{chooseFolder:async()=>path.join(home,'자료 연습')})
 const folder=path.join(home,'자료 연습')
 fs.cpSync(fileURLToPath(new URL('../demo',import.meta.url)),folder,{recursive:true})
 fs.writeFileSync(path.join(home,'ignored.md'),'outside')
 await guide.init()
 await guide.action('choose')
 assert.equal(folders.choice,'import')
 assert.equal(fs.existsSync(folders.base),false)
 await guide.action('pc')
 const copy=guide.session.root
 assert.ok(!fs.existsSync(path.join(copy,'Approved','ignored.md')))
 const name=path.join(copy,'Proposals','README.md')
 const value=fs.readFileSync(name,'utf8')
 const changed=value.replace('오늘','내일')
 fs.writeFileSync(name,changed)
 await guide.action('back')
 await guide.action('pc')
 assert.equal(fs.readFileSync(name,'utf8'),changed)
 assert.equal(fs.readFileSync(path.join(folder,'README.md'),'utf8'),value)
 assert.throws(()=>folders.importFolder(home))
 assert.throws(()=>folders.importFolder(copy))
})
test('a new pairing cannot be marked seen by a request from a previous device',async t=>{
 let notify
 const {guide,d,tick}=fixture(t,'ready',{serve:(gate,cfg)=>{notify=cfg.wizard.event;return serve(gate,cfg)}})
 d.reachable=true
 await guide.action('phone');await tick()
 assert.equal((await guide.action('desktop')).url,undefined)
 assert.equal(guide.view().seen,false)
 notify('paired','web','first')
 notify('inbox','web','first')
 assert.equal(guide.view().seen,true)
 await guide.action('new')
 notify('inbox','web','first')
 assert.equal(guide.view().seen,false)
 notify('paired','android','second')
 assert.equal(guide.view().registered,true)
 assert.equal(guide.view().seen,false)
 notify('inbox','web','first')
 assert.equal(guide.view().seen,false)
 notify('inbox','android','second')
 assert.equal(guide.view().seen,true)
 await guide.action('revoke','confirm')
 assert.equal(guide.view().connections,0)
 assert.equal(guide.view().seen,false)
})
