import fs from 'node:fs'
import { check, editable, clean, protect, checkImports } from './protect.mjs'
import { composeFile, fileChanges, withEnding } from './lines.mjs'
import { asText, directory, encode, fingerprint, hash, join, load, nonce, recover, saveNew, scan, syncDir, transact } from './workspace.mjs'
export { hash, setup } from './workspace.mjs'

export const reasons={
 dependency:'함께 바뀌어야 할 모듈 연결이 빠졌습니다. 관련된 내보내기와 가져오기를 함께 선택하세요.',
 scope:'파일 구성이나 지원 형식을 확인하세요. 파일을 추가하거나 삭제할 수 없습니다.',
 link:'첨부 파일이 바뀌었거나 연결된 파일을 발견했습니다.',
 sensitive:'인증 정보로 보이는 내용이 있어 전송을 멈췄습니다.',
 'missing-link':'사진이나 첨부 파일이 빠졌습니다. PC의 제안 폴더에서 참조를 복구하세요.',
 'large-removal':'기존 내용의 절반 이상이 사라질 수 있어 중단했습니다.',
 'external-review':'새 외부 주소가 있습니다. PC에서 검토하세요.',
 syntax:'JavaScript 또는 JSON 문법을 확인하세요.',
 text:'지원하는 UTF-8 형식과 입력 내용을 확인하세요.',
 'line-ending':'줄바꿈 형식이 섞였습니다.',
 'too-many':'수정 범위가 큽니다. 더 작은 변경으로 나눠 주세요.',
 size:'파일 크기 또는 변경 한도를 넘었습니다.',
 drift:'다른 수정이 감지됐습니다. PC 사본을 확인하세요.',
 stale:'이 요청은 바뀌었습니다. 다시 열어 주세요.',
 selection:'변경할 줄을 다시 선택하세요.',
 edit:'고친 내용과 선택한 줄을 확인하세요.',
 verify:'저장 대조를 완료하지 못했습니다. PC를 확인하세요.',
 recovery:'작업이 중단됐습니다. PC에서 백업과 사본을 확인하세요.',
 storage:'PC에서 파일을 확인할 수 없습니다.',
 denied:'PC에서 새 연결 번호를 받아 주세요.',
 offline:'PC 연결을 확인하고 다시 시도하세요.'
}
export const reasonOf=e=>Object.hasOwn(reasons,e?.message)?e.message:'storage'
function record(o){return !!o && typeof o==='object' && Object.getPrototypeOf(o)===Object.prototype}
const sig=obj=>hash(JSON.stringify(obj))
const backupFile=(root,id)=>{
 check(/^[a-f0-9]{32}$/.test(id),'stale')
 return join(directory(join(root,'Backups')),id+'.json')
}
const published=receipt=>receipt?receipt.task:null
const maxRecord=8*1024*1024
export class Review {
 constructor(root,{pc=process.platform==='win32'?'office':'mac',checkpoint}={}){
  this.root=directory(root)
  this.pin=join(this.root,'.review.json')
  this.pc=pc
  this.previews=new Map()
  this.checkpoint=checkpoint
  recover(this.root)
  this.read()
 }
 read(){
  const state=load(this.pin,maxRecord)
  check(state.format===1 && /^[a-f0-9]{32}$/.test(state.revision) && /^[a-f0-9]{64}$/.test(state.approved),'recovery')
  return state
 }
 snapshot(){
  check(!fs.existsSync(join(this.root,'.transaction.json')),'recovery')
  const state=this.read()
  const approved=scan(join(this.root,'Approved'))
  check(fingerprint(approved)===state.approved,'drift')
  const staged=scan(join(this.root,'Proposals'))
  check(approved.size===staged.size,'scope')
  const parts=[],names=new Set([...approved.keys()].map(f=>f.normalize('NFC')))
  let bytes=0
  for(const [file,before] of approved){
   const after=staged.get(file)
   check(after,'scope')
   if(before.equals(after))continue
   check(editable.test(file),'link')
   bytes+=before.length+after.length
   check(bytes<=384*1024 && parts.length<16,'size')
   const from=asText(before),to=asText(after)
   check(to===withEnding(from,to),'line-ending')
   protect(file.normalize('NFC'),from,to,names)
   const count=fileChanges(from,to).length
   check(count>0,'edit')
   const code=/\.(?:m?js|cjs|css|html?|json)$/i.test(file)
   parts.push({file,key:'f'+parts.length,whole:true,text:true,name:code?'코드':'문서',
    kind:code?'whole-javascript':'whole-markdown',from,to,ranges:count})
  }
  if(parts.length)checkImports(staged)
  const rev=sig([state.revision,fingerprint(staged)])
  const task=parts.length?{id:rev.slice(0,32),rev,pc:this.pc,status:'pending',canUndo:false,parts}:published(state.receipt)
  return {state,approved,staged,names,task}
 }
 inspect(){
  try{
   const {task}=this.snapshot()
   return {task,fault:''}
  } catch(e){return {task:null,fault:reasonOf(e)}}
 }
 diff({id,rev,key,text}){
  const {task}=this.snapshot()
  check(task?.status==='pending'&&task.id===id&&task.rev===rev,'stale')
  const p=task.parts.find(row=>row.key===key)
  check(p,'selection')
  clean(text)
  check(withEnding(p.from,text)===text,'line-ending')
  return {text,ranges:fileChanges(p.from,text)}
 }
 prepare({id,choice},snap=this.snapshot()){
  const {task,names,approved}=snap
  check(task?.status==='pending' && id===task.id && record(choice) && task.rev===choice.rev,'stale')
  const {selected,edits}=choice
  check(Object.keys(choice).sort().join(',')==='edits,rev,selected' && Array.isArray(selected) &&
   selected.length>0 && selected.length<=task.parts.length && record(edits),'selection')
  const picked=task.parts.filter(p=>selected.includes(p.key))
  check(sig(picked.map(p=>p.key))===sig(selected) && Object.keys(edits).length===picked.length,'selection')
  const final=new Map(approved)
  const changes=[]
  for(const p of picked){
   check(Object.hasOwn(edits,p.key)&&record(edits[p.key]),'selection')
   const edit=edits[p.key]
   clean(edit.text)
   const result=composeFile(p.from,edit)
   protect(p.file.normalize('NFC'),p.from,result,names)
   final.set(p.file,encode(result))
   changes.push({key:p.key,file:p.file,selected:edit.picked.length,result})
  }
  checkImports(final)
  return {final,changes}
 }
 preview(actor,msg){
  check(typeof actor==='string'&&actor.length>0,'denied')
  const {final,changes}=this.prepare(msg)
  const previous=this.previews.get(actor)
  const signature=sig([msg.id,msg.choice,fingerprint(final)])
  const seal=previous?.sig===signature&&previous.expires>Date.now()?previous.seal:nonce(32)
  this.previews.set(actor,{seal,sig:signature,expires:Date.now()+5*60*1000})
  return {ok:true,checkedPC:this.pc,seal,changes}
 }
 approve(actor,{id,choice,seal}){
  const snap=this.snapshot()
  const {task,state,approved,staged}=snap
  const replay=sig([actor,id,choice,seal])
  if(state.receipt?.replay===replay && state.receipt.task.canUndo)return {ok:true,duplicate:true}
  const {final}=this.prepare({id,choice},snap)
  const proof=this.previews.get(actor)
  check(proof && proof.seal===seal && proof.expires>Date.now() &&
   proof.sig===sig([id,choice,fingerprint(final)]),'stale')
  const backup={id,before:state.approved,
   files:task.parts.map(p=>[p.file,p.from,p.to])}
  const file=backupFile(this.root,id)
  if(fs.existsSync(file))check(sig(load(file,maxRecord))===sig(backup),'drift')
  else {saveNew(file,JSON.stringify(backup));syncDir(join(this.root,'Backups'))}
  check(sig(load(file,maxRecord))===sig(backup),'verify')
  const saved={...task,checked:true,status:'saved',canUndo:true,choice,at:Date.now()}
  const next={format:1,revision:nonce(),approved:fingerprint(final),receipt:{replay,backup:sig(backup),task:saved}}
  transact(this.root,state,next,approved,staged,final,this.checkpoint)
  this.previews.clear()
  return {ok:true,checked:true}
 }
 undo(actor,{id}){
  check(typeof actor==='string' && actor.length>0,'denied')
  const {state,approved,staged,task}=this.snapshot()
  check(task?.status==='saved' && task.id===id,'stale')
  if(task.undo?.status==='restored')return {ok:true,duplicate:true}
  check(task.canUndo,'stale')
  const backup=load(backupFile(this.root,id),maxRecord)
  check(backup.id===id && sig(backup)===state.receipt.backup,'verify')
  const final=new Map(approved)
  for(const [name,before] of backup.files){
   check(final.has(name)&&editable.test(name))
   final.set(name,encode(before))
  }
  check(fingerprint(final)===backup.before,'verify')
  const restored={...task,canUndo:false,undo:{status:'restored',at:Date.now()}}
  const next={format:1,revision:nonce(),approved:backup.before,receipt:{task:restored}}
  transact(this.root,state,next,approved,staged,final,this.checkpoint)
  this.previews.clear()
  return {ok:true,checked:true}
 }
}
