import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {promisify} from 'node:util'
import {execFile,spawn} from 'node:child_process'
import {configuration} from './launch.mjs'
import {powershell} from './installer.mjs'

const win=process.platform==='win32'
const run=promisify(execFile)
const file=p=>p&&fs.statSync(p,{throwIfNoEntry:false})?.isFile()
const extras=win?[process.env.ProgramW6432,process.env.ProgramFiles].filter(Boolean).map(dir=>path.join(dir,'Tailscale')):['/opt/homebrew/bin','/usr/local/bin','/usr/bin']
const apps=win?[]:['/Applications/Tailscale.app',path.join(os.homedir(),'Applications','Tailscale.app')]
export function findTailscale(){
 const paths=(process.env.PATH||'').split(path.delimiter).filter(d=>path.isAbsolute(d)&&d!==process.cwd())
 const bins=extras.map(p=>path.join(p,win?'tailscale.exe':'tailscale'))
 const gui=win?extras.map(p=>path.join(p,'tailscale-ipn.exe')).find(file):apps.find(p=>file(path.join(p,'Contents','MacOS','Tailscale')))
 if(!win&&gui)bins.push(path.join(gui,'Contents','MacOS','Tailscale'))
 for(const dir of paths)bins.push(path.join(dir,win?'tailscale.exe':'tailscale'))
 const bin=bins.find(file)
 return {bin,gui}
}
async function query(bin,args){
 try{
  const {stdout}=await run(bin,[...args,'--json'],{encoding:'utf8',maxBuffer:8*1024*1024,timeout:7500,windowsHide:true})
  return JSON.parse(stdout)
 }catch(e){
  if(args.length===1&&e.stdout){
   const status=JSON.parse(e.stdout)
   if(['Stopped','NeedsLogin','NoState','NeedsMachineAuth'].includes(status?.BackendState))return status
  }
  throw Error('unavailable')
 }
}
export function classify(status,serving){
 if(status?.BackendState==='NeedsLogin'||status?.BackendState==='NoState')return {state:'login'}
 if(status?.BackendState==='NeedsMachineAuth')return {state:'deviceApproval'}
 if(status?.BackendState!=='Running'||!status.Self?.Online)return {state:'offline'}
 const name=status.Self.DNSName?.replace(/\.$/,'')
 if(!status.User?.[status.Self.UserID]?.LoginName)return {state:'identity'}
 if(!name||!status.CertDomains?.includes(name))return {state:'https'}
 try{return {state:'ready',config:configuration(status,serving)}}
 catch(e){return {state:e.message==='port'?'busy':'unavailable'}}
}
export async function detect(find=findTailscale,read=query){
 try{
  const {bin,gui}=find()
  if(!bin)return {state:gui?'unavailable':'missing'}
  const info=await read(bin,['status'])
  if(info?.BackendState!=='Running'||!info.Self?.Online)return classify(info,{})
  const result=classify(info,await read(bin,['serve','status']))
  if(result.state==='ready')result.bin=bin
  return result
 }catch{return {state:'unavailable'}}
}
export function gui(){
 const app=findTailscale().gui
 if(!app)throw Error('noGUI')
 return new Promise((resolve,reject)=>{
  const proc=spawn(win?app:'/usr/bin/open',win?[]:[app],{stdio:'ignore',windowsHide:true,detached:true})
  proc.once('error',()=>reject(Error('noGUI')))
  proc.once('spawn',()=>{proc.unref();resolve()})
 })
}
export function openUrl(url){
 const u=new URL(url)
 if(u.protocol!=='http:'||u.hostname!=='127.0.0.1'||!u.port||u.username||u.password||u.pathname!=='/'||u.search||!/^#start=[a-f0-9]{64}$/.test(u.hash))throw Error('denied')
 if(win)return run(powershell,['-NoLogo','-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop'; Start-Process -FilePath $env:TKUE_LOCAL_PAGE"],{env:{...process.env,TKUE_LOCAL_PAGE:url},timeout:15000,windowsHide:true})
 return run('/usr/bin/open',[url],{timeout:12000})
}
export async function chooseFolder(){
 const script=[
  "$ErrorActionPreference='Stop'",
  "[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)",
  'Add-Type -AssemblyName System.Windows.Forms',
  '$f=New-Object System.Windows.Forms.FolderBrowserDialog',
  '$f.ShowNewFolderButton=$false',
  "if($f.ShowDialog() -eq 'OK'){[Console]::Write($f.SelectedPath)}",
  '$f.Dispose()'
 ].join(';')
 const {stdout}=await run(win?powershell:'/usr/bin/osascript',win?['-NoLogo','-NoProfile','-NonInteractive','-STA','-Command',script]:
  ['-e','try','-e','POSIX path of (choose folder with prompt "Tkue에서 복사할 작은 연습 폴더를 선택하세요")','-e','on error number -128','-e','return ""','-e','end try'],{timeout:150000,windowsHide:true,encoding:'utf8'})
 const name=stdout.replace(/[\r\n]+$/,'')
 if(!name)return null
 if(!path.isAbsolute(name)||/[\r\n]/.test(name))throw Error('scope')
 return name
}
export async function reveal(folder){
 const full=await fs.promises.realpath(folder)
 return run(win?path.join(process.env.SystemRoot,'explorer.exe'):'/usr/bin/open',[full],{timeout:10000,windowsHide:true}).catch(e=>{if(!win||e.code!==1)throw e})
}
// A foreground Serve process belongs to this window. Never reset or replace another port.
export function startServe(bin,local,ended,approval){
 if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(local))throw Error('scope')
 const proc=spawn(bin,['serve','--https=8479',local],{stdio:['ignore','pipe','pipe'],windowsHide:true})
 let closed=false,tail=''
 const observe=b=>{
  tail=(tail+b.toString('utf8')).slice(-4096)
  const match=tail.match(/https:\/\/login\.tailscale\.com\/f\/serve\?node=[a-zA-Z0-9_-]{1,128}(?=\s)/)
  if(match)approval(match[0])
 }
 proc.stdout.on('data',observe);proc.stderr.on('data',observe)
 proc.once('error',()=>{})
 proc.once('close',()=>{closed=true;ended()})
 return async()=>{
  if(closed)return
  await new Promise(resolve=>{
   const timer=setTimeout(resolve,3200)
   proc.once('close',()=>{clearTimeout(timer);resolve()})
   proc.kill()
  })
 }
}
export async function checkReachable(host,tag,signal){
 if(!/^[a-z0-9-]+\.[a-z0-9-]+\.ts\.net:8479$/.test(host))return false
 try{
  const res=await fetch('https://'+host+'/tkue/ready',{credentials:'omit',redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(3800)])})
  const value=await res.json()
  return res.ok&&value.session===tag
 }catch{return false}
}
