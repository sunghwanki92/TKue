'use strict'
const el=id=>document.getElementById(id)
function make(tag,text='',css=''){
 const n=document.createElement(tag)
 n.textContent=text
 n.className=css
 return n
}
function action(label,onclick,css=''){
 const b=make('button',label,css)
 b.type='button'
 b.onclick=onclick
 return b
}
let undoId='',paired=false,busy=false,reading=false,task=null,stamp='',editing=null,review=null,draft={},seq=0,alertState=null
let target=/^#[a-f0-9]{32}$/.test(location.hash)?location.hash.slice(1):''
const localPass=location.hostname==='127.0.0.1'&&location.protocol==='http:'?/^#desktop=([a-f0-9]{64})$/.exec(location.hash)?.[1]:null
if(location.hash.startsWith('#desktop='))history.replaceState(null,'','/')
el('androidLink').hidden=!(location.protocol==='https:'&&/^[a-z0-9-]+\.[a-z0-9-]+\.ts\.net:8479$/.test(location.host)&&/Android/i.test(navigator.userAgent))
if(!el('androidLink').hidden){
 const destination=el('openTkue')
 const fallback=encodeURIComponent(location.origin+'/#paste')
 destination.href='intent://connect/'+location.host+'#Intent;scheme=tkue-pair;package=com.tomkinice.tkue;S.browser_fallback_url='+fallback+';end'
 const update=()=>{destination.hidden=location.hash==='#paste'}
 update()
 window.addEventListener('hashchange',update)
}
el('copyHost').onclick=async()=>{
 try{
  await navigator.clipboard.writeText(location.origin)
  el('copyNote').textContent='복사했습니다. Tkue 앱에서 PC 주소를 붙여넣고 PC 화면의 연결 번호를 입력하세요.'
 }catch{
  const field=el('copyValue')
  field.hidden=false;field.value=location.origin;field.select()
  el('copyNote').textContent='주소를 길게 눌러 복사한 뒤 Tkue 앱에 붙여넣으세요.'
 }
}
const note=s=>{el('status').textContent=s}
const info=s=>{el('problem').textContent=s}
const touchApple=/iPhone|iPad|iPod/.test(navigator.userAgent)||(/Mac/.test(navigator.platform)&&navigator.maxTouchPoints>1)
const standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone
el('apple').hidden=!(touchApple&&!standalone)
const timeoutMessage='PC 응답이 없습니다. PC 시작 창과 기기 연결을 확인하세요. 다시 연결되면 실제 저장 상태를 확인합니다.'
async function request(path,data={}){
 const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),15000)
 try{
  const response=await fetch('/tkue/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Tkue':'web'},body:JSON.stringify(data),signal:ac.signal,redirect:'error',cache:'no-store'})
  const body=await response.json()
  if(response.status===403){
   if(path!=='pair')disconnect()
   throw Error('PC 연결 화면에서 새 번호를 받아 주세요.')
  }
  if(!response.ok)throw Error(body.message||'PC에서 이 변경을 보류했습니다.')
  return body
 }catch(e){
  throw e instanceof TypeError||e.name==='AbortError'?Error(timeoutMessage):e
 }finally{clearTimeout(timer)}
}
function disconnect(){
 paired=false;stamp='';task=null;review=null;draft={};editing=null;seq++
 readDraft()
 el('ticket').replaceChildren()
 el('home').hidden=el('controls').hidden=true
 for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close()
 el('connect').hidden=false
 el('text').value=''
 el('ranges').replaceChildren()
 el('digits').value=''
}
const storageKey=()=>task?'tkue-'+task.rev:''
function remember(){
 try{if(task?.status==='pending')localStorage.setItem(storageKey(),JSON.stringify({expires:Date.now()+86400000,value:draft}))}catch{
  note('기기에 임시 저장할 수 없습니다. 창을 닫지 마세요.')
 }
}
function readDraft(){
 try{
  for(const key of Object.keys(localStorage))
   if(key.startsWith('tkue-')&&(task?.status!=='pending'||key!==storageKey()))localStorage.removeItem(key)
  if(!task)return {}
  const saved=JSON.parse(localStorage.getItem(storageKey())||'{}')
  if(saved.expires>Date.now())return saved.value||{}
  localStorage.removeItem(storageKey())
  return {}
 }catch{return {}}
}
function currentChoice(){
 const edits={},selected=[]
 for(const part of task.parts){
  const input=draft[part.key]?.edit
  if(input){selected.push(part.key);edits[part.key]=input}
 }
 return {rev:task.rev,edits,selected}
}
function draw(fault=''){
 const out=el('ticket')
 out.replaceChildren()
 const top=make('div','','surface')
 out.append(top)
 const intro=(title,desc)=>top.append(make('h2',title),make('p',desc))
 if(fault)return intro('저장을 막았습니다',fault)
 if(!task)return intro('새 요청을 기다리고 있어요','PC의 Proposals 폴더에서 문서나 코드를 수정하면 여기에 표시됩니다. 원본 프로젝트에는 쓰지 않습니다.')
 if(task.status==='saved'){
  const restored=task.undo?.status==='restored'
  intro(restored?'승인 전으로 되돌렸습니다':'선택한 변경을 저장했습니다',restored?'두 사본을 승인 직전의 내용과 대조했습니다.':'Approved와 Proposals의 파일을 대조했습니다. 선택하지 않은 제안은 사본에서 제외됐습니다.')
  for(const p of task.parts){
   const picked=task.choice.edits[p.key]?.picked
   if(picked)top.append(make('p',p.file+' · '+picked.length+'곳 '+(restored?'복구':'저장')))
  }
  if(task.canUndo)top.append(action('승인 전으로 되돌리기',()=>{undoId=task.id;el('undo').showModal()}))
  return
 }
 const choice=currentChoice(),count=choice.selected.length
 const incomplete=task.parts.some(p=>draft[p.key]?.scratch!==undefined)
 const metrics=make('div','','metrics')
 metrics.append(make('span','검토 대기'),make('span','파일 '+task.parts.length+'개'))
 top.append(metrics)
 intro('저장할 줄을 골라 주세요','파일을 열어 직접 고칠 수 있습니다. PC에서 작업이 끝난 뒤 고른 줄만 두 사본에 저장하세요.')
 for(const p of task.parts){
  const d=draft[p.key],edit=d?.edit
  const row=make('section','','row file'+(edit?' selected':''))
  const file=make('div')
  file.append(make('h3',p.file),make('p',d?.scratch!==undefined?'수정 중 · 비교 필요':edit?edit.picked.length+'곳 선택'+(edit.text!==p.to?' · 직접 수정':''):p.name+' · 변경 '+p.ranges+'곳'))
  row.append(file,action(d?.scratch!==undefined?'이어서 수정':edit?'다시 열기':'열기',()=>openEdit(p)))
  out.append(row)
 }
 const card=make('section','','summary')
 out.append(card)
 card.append(make('h3',count?'저장할 파일 '+count+'개':'아직 선택한 부분이 없습니다'))
 if(incomplete){card.append(make('p','수정 중인 파일에서 변경 비교를 마치거나, 제안으로 복원하세요.'));return}
 if(!count)return
 if(!review){
  const ask=action('저장할 내용 확인',async()=>{
   ask.disabled=true
   const id=task.id,revision=seq
   try{
    const result=await request('preview',{id,choice})
    if(revision!==seq||task?.id!==id)return
    review={id,choice,...result}
    note('');draw()
    document.querySelector('.summary')?.scrollIntoView({block:'start'})
   }catch(e){note(e.message);ask.disabled=false;el('status').scrollIntoView({block:'center'})}
  },'primary')
  card.append(ask)
  return
 }
 for(const p of review.changes){
  card.append(make('strong',p.file+' · '+p.selected+'곳 반영 후','result'),make('pre',p.result))
 }
 card.append(make('p','원본은 그대로 둡니다. 선택하지 않은 제안은 두 사본에서 제외되며, 직전 파일은 PC 백업에 남습니다.'))
 const send=action('선택한 '+review.changes.reduce((a,c)=>a+c.selected,0)+'곳 승인',()=>{
  if(busy||!review||review.id!==task?.id)return
  send.disabled=true
  const {id,choice,seal}=review
  void decide('api',{id,choice,seal})
 },'primary')
 card.append(send)
}
async function decide(path,payload){
 if(busy)return
 busy=true;review=null
 note('PC에서 저장 상태와 파일을 대조하고 있습니다.')
 let message=''
 try{await request(path,payload)}catch(e){message=e.message}
 finally{
  busy=false;stamp=''
  await refresh(true)
  if(message)note(message)
 }
}

