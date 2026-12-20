import fs from 'node:fs'
import path from 'node:path'
import {homedir} from 'node:os'
import {createInterface} from 'node:readline/promises'
import {fileURLToPath} from 'node:url'
import qr from 'qrcode'
import {directory,join,nonce} from './workspace.mjs'
import {Review,setup,reasons} from './review.mjs'
import {network,forward,codex,openLocal,lockWorkspace} from './launch.mjs'

process.umask(0o077)
const say=console.log
let reader,unlock,server,link,closing=false,stopper
function openPrompt(){
 reader=createInterface({input:process.stdin,output:process.stdout})
 reader.on('SIGINT',()=>void quit())
 reader.on('close',()=>{if(reader?.closed&&!closing)void quit()})
}
const ask=async prompt=>(await reader.question(prompt)).trim()
async function quit(){
 if(closing)return
 closing=true
 reader?.close()
 if(link&&link.exitCode===null)link.kill()
 if(server)await server.close()
 unlock?.()
 clearTimeout(stopper)
 process.exit(process.exitCode||0)
}
process.on('SIGINT',()=>void quit())
process.on('SIGTERM',()=>void quit())
process.on('SIGHUP',()=>void quit())
const sample=fileURLToPath(new URL('../demo/',import.meta.url))
const base=join(homedir(),'TkueCopies')
const notes={
 ...reasons,
 active:'이 사본은 실행 중입니다. 이미 연 창을 확인하세요.',
 port:'기존 연결이 8479번을 사용 중입니다. 설정을 그대로 두었습니다.',
 tailscale:'Tailscale 로그인과 HTTPS 사용 가능 여부를 본인 기기에서 확인하세요.',
 EADDRINUSE:'이미 실행 중인 Tkue 창 또는 19479번 포트를 확인하세요.',
 selection:'목록에 있는 번호를 입력하세요.',
 codex:'Codex CLI를 찾을 수 없습니다. 다른 편집기로 제안 폴더를 열어도 됩니다.'
}
const explain=e=>say('\n'+(notes[e.code]||notes[e.message]||notes.storage))
async function choose(){
 if(!fs.existsSync(base))fs.mkdirSync(base,{mode:0o700})
 directory(base)
 const choices=fs.readdirSync(base,{withFileTypes:true}).filter(x=>x.isDirectory()&&/^(demo|copy)-\d{12}-[0-9a-f]{8}$/.test(x.name))
  .map(x=>x.name).sort((a,b)=>b.slice(5).localeCompare(a.slice(5)))
 say('\n  Tkue AI승인함     사본에서 시작하기\n')
 say('1  예제 폴더 만들기   ·   처음이라면 이쪽부터')
 say('2  내가 준비한 작은 사본 가져오기')
 for(const [i,name]of choices.entries())say((i+3)+'  이어서 열기   '+name)
 const n=Number(await ask('\n번호를 선택하세요  '))
 if(!Number.isInteger(n)||n<1||n>choices.length+2)throw Error('selection')
 if(n>2)return {folder:join(base,choices[n-3]),demo:false}
 let source=sample
 if(n===2){
  say('\n기밀, 개인정보, 인증 파일, 숨김 파일, 설치 모듈을 제외한 전용 폴더만 사용하세요.')
  say('한 파일 64 KiB, 첨부 하나 8 MiB, 전체 128개와 24 MiB 이내입니다.')
  const value=(await ask('사본 폴더의 전체 경로  ')).replace(/^"(.+)"$/,'$1').replace(/^'(.+)'$/,'$1')
  if(!path.isAbsolute(value)||/[^\S ]/.test(value))throw Error('scope')
  source=directory(value)
  if(source===homedir()||source===path.parse(source).root||source===base||base.startsWith(source+path.sep))throw Error('scope')
 }
 const stamp=new Date().toISOString().replace(/\D/g,'').slice(0,12)
 const folder=join(base,(n===1?'demo':'copy')+'-'+stamp+'-'+nonce(4))
 setup(source,folder)
 return {folder,demo:n===1}
}
async function main(){
 openPrompt()
 const {folder,demo}=await choose()
 unlock=lockWorkspace(folder)
 const gate=new Review(folder)
 const {serve}=await import('./server.mjs')
 say('\n1  이 PC에서 먼저 연습')
 say('2  내 Tailscale 계정으로 휴대폰·태블릿 연결   ·   이 창이 열려 있는 동안만')
 const mode=await ask('연결 방식  ')
 if(!['1','2'].includes(mode))throw Error('selection')
 let config={}
 if(mode==='2'){
  try{config=network()}catch(e){
   explain(e)
   say('이 PC에서만 열겠습니다.')
  }
 }
 server=await serve(gate,{...config,port:19479})
 const pair=()=>say('\n내 기기에 입력할 번호   '+server.code()+'   ·   한 번, 5분 이내\n화면을 공유하거나 이 번호를 전달하지 마세요.')
 say('\n제안을 쓸 폴더   '+join(folder,'Proposals'))
 say('저장 결과        '+join(folder,'Approved'))
 say('이 PC에서 열기   '+server.local)
 if(config.privateHost){
  const remote='https://'+config.privateHost
  link=forward(server.local,config,()=>{if(!closing)say('\n휴대 기기 연결이 종료되었습니다. PC 안에서는 계속 사용할 수 있습니다.')})
  say('\n본인 기기의 Tailscale에서 아래 주소를 사용하세요. QR에는 주소만 들어 있습니다.')
  say(await qr.toString(remote,{type:'terminal',small:true,margin:2}))
  say(remote)
  say('아이패드는 Safari로 이 주소를 연 뒤 공유 → 홈 화면에 추가 → 새 아이콘에서 연결하세요.')
  say('Android는 Tkue AI승인함에 이 주소와 아래 번호를 입력하세요.')
 }
 pair()
 if(!config.privateHost)openLocal(server.local)
 if(demo)say('\n예제에서는 D를 누르면 두 군데가 바뀝니다. 앱에서 한 곳만 선택해 보세요.')
 say('\nC  이 사본에서 Codex 열기     P  다음 기기 연결 번호     B  PC 브라우저 열기')
 say('X  내 기기 연결 모두 해제     Q  종료')
 let first=demo
 while(!closing){
  const answer=(await ask('\nTkue  ›  ')).toLowerCase()
  if(answer==='q')return
  if(answer==='p')pair()
  if(answer==='b')openLocal(server.local)
  if(answer==='d'&&first){
   first=false
   const target=join(folder,'Proposals','README.md')
   const s=fs.readFileSync(join(sample,'README.md'),'utf8')
   const status=gate.inspect()
   if(status.fault||status.task||fs.readFileSync(target,'utf8')!==s)say('이미 작업한 내용이 있어 그대로 유지합니다.')
   else {
    fs.writeFileSync(target,s.replace('오늘의 작업','내일의 작업').replace('## 마무리','## 정리 순서'))
    say('승인함에서 README.md를 열고 저장할 줄을 골라 보세요.')
   }
  }
  if(answer==='c'){
   say('지원되는 파일만 수정하세요. 제안이 끝날 때까지 기다렸다가 승인하세요. Codex 종료 후 이 메뉴로 돌아옵니다.')
   const old=reader
   reader=null
   old.close()
   try{await codex(folder)}catch(e){explain(e)}
   openPrompt()
  }
  if(answer==='x'&&(await ask('등록 '+server.count()+'개를 전부 끊으려면 해제 입력  '))==='해제'){
   server.revoke()
   say('기기 등록을 모두 해제했습니다.')
  }
 }
}
try{await main()}catch(e){explain(e);process.exitCode=1}
await quit()
