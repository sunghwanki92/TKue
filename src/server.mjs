import fs from 'node:fs'
import {createServer} from 'node:http'
import {randomInt} from 'node:crypto'
import {generateVAPIDKeys,sendNotification} from 'web-push'
import {load,commit,nonce,hash,join} from './workspace.mjs'
import {check} from './protect.mjs'
import {reasonOf,reasons} from './review.mjs'

const publicFiles=new Map(Object.entries({
 '/':['index.html','text/html; charset=utf-8'],
 '/app.js':['app.js','text/javascript; charset=utf-8'],
 '/ui.css':['ui.css','text/css; charset=utf-8'],
 '/worker.js':['worker.js','text/javascript; charset=utf-8'],
 '/app.webmanifest':['app.webmanifest','application/manifest+json'],
 '/icon.png':['icon.png','image/png'],
 '/large.png':['large.png','image/png']
}))
const paths=new Set(['/pair','/native','/preview','/api','/undo','/notify','/device','/leave'])
const header={
 'cache-control':'no-store','x-content-type-options':'nosniff','x-frame-options':'DENY',
 'referrer-policy':'no-referrer','cross-origin-resource-policy':'same-origin','cross-origin-opener-policy':'same-origin',
 'content-security-policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; font-src 'self'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'",
 'permissions-policy':'camera=(), microphone=(), geolocation=(), usb=(), payment=()'
}
export function allowPush(s){
 check(s && typeof s.endpoint==='string' && s.endpoint.length<1024 &&
  /^https:\/\/web\.push\.apple\.com\/[A-Za-z0-9_~.%-]+(?:\/[A-Za-z0-9_~.%-]+)*$/.test(s.endpoint) &&
  typeof s.keys?.auth==='string' && /^[A-Za-z0-9_-]{22}$/.test(s.keys.auth) &&
  typeof s.keys?.p256dh==='string' && /^[A-Za-z0-9_-]{87}$/.test(s.keys.p256dh),'denied')
 return {endpoint:s.endpoint,keys:{p256dh:s.keys.p256dh,auth:s.keys.auth}}
}
async function input(req){
 check(/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers['content-type']||''),'denied')
 const max=1024*1024
 check(!(Number(req.headers['content-length'])>max),'size')
 let seen=0
 const data=[]
 for await(const chunk of req){seen+=chunk.length;check(seen<=max,'size');data.push(chunk)}
 const obj=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(Buffer.concat(data)))
 check(obj&&Object.getPrototypeOf(obj)===Object.prototype,'scope')
 return obj
}
function itemOf({task,fault},pc) {
 if(fault)return {pc,id:hash(pc+'blocked'+fault).slice(0,32),phase:'blocked'}
 if(!task)return null
 const phase=task.status==='pending'?'request':task.undo?.status==='restored'?'restored':'saved'
 return {id:task.id,pc,phase}
}
export async function serve(gate,{privateHost='',owner='',port=0,poll=2000,send=sendNotification,wizard=null}={}){
 const record=join(gate.root,'.devices.json')
 const devices=fs.existsSync(record)?load(record):{version:1,vapid:generateVAPIDKeys(),members:[]}
 check(devices.version===1 && Array.isArray(devices.members))
 const save=()=>commit(record,devices)
 const pc=gate.pc
 let local='',challenge=null,desktop=null,closed=false
 const waiters=new Set()
 const pending=new Set()
 const code=()=>{
  const value=String(randomInt(100000000)).padStart(8,'0')
  challenge={value,expires:Date.now()+300000,attempts:5}
  return value
 }
 const desktopPass=()=>{
  check(wizard&&!closed,'denied')
  desktop={value:nonce(32),expires:Date.now()+30000}
  return desktop.value
 }
 const currentCode=()=>challenge&&challenge.expires>Date.now()&&challenge.attempts>0?{value:challenge.value,expires:challenge.expires}:null
 const revoke=()=>{
  devices.members=[]
  desktop=null
  challenge=null
  gate.previews.clear()
  save()
  for(const wake of waiters)wake()
 }
 let last='',since=0
 function snapshot(){
  const snap=gate.inspect(),item=itemOf(snap,pc)
  const version=hash(JSON.stringify(item))
  if(version!==last){
   since=Date.now()
   last=version
   for(const wake of waiters)wake()
  }
  const items=item?[{...item,at:since}]:[]
  return {snap,feed:{active:true,version,items}}
 }
 function longpoll(res){
  return new Promise(resolve=>{
   const wake=()=>{
    clearTimeout(timer)
    res.removeListener('close',wake)
    waiters.delete(wake)
    resolve()
   }
   const timer=setTimeout(wake,24000)
   waiters.add(wake)
   res.once('close',wake)
  })
 }
 // At most one in-flight notification for each enrolled home screen.
 // Content stays on the PC. Only a task ID and event type go to Apple.
 async function push(member,feed){
  if(!member.subscription || pending.has(member) || !feed.items.length ||
     member.sent===feed.version || member.retry>Date.now() || since+2200>Date.now())return
  pending.add(member)
  const sub=member.subscription
  try{
   const {id,phase}=feed.items[0]
   await send(allowPush(sub),JSON.stringify({id,phase,pc}),{
    TTL:300,urgency:'high',timeout:8000,
    vapidDetails:{...devices.vapid,subject:'https://tomkinice.com/go/tkue'}
   })
   if(member.subscription===sub)member.sent=feed.version
  } catch(e){
   if(member.subscription===sub){
    if([404,410].includes(e.statusCode))delete member.subscription
    member.retry=Date.now()+60000
   }
  } finally {
   pending.delete(member)
   if(!closed && devices.members.includes(member))try{save()}catch{}
  }
 }
 function tick(){
  if(!waiters.size&&!devices.members.some(d=>d.subscription))return
  const {feed}=snapshot()
  for(const member of devices.members)void push(member,feed)
 }
 const interval=setInterval(tick,poll)
 interval.unref()
 const server=createServer({requestTimeout:12000,headersTimeout:8000},async(req,res)=>{
  const respond=(status,body,extra={})=>{
   if(!res.destroyed&&!res.writableEnded){
    res.writeHead(status,{...header,'content-type':'application/json; charset=utf-8',...extra})
    res.end(JSON.stringify(body))
   }
  }
  try{
   const h=req.headers,host=h.host||''
   const remote=!!privateHost && host===privateHost
   const origin=remote?'https://'+privateHost:local
   if(remote)check(owner && h['tailscale-user-login']===owner,'denied')
   else check(local==='http://'+host &&
    !Object.keys(h).some(n=>n==='forwarded'||n.startsWith('x-forwarded-')||n.startsWith('tailscale-')),'denied')
   if(req.method==='GET'){
    if(wizard&&remote&&req.url==='/tkue/ready')return respond(200,{session:wizard.tag})
    const file=publicFiles.get(req.url)
    if(!file)return respond(404,{error:'unknown'})
    const body=fs.readFileSync(new URL('../web/'+file[0],import.meta.url))
    res.writeHead(200,{...header,'content-type':file[1]})
    return res.end(body)
   }
   const browser=h['x-tkue']==='web'
   check(req.method==='POST' && (browser ? h.origin===origin && req.url.startsWith('/tkue/') :
    remote && h['x-tkue']==='android' && h.origin===undefined),'denied')
   const route=browser?req.url.slice(5):req.url
   check(paths.has(route),'denied')
   const kind=browser?(remote?'web':'local'):'android'
   const cookie=remote?'__Secure-TkueDevice':'TkueLocal'
   const attrs='; Path=/tkue/; HttpOnly; SameSite=Strict'+(remote?'; Secure':'')
   if(route==='/pair'){
    const data=await input(req)
    check(!closed,'denied')
    const now=Date.now()
    if(Object.hasOwn(data,'desktop')){
     check(wizard&&!remote&&browser&&desktop&&desktop.expires>now&&data.desktop===desktop.value,'denied')
     desktop=null
    }else{
     if(wizard)check(remote===!!privateHost,'denied')
     check(challenge&&challenge.expires>now&&challenge.attempts-- > 0&&challenge.value===data.code,'denied')
     challenge=null
    }
    devices.members=devices.members.filter(m=>m.joined+7776000000>now)
    check(devices.members.length<12,'denied')
    const token=nonce(32),digest=hash(token)
    const member={digest,kind,host:remote?privateHost:'local',joined:Date.now()}
    devices.members.push(member)
    try{save()}catch(e){devices.members.pop();throw e}
    wizard?.event('paired',kind,digest)
    if(browser)return respond(200,{ok:true},{'set-cookie':cookie+'='+token+attrs+'; Max-Age=7776000'})
    return respond(200,{ok:true,pc,token})
   }
   const raw=browser?(h.cookie||'').split(/;\s*/).find(c=>c.startsWith(cookie+'='))?.slice(cookie.length+1):
    /^Bearer ([a-f0-9]{64})$/.exec(h.authorization||'')?.[1]
   check(typeof raw==='string' && /^[a-f0-9]{64}$/.test(raw),'denied')
   const actor=hash(raw)
   const member=devices.members.find(m=>m.digest===actor && m.kind===kind && m.host===(remote?privateHost:'local'))
   const active=()=>check(!closed && member && devices.members.includes(member) && member.joined+7776000000>Date.now(),'denied')
   active()
   const data=await input(req)
   active()
   const ok=body=>respond(200,body)

   switch(route){
    case '/leave':
     devices.members=devices.members.filter(m=>m!==member)
     gate.previews.delete(actor)
     save()
     wizard?.event('left',kind,actor)
     for(const wake of waiters)wake()
     return respond(200,{ok:true},browser?{'set-cookie':cookie+'='+attrs+'; Max-Age=0'}:{})
    case '/device':return ok({pc,canPush:remote&&browser,key:devices.vapid.publicKey,
     endpoint:member.subscription?hash(member.subscription.endpoint):''})
    case '/notify':
     check(browser&&remote,'denied')
     if(data.subscription===null)delete member.subscription
     else member.subscription=allowPush(data.subscription)
     delete member.retry
     member.sent=snapshot().feed.version
     save()
     return ok({ok:true})
    case '/preview':return ok(gate.preview(actor,data))
    case '/api':{
     const result=gate.approve(actor,data)
     snapshot()
     return ok(result)
    }
    case '/undo':{
     const result=gate.undo(actor,data)
     snapshot()
     return ok(result)
    }
    case '/native':
     switch(data.action){
      case 'inbox':{
       wizard?.event('inbox',kind,actor)
       const {snap:{task,fault},feed}=snapshot()
       if(browser && data.after===feed.version)return ok({same:true})
       return ok({slot:kind,mode:'copy',pc,version:feed.version,online:[pc],faults:fault?[pc]:[],
        reason:fault?reasons[fault]:'',tasks:task?[task]:[]})
      }
      case 'diff':return ok(gate.diff(data))
      case 'start':case 'stop':case 'display':case 'opened':return ok({active:true})
      case 'wait':{
       let {feed}=snapshot()
       if(data.after===feed.version){
        check(waiters.size<24,'offline')
        await longpoll(res)
        active()
        feed=snapshot().feed
       }
       return ok(feed)
      }
     }
   }
   respond(400,{error:'unknown'})
  }catch(e){
   const error=reasonOf(e)
   respond(error==='denied'?403:409,{error,message:reasons[error]})
  }
 })
 server.maxConnections=64
 await new Promise((resolve,reject)=>{
  server.once('error',reject)
  server.listen(port,'127.0.0.1',()=>{local='http://127.0.0.1:'+server.address().port;resolve()})
 })
 return {local,code,currentCode,desktopPass,revoke,count:()=>devices.members.filter(m=>m.joined+7776000000>Date.now()).length,close:()=>new Promise(resolve=>{
  closed=true
  clearInterval(interval)
  for(const wake of waiters)wake()
  server.close(resolve)
  server.closeAllConnections()
 })}
}
