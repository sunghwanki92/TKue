// A local, interactive installer handoff. The browser never supplies a URL, command or file path.
import {promises as fs} from 'node:fs'
import {createHash} from 'node:crypto'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import path from 'node:path'
import os from 'node:os'
const exec=promisify(execFile)
const win=process.platform==='win32'
const targets=Object.freeze({
 darwin:Object.freeze({name:'Tailscale-1.106.7-macos.pkg',bytes:22596315,hash:'f780fb344d96867fea5ba880237c632748454b100d13ac0fe8785d7fedb6859d'}),
 win32:Object.freeze({name:'tailscale-setup-1.106.6.exe',bytes:1105992,hash:'91d41e542cf8869f071e3c7cc6d4b932fc7003d32d23e61a092cfcddea047045'})
})
export function installerInfo(platform=process.platform){
 const entry=targets[platform]
 if(!entry?.name)throw Error('platform')
 return {...entry,url:'https://pkgs.tailscale.com/stable/'+entry.name}
}
export const powershell=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe')
const flags=['-NoLogo','-NonInteractive','-NoProfile','-Command']
const options={timeout:45000,windowsHide:true,maxBuffer:1024*1024}
export async function downloadChecked({bytes,hash,url},response,handle,progress=()=>{}){
 if(!response.ok||response.status!==200||response.redirected||response.url!==url||!response.body)throw Error('download')
 if(response.headers.get('content-length')!==null&&Number(response.headers.get('content-length'))!==bytes)throw Error('checksum')
 const sha=createHash('sha256')
 let total=0
 for await(const chunk of response.body){
  total+=chunk.length
  if(total>bytes)throw Error('checksum')
  sha.update(chunk)
  await handle.writeFile(chunk)
  progress(Math.floor(total*100/bytes))
 }
 if(total!==bytes||sha.digest('hex')!==hash)throw Error('checksum')
}
async function verify(file,spec){
 try{
  const s=await fs.lstat(file)
  if(!s.isFile()||s.nlink!==1||s.size!==spec.bytes||path.basename(file)!==spec.name)throw Error()
  const actual=createHash('sha256').update(await fs.readFile(file)).digest('hex')
  if(actual!==spec.hash)throw Error()
  if(win){
   const cmd="$ErrorActionPreference='Stop';$s=Get-AuthenticodeSignature -LiteralPath $env:TKUE_CHECK_FILE;if($s.Status -ne 'Valid' -or $s.SignerCertificate.Subject -notmatch '(^|, )O=\"?Tailscale Inc\\.?\"?(,|$)'){exit 1}"
   await exec(powershell,[...flags,cmd],{...options,env:{...process.env,TKUE_CHECK_FILE:file}})
  }else{
   const {stdout}=await exec('/usr/sbin/pkgutil',['--check-signature',file],{...options,env:{...process.env,LANG:'C',LC_ALL:'C'}})
   if(!stdout.includes('Developer ID Installer: Tailscale Inc. (W5364U7YZB)'))throw Error()
   await exec('/usr/sbin/spctl',['--assess','--type','install',file],options)
  }
 }catch{throw Error('signature')}
}
export async function prepareInstaller({progress,signal}={}){
 const spec=installerInfo()
 const base=await fs.realpath(os.tmpdir())
 const dir=await fs.mkdtemp(path.join(base,'Tkue-setup-'))
 const file=path.join(dir,spec.name)
 let disposed=false
 async function discard(){
  if(disposed)return
  const st=await fs.lstat(dir)
  if(!st.isDirectory()||st.isSymbolicLink())throw Error('storage')
  await fs.unlink(file).catch(e=>{if(e.code!=='ENOENT')throw e})
  await fs.rmdir(dir)
  disposed=true
 }
 try{
  const timeout=AbortSignal.timeout(180000)
  const res=await fetch(spec.url,{signal:signal?AbortSignal.any([signal,timeout]):timeout,redirect:'error',referrerPolicy:'no-referrer',credentials:'omit'})
  const output=await fs.open(file,'wx',0o600)
  try{
   await downloadChecked(spec,res,output,progress)
   await output.sync()
  }finally{await output.close()}
  await verify(file,spec)
  return {discard,async open(){
   if(disposed||signal?.aborted)throw Error('canceled')
   await verify(file,spec)
   if(signal?.aborted)throw Error('canceled')
   if(win)await exec(powershell,[...flags,"$ErrorActionPreference='Stop'; Start-Process -FilePath $env:TKUE_CHECK_FILE"],{...options,env:{...process.env,TKUE_CHECK_FILE:file}})
   else await exec('/usr/bin/open',[file],options)
  }}
 }catch(e){
  await discard().catch(()=>{})
  throw Error(signal?.aborted?'canceled':['checksum','signature'].includes(e.message)?e.message:'download')
 }
}
