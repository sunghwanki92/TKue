'use strict'
const el=id=>document.getElementById(id)
const panel=el('primary'),actions=el('actions'),facts=el('facts'),choice=el('choice')
const token=/^#start=([0-9a-f]{64})$/.exec(location.hash)?.[1]
let key=token||'',state=null,done=false,pending='',previous='',round=0,accepted=0,failures=0
try{
 if(token)sessionStorage.setItem('tkue.guide',token)
 else key=sessionStorage.getItem('tkue.guide')||''
}catch{}
if(location.hash)history.replaceState(null,'','/')
const links={windows:'https://tailscale.com/download/windows',mac:'https://tailscale.com/download/mac',
 dns:'https://login.tailscale.com/admin/dns',devices:'https://login.tailscale.com/admin/machines',
 mobile:'https://tailscale.com/download',android:'https://tomkinice.com/go/tkue'}
const errors={
 download:'설치 파일을 받지 못했습니다. 인터넷 연결을 확인하고 다시 시도하세요.',
 signature:'배포자 서명을 확인하지 못해 설치를 멈췄습니다. 공식 다운로드 페이지를 이용하세요.',
 checksum:'다운로드한 파일이 확인값과 달라 설치를 중단했습니다. 공식 페이지에서 최신 버전을 확인하세요.',
 installation:'설치 창을 열지 못했습니다. 공식 설치 프로그램을 직접 열어도 여기서 확인할 수 있습니다.',
 offline:'연결을 확인하지 못했습니다. Tailscale의 연결 상태와 HTTPS 설정을 확인한 뒤 다시 시도하세요.',
 slow:'PC 응답을 다시 확인하고 있습니다.',active:'이미 열려 있는 사본입니다. 실행 중인 창을 확인하세요.',
 EADDRINUSE:'다른 프로그램이 연결 주소를 사용 중입니다. 다른 Tkue 창이 열려 있는지 확인하세요.',
 EACCES:'이 PC에서 연결할 권한을 확인하세요.',busy:'기존 연결이 이 포트를 사용하고 있어 그대로 두었습니다.',
 noGUI:'Tailscale 앱을 직접 열어 연결을 켜 주세요. 현재 상태를 계속 확인합니다.',
 codex:'Codex를 열 수 없습니다. PC에서 Codex CLI 설치와 로그인을 확인하세요.',
 canceled:'다운로드를 취소했습니다.',picker:'폴더 선택 창을 열지 못했습니다. PC 화면에서 다시 시도하세요.',
 link:'바로가기 또는 연결된 파일이 있습니다. 일반 파일만 들어 있는 작은 사본으로 시도하세요.',
 scope:'폴더 전체 대신 필요한 문서와 그림만 담은 작은 사본을 고르세요. 숨김 파일이나 설치 폴더는 가져올 수 없습니다.',
 size:'가져오기 한도를 넘었습니다. 폴더는 24 MB와 128개 파일, 문서는 파일당 64 KB까지입니다.',
 sensitive:'인증 정보로 보이는 내용이 있습니다. 민감한 파일을 뺀 별도 사본을 준비하세요.',
 'missing-link':'사진 또는 첨부 연결이 빠져 있습니다. PC에서 확인해 주세요.',
 syntax:'코드 또는 JSON 문법을 확인하세요.',storage:'폴더를 열 수 없습니다. 위치와 사용 권한을 확인하세요.',
 unavailable:'Tailscale을 열어 연결 상태를 확인하세요.',denied:'이 PC에서 연결 화면을 다시 열어 주세요.'
}
function add(parent,type,text='',cls=''){
 const node=document.createElement(type)
 if(text)node.textContent=text
 if(cls)node.className=cls
 parent.append(node)
 return node
}
function button(node,text,cls,fn){
 const b=add(node,'button',text,cls)
 b.type='button';b.onclick=fn
 return b
}
function action(title,op,cls=''){return button(actions,title,cls,()=>send(op))}
function link(node,url,label,cls=''){
 const a=add(node,'a',label,cls)
 a.href=url;a.target='_blank';a.rel='noopener noreferrer'
 return a
}
function describe(title,copy){
 const h=add(panel,'h2',title)
 h.id='focusTitle'
 add(panel,'p',copy)
}
function callout(txt,warn=false){return add(panel,'div',txt,warn?'callout warnbox':'callout')}
function steps(list){
 const ol=add(panel,'ol','','how')
 for(const s of list)add(ol,'li',s)
}
function showError(msg){
 el('message').hidden=!msg
 el('message').textContent=msg||''
}
function confirmAction(title,txt,label,op){
 el('confirmTitle').textContent=title;el('confirmText').textContent=txt
 el('accept').textContent=label
 el('accept').onclick=()=>{el('confirm').close();send(op,'confirm')}
 el('confirm').showModal()
}
el('dismiss').onclick=()=>el('confirm').close()
el('stop').onclick=()=>confirmAction('이 PC에서 종료할까요?','기기 연결과 알림이 중단됩니다. 작업 사본과 백업은 남아 있습니다.','종료','stop')
function fact(label,sub,ok){
 const row=add(facts,'div','','fact '+(ok===true?'ok':ok===false?'warn':''))
 add(row,'i',ok===true?'✓':ok===false?'!':'·')
 const text=add(row,'div')
 add(text,'b',label);add(text,'small',sub)
}
const statuses={
 checking:'기기 상태를 확인하고 있습니다',missing:'처음 한 번 설치가 필요합니다',unavailable:'앱 연결을 확인해 주세요',
 login:'본인 계정으로 로그인해 주세요',deviceApproval:'관리자 승인이 필요합니다',identity:'개인 계정의 기기인지 확인하세요',
 offline:'연결을 켜 주세요',https:'HTTPS 확인이 필요합니다',ready:'로그인과 HTTPS 준비 완료',busy:'이미 사용 중인 연결이 있습니다'
}
function sidebar(s){
 facts.replaceChildren()
 add(facts,'h3','준비 상태')
 fact('Node.js '+s.engine,'Tkue에 포함 · 별도 설치 없음',true)
 if(s.intent==='pc')fact('Tailscale','이 PC에서만 쓸 때는 필요 없어요',null)
 else fact('Tailscale',statuses[s.net],s.net==='checking'?null:s.net==='ready')
 const local=s.mode==='pc'
 fact(local?'내 승인함':'휴대 기기',s.seen?'승인함 열림':s.registered?'등록 완료 · 앱을 열어 주세요':s.mode?(local?'아래에서 승인함을 열 수 있어요':'연결 번호 입력 대기'):'기기 연결 전',s.seen?true:null)
 choice.replaceChildren()
 const w=s.workspace
 if(s.stage==='home'){
  const label=add(choice,'label','어떤 작업으로 시작할까요?')
  label.htmlFor='workspace'
  const select=add(choice,'select')
  select.id='workspace'
  const items=[{id:'example',label:'새 예제로 연습'},...w.items]
  if(w.id==='import')items.push({id:'import',label:w.title})
  for(const x of items){
   const opt=add(select,'option',x.label);opt.value=x.id;opt.selected=x.id===w.id
  }
  select.onchange=()=>send('select',select.value)
  add(choice,'p',w.id==='example'?'제목 두 곳이 바뀐 예제를 만듭니다. 원본은 사용하지 않아요.':w.id==='import'?'시작할 때 선택한 폴더를 새 사본으로 가져옵니다.':'기존 사본과 기기 등록을 이어서 사용합니다.')
  button(choice,'내 폴더에서 사본 만들기','minor',()=>confirmPick())
 }else{
  add(choice,'h3','현재 작업')
  add(choice,'b',w.title)
  add(choice,'p',s.mode?'승인한 내용은 이 PC의 사본에만 저장됩니다.':'작업을 시작할 때만 사본을 준비합니다.')
 }
}
function mobileHelp(){
 const box=add(panel,'details','','phoneHelp')
 add(box,'summary','휴대폰에도 Tailscale이 필요한가요?')
 add(box,'p','네. 아래 설치용 QR을 휴대폰으로 읽고 Tailscale을 설치한 다음, 이 PC와 같은 계정으로 로그인하세요.')
 const img=add(box,'img')
 img.src='/mobile-setup.png';img.alt='Tailscale 공식 다운로드 QR'
 link(box,links.mobile,'tailscale.com/download ↗')
}
function confirmPick(){
 el('confirmTitle').textContent='작은 폴더를 선택하세요'
 el('confirmText').textContent='개인정보와 인증 파일을 뺀 문서·코드·그림 폴더를 선택하세요. 원본을 보존하고 이 PC에 작업 사본을 만듭니다. 최대 128개, 합계 24 MB입니다.'
 el('accept').textContent='폴더 선택'
 el('accept').className='primary'
 el('accept').onclick=()=>{el('confirm').close();send('choose')}
 el('confirm').showModal()
}
el('confirm').onclose=()=>{el('accept').className='danger'}
const localButton=()=>action('이 PC에서만 먼저 써보기','pc')
function installed(s){
 const windows=s.os==='Windows'
 const fallback=()=>link(panel,windows?links.windows:links.mac,'공식 다운로드 열기 ↗','minor')
 if(s.net==='checking'){
  describe('기기 상태를 확인하고 있어요','PC에 설치된 Tailscale과 로그인 상태를 확인합니다.')
  localButton()
 }else if(s.net==='ready'){
  describe('휴대폰에서 승인해 보세요','이 PC와 같은 계정으로 휴대폰의 Tailscale을 켜세요. 연결을 시작하면 이 PC에 QR 코드와 일회용 번호가 표시됩니다.')
  callout('처음 HTTPS 인증서를 발급하면 PC 이름과 네트워크 도메인이 공개 기록에 남습니다. 민감한 이름은 연결 전에 바꾸세요.')
  action('휴대폰·태블릿 연결하기','phone','primary')
  localButton()
 }else if(s.net==='missing'){
  describe('Tailscale을 설치해 주세요','Tailscale은 본인 기기끼리 연결하는 앱입니다. 공식 설치 파일을 받아 서명을 확인한 뒤 설치 창을 열어 드립니다.')
  callout(windows?'Windows에서 설치를 허용하고 본인 계정으로 로그인하세요.':'설치 화면에서 본인이 확인한 뒤 Tailscale의 네트워크 확장과 VPN 구성을 허용하세요.')
  if(['signature','checksum','download','installation'].includes(s.error))fallback()
  action('Tailscale 설치하기','install','primary')
  localButton()
  action('이미 설치했다면 다시 확인','recheck','plain')
 }else if(s.net==='busy'){
  describe('먼저 열어 둔 연결이 있어요','이미 사용하는 포트는 변경하지 않았습니다. 다른 Tkue가 실행 중인지 확인하세요.')
  action('상태 다시 확인','recheck','primary');localButton()
 }else{
  describe('Tailscale을 준비해 주세요',statuses[s.net]+'. 준비되면 이 PC의 연결 화면으로 이어집니다.')
  action(['offline','login','unavailable'].includes(s.net)?'Tailscale 열고 연결하기':'준비 단계 보기','phone','primary')
  localButton()
 }
}
function waiting(s){
 const windows=s.os==='Windows'
 if(s.net==='missing'){
  describe('설치 창에서 진행해 주세요','설치가 끝나면 Tailscale을 열고 로그인하세요. 이 화면이 자동으로 이어집니다.')
  steps(windows?['설치 창에서 설치를 선택하세요.','Windows의 확인 창에서 배포자가 Tailscale인지 확인하세요.']:['설치를 마친 뒤 Tailscale 앱을 여세요.','시스템 설정에서 네트워크 확장과 VPN 구성을 확인하세요.'])
  action('설치 창 다시 열기','install')
  link(actions,windows?links.windows:links.mac,'공식 다운로드 열기 ↗','minor')
 }else if(s.net==='https'){
  describe('HTTPS 사용을 확인해 주세요','Tailscale 관리 화면의 DNS에서 MagicDNS와 HTTPS Certificates를 켭니다. 이미 켜져 있다면 이 화면을 잠시 열어 두세요.')
  callout('인증서를 발급하면 PC 이름과 네트워크 도메인이 공개 인증서 기록에 남습니다. 민감한 이름은 먼저 바꾸세요.',true)
  link(actions,links.dns,'Tailscale DNS 설정 열기 ↗','primary button')
 }else if(s.net==='deviceApproval'){
  describe('기기 승인이 필요해요','이 네트워크의 관리자가 새 기기 연결을 허용해야 합니다. 승인되면 다음 단계로 이어집니다.')
  link(actions,links.devices,'내 기기 목록 열기 ↗','primary button')
 }else{
  describe(s.net==='identity'?'개인 계정을 확인하세요':s.net==='login'?'본인 계정으로 로그인하세요':'Tailscale 연결을 켜 주세요','Tailscale 앱에서 연결한 뒤 휴대폰에서도 같은 계정을 사용하세요. Tkue는 비밀번호를 받지 않습니다.')
  if(!windows)add(panel,'p','처음 설치했다면 Mac의 네트워크 확장과 VPN 구성 안내도 확인하세요.')
  action('Tailscale 앱 열기','openApp','primary')
 }
 const row=add(panel,'div','','status-line')
 add(row,'span','','dot');add(row,'span','자동 확인 중')
 action('연결 상태 다시 확인','resume')
 action('처음으로','back','plain')
}
function desktop(){
 const win=window.open('about:blank','_blank')
 if(win)win.opener=null
 send('desktop').then(r=>{
  if(!r?.url||!/^http:\/\/127\.0\.0\.1:\d+\/#desktop=[a-f0-9]{64}$/.test(r.url)){win?.close();return}
  if(win)win.location.replace(r.url)
  else location.assign(r.url)
 })
}
function instructions(s){
 if(s.example)steps(['README.md를 열고 첫 줄을 원하는 문구로 고쳐 보세요.','변경 비교를 누르고 첫 줄에만 체크한 뒤 승인하세요.','저장 후 ‘승인 전으로 되돌리기’로 복구할 수 있어요.'])
 else steps(['제안 폴더에서 파일을 고치거나 시작 창에서 C를 입력해 Codex를 여세요.','승인함에서 저장할 변경만 고릅니다.','저장 결과는 Approved 폴더에서 확인합니다.'])
}
function ready(s){
 const local=s.mode==='pc'
 if(local||s.seen){
  add(panel,'div','✓','round')
  const title=s.seen?(local?'이 PC의 승인함을 열었습니다':'휴대 기기에서 승인함을 열었습니다'):'승인함을 열 준비가 됐습니다'
  describe(title,s.example?'예제 두 곳 중 원하는 부분만 골라 저장해 보세요.':'이제 선택한 사본의 변경을 확인할 수 있습니다.')
  instructions(s)
  if(!local&&s.seen)callout('Android 앱에서 요청과 결과를 받으려면 ‘앱 알림 켜기’를 한 번 눌러 주세요.')
  if(local)button(actions,'이 PC에서 승인함 열기','primary',desktop)
  else action('다른 기기 연결하기','new','primary')
  const group=add(actions,'div','','twins')
  button(group,'제안 폴더 열기','',()=>send('reveal'));button(group,'저장 결과 보기','',()=>send('result'))
 }else if(s.registered){
  describe('기기를 등록했습니다','등록한 기기에서 Tkue 승인함을 열어 주세요. PC가 연결을 확인하면 완료 화면으로 바뀝니다.')
  action('다른 기기 연결하기','new')
 }else{
  describe('휴대폰에서 QR을 스캔하세요','이 PC와 같은 계정으로 Tailscale을 켠 뒤 기본 카메라로 스캔하세요. QR에는 PC 주소만 들어 있습니다.')
  const row=add(panel,'div','','pinbar')
  const img=add(row,'img','','qr');img.src=s.qr;img.alt='내 PC 연결 주소 QR'
  const right=add(row,'div')
  add(right,'small','일회용 연결 번호')
  if(s.digits){
   add(right,'span',s.digits.slice(0,4)+' '+s.digits.slice(4),'digits')
   add(right,'div').id='countdown'
   button(right,'새 번호 받기','minor',()=>send('new'))
  }else{
   add(right,'p','번호가 만료됐습니다.')
   button(right,'새 번호 받기','primary',()=>send('new'))
  }
  const how=add(panel,'details')
  add(how,'summary','Android 앱으로 연결하려면')
  add(how,'p','기본 카메라로 QR을 열고 ‘Tkue 앱으로 연결’을 누르세요. 앱에 주소가 채워지면 8자리 번호를 입력하세요. 공개판 0.9.4는 ‘앱용 PC 주소 복사’를 눌러 앱에 붙여넣으세요.')
  add(how,'div',s.address,'address')
  link(how,links.android,'공개 Android 앱 받기 ↗','minor')
  add(panel,'p','웹은 번호만 입력하면 됩니다. Android 공개판 0.9.4는 ‘앱용 PC 주소 복사’를 눌러 앱에 붙여넣으세요. 연결 번호는 본인만 사용하세요.')
  if(s.connections>=12)callout('등록 가능한 기기는 12대입니다. 사용하지 않는 기기의 연결을 해제하세요.',true)
 }
 action('다른 작업 선택','back','plain')
}
function render(s){
 state=s
 const compact=JSON.stringify({...s,lifetime:null,busy:null,progress:null})
 if(compact!==previous){
  previous=compact
  for(const n of [panel,actions,el('bottom')])n.replaceChildren()
  showError(s.error?errors[s.error]||'작업을 계속할 수 없습니다. 다시 확인해 주세요.':'')
  el('stop').hidden=false;el('stop').disabled=s.tool
  el('platform').textContent=s.os+'  /  내 PC 연결'
  const idx=s.stage==='ready'?(s.seen?2:1):s.stage==='starting'?1:0
  const titles={home:'내 PC에서 시작하기',waiting:'기기 연결 준비',downloading:'설치 파일 준비 중',starting:'연결을 확인하고 있어요',ready:s.seen?'연결 완료':s.mode==='pc'?'이 PC에서 사용하기':'내 기기 연결하기'}
  el('title').textContent=titles[s.stage]
  Array.from(el('steps').children).forEach((a,i)=>{a.className=i<idx?'done':'';if(i===idx)a.setAttribute('aria-current','step');else a.removeAttribute('aria-current')})
  sidebar(s)
  if(s.stage==='home'){installed(s);mobileHelp()}
  if(s.stage==='waiting'){waiting(s);mobileHelp()}
  if(s.stage==='downloading'){
   describe('Tailscale을 받고 있어요','공식 배포 파일의 크기와 확인값, 배포자 서명을 검사합니다. 설치 허용은 운영체제 화면에서 진행하세요.')
   const progress=add(panel,'progress');progress.id='progress';progress.max=100
   add(panel,'p').id='progressNote';action('취소','cancel')
  }
  if(s.stage==='starting'){
   describe('이 PC의 응답을 기다립니다','내 기기에서 사용할 HTTPS 주소를 확인한 뒤에만 연결 번호를 표시합니다.')
   if(s.admin)link(actions,s.admin,'Tailscale에서 연결 허용 확인 ↗','primary button')
   action('처음으로','back','plain')
  }
  if(s.stage==='ready')ready(s)
  const more=add(el('bottom'),'details')
  add(more,'summary',s.stage==='ready'?'연결 관리와 도움말':'처음 사용하시나요?')
  add(more,'p','PC와 휴대 기기에 같은 Tailscale 계정을 사용하세요. PC의 주소와 연결 번호는 본인만 사용하세요. 연결한 기기에서 해당 사본의 변경 내용 전체를 보고 승인하거나 복구할 수 있습니다.')
  link(more,links.mobile,'휴대 기기에 Tailscale 설치 ↗')
  if(s.stage==='ready'){
   add(more,'p','등록한 기기 '+s.connections+'대 · 작업을 바꾸면 해당 사본에 등록된 연결만 사용할 수 있습니다.')
   button(more,'이 사본의 기기 등록 모두 해제','minor',()=>confirmAction('등록된 기기를 해제할까요?','이 사본의 기기만 연결이 끊어집니다. 다시 연결할 때는 새 번호가 필요합니다.','등록 해제','revoke'))
  }
 }
 if(el('countdown'))el('countdown').textContent=Math.floor(s.lifetime/60)+'분 '+String(s.lifetime%60).padStart(2,'0')+'초 남음'
 if(el('progress')){
  el('progress').value=s.progress
  el('progressNote').textContent=s.progress===100?'서명 확인과 설치 창 준비 중':s.progress+'%'
 }
}
function finish(ended=false){
 done=true
 el('stop').hidden=el('steps').hidden=el('summary').hidden=el('keep').hidden=true
 el('title').textContent=ended?'연결을 종료했습니다':'PC 시작 창을 확인하세요'
 panel.replaceChildren();actions.replaceChildren();el('bottom').replaceChildren()
 describe(ended?'다음에 이어서 사용하세요':'연결 화면을 다시 여세요',ended?'작업 사본과 백업은 PC에 남아 있습니다. 다시 시작할 때 목록에서 해당 사본을 고르세요.':'시작 창에서 B를 누르거나 시작 파일을 다시 실행하세요.')
 showError('');state=null;previous='';key=''
 try{sessionStorage.removeItem('tkue.guide')}catch{}
}
async function send(op,id){
 if(done)return
 if(pending&&op!=='view'&&op!=='cancel')return
 if(op!=='view')pending=op
 const serial=++round
 try{
  const response=await fetch('/command',{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
   headers:{'Content-Type':'application/json','X-Tkue-Setup':key},body:JSON.stringify({op,id}),signal:AbortSignal.timeout(op==='view'?7000:220000)})
  if(response.status===409){if(op!=='view')showError('확인 중입니다. 잠시 후 다시 눌러 주세요.');return}
  if(!response.ok)throw Error('unavailable')
  const data=await response.json()
  failures=0
  if(data.stopped){finish(true);return}
  if(serial>accepted&&!done){accepted=serial;render(data)}
  return data
 }catch{
  if(++failures>=3)finish()
 }finally{if(op!=='view'&&pending===op)pending=''}
}
if(!key)finish()
else{
 void send('view')
 setInterval(()=>{if(!done)void send('view')},1000)
}
