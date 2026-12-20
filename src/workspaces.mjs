import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {homedir} from 'node:os'
import {Review,setup} from './review.mjs'
import {directory,nonce} from './workspace.mjs'
import {lockWorkspace} from './launch.mjs'
import {check} from './protect.mjs'

const demo=fileURLToPath(new URL('../demo/',import.meta.url))
const match=/^(demo|copy)-(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)-([a-f0-9]{8})$/
const contains=(root,x)=>{
 const r=path.relative(root,x)
 return !r||(!path.isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+path.sep))
}
export class Workspaces {
 constructor(home=homedir()){
  this.home=directory(home)
  this.base=path.join(this.home,'TkueCopies')
  this.choice='example'
  this.refresh()
 }
 refresh(){
  const list=[]
  if(fs.existsSync(this.base)){
   directory(this.base)
   for(const e of fs.readdirSync(this.base,{withFileTypes:true})){
    const m=match.exec(e.name)
    if(!e.isDirectory()||!m)continue
    const [name,type,y,mo,d,h,mi,tag]=m
    const time=new Date(Date.UTC(Number(y),Number(mo)-1,Number(d),Number(h),Number(mi)))
    const when=time.toLocaleString('ko-KR',{dateStyle:'short',timeStyle:'short'})
    list.push({id:name,label:(type==='demo'?'예제':'내 사본')+' · '+when+' · '+tag.slice(-4),time:time.getTime()})
   }
  }
  this.list=list.sort((a,b)=>b.time-a.time).map(({id,label})=>({id,label}))
 }
 select(id){
  check(id==='example'||this.list.some(k=>k.id===id),'selection')
  this.choice=id
  this.source=null
 }
 importFolder(name){
  const dir=directory(name)
  check(dir!==path.parse(dir).root&&dir!==this.home&&!contains(dir,this.base)&&!contains(this.base,dir),'scope')
  this.source=dir
  this.choice='import'
 }
 options(){
  return {id:this.choice,title:this.choice==='import'?path.basename(this.source):this.choice==='example'?'새 예제로 연습':this.list.find(t=>t.id===this.choice)?.label,items:this.list}
 }
 start(){
  if(!fs.existsSync(this.base))fs.mkdirSync(this.base,{mode:0o700})
  directory(this.base)
  const fresh=this.choice==='example'||this.choice==='import',example=this.choice==='example'
  if(fresh){
   const src=example?demo:this.source
   if(!example)this.importFolder(src)
   const stamp=new Date().toISOString().replace(/\D/g,'').slice(0,12)
   const id=(example?'demo':'copy')+'-'+stamp+'-'+nonce(4)
   const root=setup(src,path.join(this.base,id))
   this.refresh()
   this.select(id)
   if(example){
    const f=path.join(root,'Proposals','README.md')
    const from=fs.readFileSync(path.join(demo,'README.md'),'utf8')
    const after=from.replace('오늘의 작업','내일의 작업').replace('## 마무리','## 정리 순서')
    const st=fs.lstatSync(f)
    check(st.isFile()&&st.nlink===1&&fs.readFileSync(f,'utf8')===from,'drift')
    fs.writeFileSync(f,after)
   }
  }
  check(match.test(this.choice)&&this.list.some(t=>t.id===this.choice),'selection')
  const root=directory(path.join(this.base,this.choice))
  check(path.dirname(root)===directory(this.base),'scope')
  const unlock=lockWorkspace(root)
  try{return {root,unlock,gate:new Review(root),example:this.choice.startsWith('demo-')}}
  catch(e){unlock();throw e}
 }
}
