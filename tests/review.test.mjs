import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { setup, Review, hash } from '../src/review.mjs'
import { fileChanges } from '../src/lines.mjs'
import { protect } from '../src/protect.mjs'
const demo = fileURLToPath(new URL('../demo/', import.meta.url))
function fresh(t, prepare) {
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'tkue-review-'))
 t.after(()=>fs.rmSync(base,{force:true,recursive:true}))
 const source=path.join(base,'source'),work=path.join(base,'workspace')
 fs.cpSync(demo,source,{recursive:true})
 prepare?.(source)
 setup(source,work)
 const gate=new Review(work)
 const read=(lane,f='README.md')=>fs.readFileSync(path.join(work,lane,f),'utf8')
 const original=fs.readFileSync(path.join(source,'README.md'),'utf8')
 const put=(text,f='README.md',lane='Proposals')=>fs.writeFileSync(path.join(work,lane,f),text)
 return {source,work,gate,read,put,original}
}
function plan(gate,edit,picked=[0],file='README.md',actor='client1'){
 const task=gate.inspect().task
 const p=task.parts.find(p=>p.file===file)
 const choice={rev:task.rev,selected:[p.key],edits:{[p.key]:{text:edit??p.to,picked}}}
 const {seal}=gate.preview(actor,{id:task.id,choice})
 return {id:task.id,choice,seal}
}
test('two edits, keyboard correction, one approval, replay protection, restart and exact undo',t=>{
 const {gate,work,put,read,original,source}=fresh(t)
 assert.equal(gate.inspect().task,null)
 const proposal=original.replace('오늘의 작업','오전 확인').replace('## 마무리','## 정리')
 put(proposal)
 assert.equal(gate.inspect().task.parts[0].ranges,2)
 const msg=plan(gate,proposal.replace('오전 확인','오전 현장 확인'))
 assert.equal(read('Approved'),original)
 assert.throws(()=>gate.approve('other',msg))
 assert.throws(()=>gate.approve('client1',{...msg,seal:hash('stale')}))
 const changed=original.replace('오늘의 작업','오전 현장 확인')
 gate.approve('client1',msg)
 assert.equal(read('Approved'),changed)
 assert.equal(read('Proposals'),changed)
 assert.equal(fs.readFileSync(path.join(source,'README.md'),'utf8'),original)
 const reloaded=new Review(work)
 assert.equal(reloaded.inspect().task.canUndo,true)
 reloaded.approve('client1',msg)
 assert.equal(fs.readdirSync(path.join(work,'Backups')).length,1)
 reloaded.undo('client2',{id:msg.id})
 assert.equal(read('Approved'),original)
 assert.equal(read('Proposals'),original)
 assert.equal(new Review(work).inspect().task.undo.status,'restored')
 assert.throws(()=>reloaded.approve('client1',msg))
})
test('a one-range preview cannot authorize a second range or a different edit',t=>{
 const {gate,put,read,original}=fresh(t)
 const proposal=original.replace('오늘의 작업','첫 번째 제목').replace('## 마무리','## 두 번째 제목')
 put(proposal)
 const first=plan(gate,proposal,[0])
 const key=first.choice.selected[0]
 for(const edit of [{text:proposal,picked:[0,1]},{text:proposal,picked:[1]},
                    {text:proposal.replace('첫 번째 제목','다른 제목'),picked:[0]}]){
  const swapped=structuredClone(first)
  swapped.choice.edits[key]=edit
  assert.throws(()=>gate.approve('client1',swapped))
  assert.equal(read('Approved'),original)
  assert.equal(read('Proposals'),proposal)
 }
 gate.approve('client1',first)
 assert.equal(read('Approved'),original.replace('오늘의 작업','첫 번째 제목'))
})
test('any missing or substituted asset blocks the whole proposal before mobile delivery',t=>{
 const {gate,work,put,original}=fresh(t)
 put(original.replace('![예시 그림](badge.svg)',''))
 assert.equal(gate.inspect().fault,'missing-link')
 put(original.replace('오늘의 작업','새 문서'))
 put('broken','badge.svg')
 assert.ok(gate.inspect().fault)
 fs.unlinkSync(path.join(work,'Proposals','badge.svg'))
 assert.ok(gate.inspect().fault)
})
test('re-check the edited version and syntax after line selection',t=>{
 const {gate,put,original,read}=fresh(t)
 put(original.replace('오늘의 작업','오전 검토'))
 assert.throws(()=>plan(gate,original.replace('badge.svg','oops.jpg')),/missing-link/)
 const code=read('Approved','steps.mjs')
 put(code.replace('오늘의 작업','목록'),'steps.mjs')
 assert.throws(()=>plan(gate,code.replace('"오늘의 작업"','('),[0],'steps.mjs'),/syntax/)
 assert.equal(read('Approved'),original)
})
test('a PC change after preview, after approval or in Approved is preserved',t=>{
 const {gate,put,read,original}=fresh(t)
 put(original.replace('오늘의 작업','A'))
 const old=plan(gate)
 put(original.replace('오늘의 작업','B'))
 assert.throws(()=>gate.approve('client1',old))
 const next=plan(gate)
 gate.approve('client1',next)
 put(original.replace('오늘의 작업','C'))
 assert.throws(()=>gate.undo('client1',{id:next.id}))
 assert.equal(read('Proposals'),original.replace('오늘의 작업','C'))
 put(original+'\n직접 수정\n','README.md','Approved')
 assert.ok(gate.inspect().fault)
 assert.equal(read('Approved'),original+'\n직접 수정\n')
})
test('no access to new, private, linked, or outsized files',t=>{
 const {work,source,gate,put}=fresh(t)
 put('no','notes.md')
 assert.ok(gate.inspect().fault)
 fs.unlinkSync(path.join(work,'Proposals','notes.md'))
 put('token=abc','.env')
 assert.ok(gate.inspect().fault)
 fs.unlinkSync(path.join(work,'Proposals','.env'))
 put('a'.repeat(65537))
 assert.equal(gate.inspect().fault,'size')
 const target=path.join(work,'Proposals','README.md')
 fs.unlinkSync(target);fs.linkSync(path.join(source,'README.md'),target)
 assert.ok(gate.inspect().fault)
})
test('Markdown and HTML assets checked as references, not substrings',()=>{
 for (const [name,src,after] of [
 ['a.md','![x](art.png)\n','<!-- ![x](art.png) -->\n'],
 ['a.md','[guide](guide.pdf)\n','guide.pdf\n'],
 ['a.html','<img src="art.png">','<!--<img src="art.png">-->'],
 ['a.html','<a href="guide.pdf">x</a>','<a>x</a>'],
 ['a.html','<picture><source srcset="art.png 1x, art2.jpg 2x"></picture>','<picture><source srcset="art.png 1x"></picture>'],
 ['a.css','p { background: url("art.png") }','p { /* background: url("art.png") */ }'],
 ['a.md','![x][art]\n\n[art]: art.png','![x][art]\n\n[art]: gone.png']]){
  const files=new Set([name,'art.png','art2.jpg','guide.pdf'])
  assert.throws(()=>protect(name,src,after,files),/missing-link/,name)
  assert.doesNotThrow(()=>protect(name,src,src+'\n',files))
 }
})
test('preserves CRLF and final newline even for non-ASCII text',t=>{
 const {read,put,gate,original}=fresh(t,p=>{
  const f=path.join(p,'README.md')
  fs.writeFileSync(f,fs.readFileSync(f,'utf8').replace(/\n/g,'\r\n'))
 })
 const edited=original.replace('오늘','내일')
 put(edited)
 gate.approve('client1',plan(gate))
 assert.equal(read('Approved'),edited)
 assert.equal(fileChanges(original,edited).length,1)
})
test('guard is fail-closed for pre-existing sensitive sources and nested work areas',t=>{
 assert.throws(()=>fresh(t,p=>fs.writeFileSync(path.join(p,'.env'),'private')))
 const {source}=fresh(t)
 assert.throws(()=>setup(source,path.join(source,'nested')))
 assert.equal(fs.existsSync(path.join(source,'nested')),false)
})
test('when multiple devices act only one preview owns the resulting save',t=>{
 const {gate,work,put,read,original}=fresh(t)
 put(original.replace('오늘의 작업','직접 선택'))
 const a=plan(gate),b=plan(gate,original.replace('오늘의 작업','다른 선택'),[0],'README.md','client2')
 gate.approve('client1',a)
 assert.throws(()=>gate.approve('client2',b))
 const file=path.join(work,'Backups',a.id+'.json')
 const bytes=fs.readFileSync(file)
 fs.writeFileSync(file,bytes.toString().replace('오늘의 작업','백업 변경'))
 assert.throws(()=>gate.undo('client1',a))
 assert.equal(read('Approved'),original.replace('오늘의 작업','직접 선택'))
 fs.writeFileSync(file,bytes)
 gate.undo('client1',a)
 assert.equal(read('Approved'),original)
 assert.equal(gate.undo('client1',a).duplicate,true)
})
test('injected failures at every file move and creation restore both lanes',t=>{
 for(const point of ['moved','written']){
  for(const failAt of [0,1,2]){
   const {work,put,read,original}=fresh(t)
   const doc=original.replace('오늘의 작업','수정 제안')
   const js=read('Approved','steps.mjs').replace('오늘의 작업','코드 수정')
   put(doc);put(js,'steps.mjs')
   const faulty=new Review(work,{checkpoint:(at,n)=>{if(at===point&&n===failAt)throw Error('simulated stop')}})
   const msg=plan(faulty,doc.replace('수정 제안','검토 후 수정'))
   assert.throws(()=>faulty.approve('client1',msg),/simulated stop/)
   assert.equal(read('Approved'),original)
   assert.equal(read('Proposals'),doc)
   assert.equal(read('Proposals','steps.mjs'),js)
   const reopened=new Review(work)
   assert.equal(reopened.inspect().task.parts.length,2)
   reopened.approve('client1',plan(reopened))
   assert.equal(read('Approved'),doc)
   assert.equal(read('Proposals','steps.mjs'),read('Approved','steps.mjs'))
  }
 }
})
test('selecting just one file in a coupled JavaScript rename is blocked',t=>{
 const {gate,put,read}=fresh(t,dir=>{
  fs.writeFileSync(path.join(dir,'main.mjs'),'import { heading } from "./steps.mjs"\nexport const label = heading\n')
 })
 const a=read('Approved','steps.mjs').replace('heading','title')
 const b=read('Approved','main.mjs').replaceAll('heading','title')
 put(a,'steps.mjs');put(b,'main.mjs')
 for(const file of ['main.mjs','steps.mjs'])assert.throws(()=>plan(gate,null,[0],file),/dependency/)
 const {id,rev,parts}=gate.inspect().task
 const edits=Object.fromEntries(parts.map(p=>[p.key,{text:p.to,picked:Array.from({length:p.ranges},(_,n)=>n)}]))
 const choice={rev,edits,selected:parts.map(p=>p.key)}
 const {seal}=gate.preview('a',{id,choice})
 gate.approve('a',{id,choice,seal})
 assert.equal(read('Approved','steps.mjs'),a)
 assert.equal(read('Approved','main.mjs'),b)
 gate.undo('a',{id})
 assert.match(read('Approved','steps.mjs'),/heading/)
})
test('removing an export or changing a required static import blocks delivery',t=>{
 const {gate,put,read}=fresh(t,dir=>{
  fs.writeFileSync(path.join(dir,'main.mjs'),'import { heading } from "./steps.mjs"\nconsole.log(heading)\n')
 })
 put(read('Approved','steps.mjs').replace('heading','newHeading'),'steps.mjs')
 assert.equal(gate.inspect().fault,'dependency')
})
test('quoted credential fields are rejected without returning their value',t=>{
 const {put,gate}=fresh(t,dir=>fs.writeFileSync(path.join(dir,'settings.json'),'{"label":"demo"}'))
 put(JSON.stringify({api_key:'example-only'}),'settings.json')
 const result=gate.inspect()
 assert.equal(result.fault,'sensitive')
 assert.equal(result.task,null)
})
test('overlapping requests for the same preview keep the same approval valid',t=>{
 const {put,gate,original}=fresh(t)
 put(original.replace('오늘의 작업','같은 선택'))
 const first=plan(gate),again=plan(gate)
 assert.ok(first.seal===again.seal)
 gate.approve('client1',first)
 assert.equal(gate.approve('client1',again).duplicate,true)
})
test('an image cannot be replaced with a plain download link to the same path',()=>{
 assert.throws(()=>protect('page.md','![picture](a.png)','[picture](a.png)',new Set(['a.png'])),/missing-link/)
})
