import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawn,spawnSync} from 'node:child_process'
import {check} from './protect.mjs'
import {directory,join,load,nonce,saveNew} from './workspace.mjs'

const win=process.platform==='win32'
export function lockWorkspace(folder){
 const file=join(directory(folder),'.active.json')
 const id=nonce()
 if(fs.existsSync(file)){
  const {pid}=load(file)
  check(Number.isSafeInteger(pid)&&pid>0,'active')
  try{process.kill(pid,0);throw Error('active')}catch(e){check(e.code==='ESRCH','active')}
  fs.renameSync(file,join(folder,'.inactive-'+nonce()))
 }
 saveNew(file,JSON.stringify({id,pid:process.pid}))
 return ()=>{try{if(load(file).id===id)fs.unlinkSync(file)}catch{}}
}

function executable(name){
 const extras=win?[join(process.env.ProgramFiles||'C:\\Program Files','Tailscale'),join(process.env.APPDATA||os.homedir(),'npm')]:
  ['/opt/homebrew/bin','/usr/local/bin',join(os.homedir(),'.local','bin'),'/Applications/Tailscale.app/Contents/MacOS']
 for(const dir of [...(process.env.PATH||'').split(path.delimiter),...extras]){
  if(!path.isAbsolute(dir)||dir===process.cwd())continue
  const file=join(dir,name+(win?'.exe':''))
  if(fs.statSync(file,{throwIfNoEntry:false})?.isFile())return [file]
  if(win&&name==='codex'){
   const cli=join(dir,'node_modules','@openai','codex','bin','codex.js')
   if(fs.statSync(cli,{throwIfNoEntry:false})?.isFile())return [process.execPath,cli]
  }
 }
 throw Error(name)
}
function status(args){
 const [bin]=executable('tailscale')
 const result=spawnSync(bin,[...args,'--json'],{encoding:'utf8',timeout:10000,maxBuffer:4*1024*1024,windowsHide:true})
 check(result.status===0,'tailscale')
 return JSON.parse(result.stdout)
}
export function configuration(s,current){
 const name=s.Self?.DNSName?.replace(/\.$/,'')||''
 const owner=s.User?.[s.Self?.UserID]?.LoginName
 check(s.BackendState==='Running'&&s.Self?.Online&&owner&&/^[a-z0-9-]+\.[a-z0-9-]+\.ts\.net$/.test(name)&&
   s.CertDomains?.includes(name),'tailscale')
 function checkPorts(obj){
  check(obj!==null&&typeof obj==='object','tailscale')
  for(const field of ['TCP','Web','AllowFunnel'])for(const key of Object.keys(obj[field]||{}))
   check(!/(^|:)8479$/.test(key),'port')
  for(const child of [...Object.values(obj.Foreground||{}),...Object.values(obj.Services||{})])checkPorts(child)
 }
 checkPorts(current)
 return {privateHost:name+':8479',owner}
}
export const network=()=>configuration(status(['status']),status(['serve','status']))
export function forward(local,config,onExit) {
 const fresh=network()
 check(fresh.privateHost===config.privateHost&&fresh.owner===config.owner,'tailscale')
 const [bin]=executable('tailscale')
 const link=spawn(bin,['serve','--https=8479',local],{stdio:['ignore','ignore','pipe'],windowsHide:true})
 link.stderr.resume()
 link.once('error',()=>{})
 link.once('close',onExit)
 return link
}
export function codex(folder){
 const [bin,...args]=executable('codex')
 const cwd=directory(join(folder,'Proposals'))
 return new Promise((resolve,reject)=>{
  const proc=spawn(bin,[...args,'--sandbox','workspace-write'],{cwd,stdio:'inherit'})
  proc.once('error',reject)
  proc.once('exit',resolve)
 })
}
export function openLocal(url){
 check(/^http:\/\/127\.0\.0\.1:\d+$/.test(url))
 const tool=win?join(process.env.SystemRoot,'explorer.exe'):process.platform==='darwin'?'/usr/bin/open':'/usr/bin/xdg-open'
 const proc=spawn(tool,[url],{stdio:'ignore',detached:true})
 proc.on('error',()=>{})
 proc.unref()
}
