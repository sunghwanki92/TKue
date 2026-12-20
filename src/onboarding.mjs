import path from 'node:path'
import qr from 'qrcode'
import {serve} from './server.mjs'
import {check} from './protect.mjs'
import {nonce} from './workspace.mjs'
import {codex} from './launch.mjs'
import {reasons} from './review.mjs'
import {Workspaces} from './workspaces.mjs'
import {prepareInstaller} from './installer.mjs'
import {detect,checkReachable,startServe,gui,chooseFolder,reveal} from './readiness.mjs'

const known=new Set(['offline','installation','busy','noGUI','canceled','selection','port','permission','EADDRINUSE','EACCES','checksum','download','signature','stopped','active','codex','platform','slow','picker','launch'])
const publicError=e=>known.has(e?.message)?e.message:known.has(e?.code)?e.code:Object.hasOwn(reasons,e?.message)?e.message:'storage'
const remote=k=>k==='android'||k==='web'
const canWait=new Set(['missing','unavailable','login','offline','https','deviceApproval','identity'])
export class Guide {
 constructor(opts={}){
  this.os=process.platform==='win32'?'Windows':'Mac'
  this.folders=opts.folders||new Workspaces()
  this.driver={detect,prepareInstaller,checkReachable,startServe,gui,chooseFolder,reveal,serve,...opts.driver}
  this.port=opts.port??19479
  this.stage='home'
  this.net='checking'
  this.err=''
  this.intent=''
  this.closed=false
  this.busy=false
  this.percent=0
  this.signal=new AbortController()
  this.setupFile=null
  this.awaitLaunch=false
  this.session=null
  this.next=0
  this.pending=null
  this.runningTool=false
 }
 // Values emitted here go only to the same-machine setup page.
 view(){
  const s=this.session
  const result={os:this.os,engine:process.versions.node,stage:this.stage,net:this.net,error:this.err,intent:this.intent,
   busy:this.busy,progress:this.percent,workspace:this.folders.options(),tool:this.runningTool}
  if(this.stage==='ready'&&(!s||s.dead||!s.verified||!s.app))result.stage='starting'
  if(!s)return result
  result.example=s.example
  if(this.stage==='starting'&&s.admin)result.admin=s.admin
  if(!s.verified||s.dead||!s.app)return result
  const c=s.app.currentCode()
  const showing=s.received.size>0&&!s.another&&s.waiting.size===0
  const registering=s.waiting.size>0&&!s.another
  Object.assign(result,{mode:s.mode,connections:s.app.count(),seen:showing,registered:registering,another:s.another})
  if(s.mode==='phone'&&!showing&&!registering){
   result.address=s.address
   result.qr=s.qr
   if(c){result.digits=c.value;result.lifetime=Math.max(0,Math.ceil((c.expires-Date.now())/1000))}
  }
  return result
 }
 async run(fn){
  if(this.busy||this.closed)return false
  this.busy=true
  this.pending=Promise.resolve().then(fn)
  try{await this.pending}
  catch(e){
   if(this.closed)return false
   if(this.stage==='starting'||this.stage==='downloading'){
    await this.release()
    this.stage='home';this.intent=''
   }
   this.err=publicError(e)
  }finally{this.busy=false;this.pending=null}
  return true
 }
 async checkNetwork(){
  const info=await this.driver.detect()
  this.net=info.state
  if(this.closed)throw Error('stopped')
  return info
 }
 async init(){await this.run(()=>this.checkNetwork())}
 async install(){
  this.stage='downloading';this.percent=0
  if(!this.setupFile)this.setupFile=await this.driver.prepareInstaller({signal:this.signal.signal,progress:n=>{this.percent=n}})
  if(this.closed)return
  // Recheck after the download. Never reinstall a client that appeared while waiting.
  const {state}=await this.checkNetwork()
  if(state==='missing'){
   try{await this.setupFile.open();this.awaitLaunch=true}catch(e){throw Error(e.message==='signature'?'signature':'installation')}
  }
  this.stage='waiting';this.next=0
 }
 async phone(offerInstall=false,openApp=false){
  const info=await this.checkNetwork()
  if(info.state==='ready'){
   this.awaitLaunch=false
   if(this.setupFile)await this.discard()
   return this.start('phone',info)
  }
  if(!canWait.has(info.state)){this.stage='home';this.intent='';this.err=info.state;return}
  if(info.state==='missing'&&offerInstall)return this.install()
  this.stage='waiting'
  if((openApp||this.awaitLaunch)&&['offline','login','unavailable'].includes(info.state)){
   this.awaitLaunch=false
   try{await this.driver.gui()}catch{this.err='noGUI'}
  }
 }
 async start(mode,info){
  this.stage='starting'
  const folder=this.folders.start()
  const s=this.session={...folder,mode,tag:nonce(16),received:new Set(),waiting:new Set(),another:false,verified:false,dead:false}
  const wizard={tag:s.tag,event:(what,kind,actor)=>{
   if(s!==this.session||s.dead||(mode==='phone')!==remote(kind))return
   if(what==='left'){
    s.received.delete(actor);s.waiting.delete(actor)
    if(!s.received.size&&!s.waiting.size&&!s.app.currentCode())s.app.code()
    return
   }
   if(what==='paired'){s.waiting.add(actor);s.another=false}
   if(what==='inbox'){s.waiting.delete(actor);s.received.add(actor)}
  }}
  const config=info?.config||{}
  s.app=await this.driver.serve(s.gate,{...config,port:this.port,wizard})
  if(this.closed)return
  if(mode==='pc'){
   this.stage='ready';s.verified=true
   return
  }
  const again=await this.checkNetwork()
  check(again.state==='ready'&&again.config.privateHost===config.privateHost&&again.config.owner===config.owner&&again.bin===info.bin,'offline')
  s.address='https://'+config.privateHost
  s.qr=await qr.toDataURL(s.address,{margin:4,width:310,errorCorrectionLevel:'M',color:{dark:'#092F2AFF',light:'#FFFFFFFF'}})
  if(this.closed)return
  s.started=Date.now()
  s.stop=this.driver.startServe(again.bin,s.app.local,()=>{
   if(s!==this.session)return
   s.dead=true
   this.next=0
  },url=>{if(this.session===s)s.admin=url})
  this.next=0
 }
 async probe(){
  const s=this.session
  if(!s||s.mode!=='phone')return
  if(s.dead)throw Error('offline')
  const ok=await this.driver.checkReachable(new URL(s.address).host,s.tag,this.signal.signal)
  if(this.closed||this.session!==s)return
  if(s.dead)throw Error('offline')
  if(ok){
   if(!s.verified){
    s.verified=true
    s.admin=''
    if(!s.received.size&&!s.waiting.size)s.app.code()
   }
   this.stage='ready';this.err='';s.failing=0
   this.next=Date.now()+18000
  }else{
   if(s.verified){
    s.failing=(s.failing||0)+1
    if(s.failing>=2)throw Error('offline')
    this.err='slow'
   }else if(Date.now()-s.started>(s.admin?600000:90000))throw Error('offline')
   this.next=Date.now()+2200
  }
 }
 async tick(){
  if(this.closed||this.busy||this.next>Date.now())return
  if(this.stage==='waiting'){
   await this.run(async()=>{
    this.next=Date.now()+3500
    await this.phone()
   })
  }else if(this.session?.mode==='phone'){
   await this.run(async()=>{
    try{await this.probe()}
    catch(e){
     await this.release()
     this.stage='home';this.intent='';this.net='checking'
     await this.checkNetwork()
     throw e
    }
   })
  }
 }
 async action(op,id){
  const s=this.session
  if(this.closed)throw Error('stopped')
  if(op==='cancel'&&this.stage==='downloading'){this.signal.abort();return {}}
  if(this.busy)throw Error('busy')
  this.err=''
  let reply={}
  await this.run(async()=>{
   if(op==='back'){
    check(!this.runningTool,'active')
    await this.release()
    this.awaitLaunch=false
    this.stage='home';this.intent='';this.next=0
    await this.checkNetwork()
    return
   }
   if(op==='recheck'&&this.stage==='home'){await this.checkNetwork();return}
   if(op==='select'&&this.stage==='home'){this.folders.select(id);return}
   if(op==='choose'&&this.stage==='home'){
    let dir
    try{dir=await this.driver.chooseFolder()}catch{throw Error('picker')}
    if(dir)this.folders.importFolder(dir)
    return
   }
   if(op==='pc'&&['waiting','home'].includes(this.stage)){
    this.awaitLaunch=false
    this.intent='pc';await this.start('pc');return
   }
   if(['phone','install','resume','openApp'].includes(op)&&['waiting','home'].includes(this.stage)){
    if(op==='install')check(this.net==='missing','denied')
    if(this.signal.signal.aborted)this.signal=new AbortController()
    this.intent='phone'
    await this.phone(op==='install',op==='openApp'||op==='phone')
    return
   }
   check(this.stage==='ready'&&s?.verified&&!s.dead,'offline')
   if(op==='new'&&s.mode==='phone'){
    s.waiting.clear()
    s.another=true;s.app.code();return
   }
   if(op==='desktop'&&s.mode==='pc'){
    // This pass is not a portable mobile registration code.
    reply.url=s.app.local+'/#desktop='+s.app.desktopPass();return
   }
   if(op==='reveal'){await this.driver.reveal(path.join(s.root,'Proposals'));return}
   if(op==='result'){await this.driver.reveal(path.join(s.root,'Approved'));return}
   if(op==='revoke'&&id==='confirm'){
    s.app.revoke();s.waiting.clear();s.received.clear();s.another=false
    if(s.mode==='phone')s.app.code()
    return
   }
   throw Error('selection')
  })
  return reply
 }
 async launchCodex(){
  if(this.closed||this.busy||this.runningTool||this.stage!=='ready'||!this.session)return
  this.runningTool=true
  try{await codex(this.session.root)}catch{this.err='codex'}finally{this.runningTool=false}
 }
 async release(){
  const s=this.session
  this.session=null
  if(!s)return
  s.dead=true
  try{await s.stop?.()}finally{
   try{await s.app?.close()}finally{s.unlock()}
  }
 }
 async discard(){
  try{await this.setupFile?.discard();this.setupFile=null}catch{/* OS installer may still have the file open. */}
 }
 async close(){
  if(this.closed)return
  this.closed=true
  this.signal.abort()
  await this.pending?.catch(()=>{})
  await this.release()
  await this.discard()
 }
}