function openEdit(part){
 if(busy||editing)return
 review=null;seq++
 editing=part
 info('')
 const d=draft[part.key]
 el('edit-title').textContent=part.file
 el('text').value=d?.scratch??d?.edit?.text??part.to
 el('ranges').replaceChildren()
 el('bottom').hidden=true
 el('compare').disabled=false
 el('edit').showModal()
 el('edit').scrollTop=0
}
el('edit').onclose=()=>{
 editing=null;seq++;review=null
 el('text').value=''
 el('ranges').replaceChildren()
 if(task)draw()
}
el('cancel').onclick=()=>el('edit').close()
function textValue(){
 const text=el('text').value
 return editing.from.includes('\r\n')?text.replace(/\r?\n/g,'\r\n'):text
}
el('text').oninput=()=>{
 if(!editing)return
 const d=draft[editing.key]??={}
 d.scratch=textValue()
 el('ranges').replaceChildren()
 el('bottom').hidden=true
 el('compare').disabled=false
 info('')
 seq++;remember()
}
el('reset').onclick=()=>{
 if(!editing)return
 delete draft[editing.key];remember()
 el('text').value=editing.to
 el('bottom').hidden=true
 el('ranges').replaceChildren()
 info('제안으로 돌아갔습니다. 이 파일의 선택을 지웠습니다.')
 el('compare').disabled=false
 seq++
}
el('compare').onclick=async()=>{
 if(!editing)return
 const {key}=editing,text=textValue(),{id,rev}=task
 const n=++seq
 const container=el('ranges')
 container.replaceChildren()
 el('bottom').hidden=true
 el('compare').disabled=true
 try{
  const {ranges}=await request('native',{action:'diff',id,rev,key,text})
  if(n!==seq||!editing)return
  if(!ranges.length)return info('기존과 같습니다. 제안으로 복원하거나 내용을 고쳐 주세요.')
  info('저장할 줄만 선택하세요. 선택을 전부 해제하면 이 파일을 제외합니다.')
  const prior=draft[key]?.edit
  const selected=()=>Array.from(container.querySelectorAll('input:checked'),c=>Number(c.value))
  const update=()=>{el('accept').textContent=selected().length?selected().length+'곳 선택에 반영':'이 파일 제외'}
  for(const [i,b]of ranges.entries()){
   const label=make('label','','choose'),box=make('input')
   box.type='checkbox';box.value=String(i)
   box.checked=prior?.text===text&&prior.picked.includes(i)
   box.onchange=update
   label.append(box,make('span',b.line+'행부터'))
   container.append(label,make('pre','이전   '+(b.from||'추가할 자리'),'old'),make('pre','변경   '+(b.to||'이 줄 삭제'),'new'))
  }
  update()
  el('bottom').hidden=false
  el('accept').onclick=()=>{
   if(n!==seq||task?.id!==id||textValue()!==text)return
   const picked=selected()
   if(picked.length)draft[key]={edit:{text,picked}}
   else delete draft[key]
   remember();el('edit').close()
  }
  el('problem').scrollIntoView({block:'start'})
 }catch(e){info(e.message)}
 finally{el('compare').disabled=false}
}
let retryNote=''
async function refresh(force=false){
 if(!paired||busy||reading||(!force&&(document.hidden||editing)))return
 reading=true
 try{
  const feed=await request('native',{action:'inbox',after:force?'':stamp})
  if(!paired)return
  el('machine').parentElement.classList.remove('off')
  el('machine').textContent=(feed.pc==='office'||task?.pc==='office'||(feed.same&&el('machine').dataset.pc==='office')?'Windows':'Mac')+' · 사본 연결됨'
  if(feed.same)return
  if(!force&&stamp===feed.version)return
  if(el('undo').open&&stamp!==feed.version)el('undo').close()
  if(editing&&stamp!==feed.version){
   el('edit').close()
   retryNote='PC 제안이 바뀌어 이전 선택은 전송하지 않았습니다.'
  }
  el('machine').dataset.pc=feed.pc
  seq++;stamp=feed.version;task=feed.tasks[0]||null;review=null
  draft=readDraft()
  if(target&&target!==task?.id){
   retryNote='이전 알림입니다. 아래에서 가장 최근 상태를 확인하세요.'
  }
  if(target)history.replaceState(null,'','/')
  target=''
  draw(feed.reason)
  note(retryNote)
  retryNote=''
 }catch(e){
  note(e.message)
  stamp='';seq++;review=null
  el('machine').parentElement.classList.add('off')
  el('machine').textContent='PC 연결 확인 중'
  if(paired){el('ticket').replaceChildren();task=null}
 }finally{reading=false}
}
const alertButton=el('alerts')
async function pushState(device){
 alertButton.hidden=true
 if(!device.canPush||!standalone||!touchApple||!('Notification'in window)||!('serviceWorker'in navigator))return
 try{
  await navigator.serviceWorker.register('/worker.js',{updateViaCache:'none'})
  const registration=await navigator.serviceWorker.ready
  const sub=await registration.pushManager.getSubscription()
  let active=false
  if(sub){
   const raw=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(sub.endpoint))
   active=Array.from(new Uint8Array(raw),c=>c.toString(16).padStart(2,'0')).join('')===device.endpoint
  }
  alertState={active,registration,sub}
  alertButton.textContent=active?'알림 켜짐':'알림 켜기'
  alertButton.hidden=false
 }catch{note('알림을 확인하지 못했습니다. 홈 화면 아이콘에서 다시 열어 주세요.')}
}
alertButton.onclick=async()=>{
 if(!alertState)return
 const {active,registration,sub}=alertState
 alertButton.disabled=true
 try{
  if(active){
   if(!confirm('이 기기의 알림을 끌까요?'))return
   await request('notify',{subscription:null})
   if(sub)await sub.unsubscribe()
  }else{
   if(await Notification.requestPermission()!=='granted')throw Error('기기 설정에서 이 앱의 알림을 허용하세요.')
   const {key}=await request('device')
   const current=sub||await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key})
   await request('notify',{subscription:current.toJSON()})
  }
  await pushState(await request('device'))
 }catch(e){note(e.message)}
 finally{alertButton.disabled=false}
}
async function start(){
 const device=await request('device')
 el('machine').dataset.pc=device.pc
 paired=true
 el('controls').hidden=el('home').hidden=false
 el('connect').hidden=true
 el('digits').value=''
 note('')
 await refresh(true)
 void pushState(device)
}
el('pair').onsubmit=async event=>{
 event.preventDefault()
 const button=event.currentTarget.querySelector('button')
 button.disabled=true
 try{
  const code=el('digits').value
  el('digits').value=''
  await request('pair',{code})
  await start()
 }catch(e){note(e.message)}
 finally{button.disabled=false}
}
el('more').onclick=()=>el('settings').showModal()
el('dismiss').onclick=()=>el('settings').close()
el('leave').onclick=async()=>{
 try{
  await request('leave')
  disconnect();readDraft();note('이 기기의 PC 연결을 끊었습니다.')
 }catch(e){note(e.message)}
 finally{el('settings').close()}
}
el('back').onclick=()=>el('undo').close()
el('restore').onclick=()=>{
 el('undo').close()
 if(task?.canUndo&&task.id===undoId)void decide('undo',{id:task.id})
}
el('sync').onclick=()=>void refresh(true)
navigator.serviceWorker?.addEventListener('message',event=>{
 if(/^[a-f0-9]{32}$/.test(event.data?.id)){target=event.data.id;void refresh(true)}
})
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh()})
setInterval(()=>void refresh(),3500)
async function launchReview(){
 if(localPass){
  try{await request('device')}catch{
   try{await request('pair',{desktop:localPass})}catch{
    disconnect()
    note('바로 열기 시간이 지났습니다. PC 연결 화면에서 승인함을 다시 열어 주세요.')
    return
   }
  }
 }
 await start()
}
launchReview().catch(e=>{if(el('connect').hidden){disconnect();note(e.message)}else note('')})
