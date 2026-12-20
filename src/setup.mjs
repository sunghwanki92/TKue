import {createInterface} from 'node:readline'
import {Guide} from './onboarding.mjs'
import {setupServer} from './setup-server.mjs'
import {openUrl} from './readiness.mjs'
process.umask(0o077)
const manual=process.argv.includes('--manual')
let timer,reader,guide,ui,closing=false
const say=console.log
async function close(){
 if(closing)return
 closing=true
 clearInterval(timer)
 if(reader)reader.close()
 await ui?.close()
 await guide?.close()
 say('Tkue 연결을 종료했습니다.')
 process.exit(process.exitCode||0)
}
for(const signal of ['SIGINT','SIGTERM','SIGHUP'])process.on(signal,()=>void close())
function prompt(){
 reader=createInterface({input:process.stdin,output:process.stdout})
 reader.on('close',()=>{if(reader?.closed&&!closing&&!guide.runningTool)void close()})
 reader.on('SIGINT',()=>void close())
 reader.on('line',async raw=>{
  const key=raw.trim().toLowerCase()
  if(key==='q')return void close()
  if(key==='b')return void show()
  if(key==='p'){await guide.action('new').catch(()=>{});return}
  if(key==='c'){
   if(guide.stage!=='ready'||guide.runningTool||guide.busy){say('먼저 연결 화면에서 시작해 주세요.');return}
   const old=reader
   reader=null
   old.close()
   await guide.launchCodex()
   if(!closing)prompt()
  }
 })
}
async function show(){
 if(manual)return say(ui.url)
 try{await openUrl(ui.url)}
 catch{say('브라우저가 열리지 않으면 아래 주소를 이 PC에서만 여세요. 다른 사람에게 보내지 마세요.');say(ui.url)}
}
try{
 guide=new Guide()
 ui=await setupServer(guide,{stop:close})
 say('Tkue AI승인함   ·   '+guide.os+'   ·   Node.js '+process.versions.node+' 내장')
 say('이 창을 열어 두고 브라우저에서 안내를 따라 주세요.')
 say('B  연결 화면 다시 열기      C  사본에서 Codex 열기      Q  종료')
 prompt()
 void guide.init()
 timer=setInterval(()=>void guide.tick().catch(()=>{}),550)
 await show()
}catch{
 say('시작할 수 없습니다. ZIP을 모두 풀었는지, 사용자 폴더에 사본을 만들 수 있는지 확인해 주세요.')
 process.exitCode=1
 await close()
}
