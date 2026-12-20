import path from 'node:path'
import {parse} from 'acorn'
import {parseFragment} from 'parse5'
import MarkdownIt from 'markdown-it'
import {wholeText,bytes} from './lines.mjs'

export function check(yes,code='scope') {if(!yes)throw Error(code)}
const md = new MarkdownIt({html:true,maxNesting:24})
const photo = /\.(?:png|jpg|jpeg|gif|webp|svg|avif|ico|bmp|tiff?|pdf|zip|xlsx?|docx?|pptx?|mp4|webm|mov|mp3|wav)(?:[?#]|$)/i
export const editable = /\.(?:md|markdown|txt|css|json|html?|m?js|cjs)$/i
export const attachment = /\.(?:png|jpg|jpeg|gif|webp|svg|avif|ico|bmp|tiff?|pdf|zip|xlsx?|docx?|pptx?|mp4|webm|mov|mp3|wav)$/i
export function clean(s) {
 wholeText(s)
 check(!/["'](?:password|passwd|secret|api[_-]?key|private[_-]?key|access[_-]?token|client[_-]?secret|auth[_-]?token|refresh[_-]?token|authorization|id_token)["']\s*:\s*["'][^"'\s]/i.test(s),'sensitive')
 check(!/(?:^|\n)\s*(?:export\s+)?(?:[a-z0-9_.-]*[_-])?(?:password|passwd|secret|api[_-]?key|private[_-]?key|access[_-]?token|client[_-]?secret|auth[_-]?token)\s*[:=]\s*\S+/i.test(s),'sensitive')
 check(!/(?:\bAKIA[A-Z0-9]{16}|\bgithub_pat_\w{22,}|https?:\/\/[^\s/:]+:[^\s/]+@|\bBearer\s+[A-Za-z0-9_.~-]{16,})/i.test(s),'sensitive')
 return s
}
function javascript(s,ext){
 const settings={ecmaVersion:'latest',allowHashBang:true,sourceType:ext==='.cjs'?'script':'module'}
 try{return parse(s,settings)}catch{throw Error('syntax')}
}
function references(file,s) {
 const ext=path.posix.extname(file).toLowerCase(), links=[], raw=s
 function add(href,role='file') {
  if(typeof href!=='string')return
  const url=href.trim()
  if(!url||url.startsWith('#'))return
  if(/^(?:[a-z][-a-z0-9+.]*:|\/\/)/i.test(url)){
   links.push({target:url,role,external:true});return
  }
  let plain
  try{plain=decodeURIComponent(url.split(/[?#]/)[0]).normalize('NFC')}catch{throw Error('broken-link')}
  if(!plain)return
  const key=path.posix.normalize(plain.startsWith('/')?plain.slice(1):path.posix.join(path.posix.dirname(file),plain))
  links.push({target:key,role,external:false})
 }
 const style=text=>{
  const css=text.replace(/\/\*[\s\S]*?\*\//g,'')
  for(const m of css.matchAll(/\burl\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]+))\s*\)/gi))add(m[1]??m[2]??m[3])
  for(const m of css.matchAll(/@import\s+["']([^"']+)["']/gi))add(m[1])
 }
 if(/^\.(md|markdown)$/.test(ext))s=md.render(s)
 if(/^\.(html?|md|markdown)$/.test(ext)){
  const stack=[parseFragment(s)]
  while(stack.length){
   const node=stack.pop()
   if(!node||node.nodeName==='#comment')continue
   if(node.childNodes)stack.push(...node.childNodes)
   if(node.tagName==='style')style(node.childNodes.map(x=>x.value||'').join(''))
   for(const attr of node.attrs||[]){
    const k=attr.name,v=attr.value
    if(k==='style')style(v)
    else if(['src','poster','background'].includes(k)||(k==='data'&&node.tagName==='object')||
     (k==='href'&&(node.tagName!=='a'||photo.test(v)||node.attrs.some(y=>y.name==='download'))))add(v,node.tagName==='img'?'image':node.tagName==='a'?'download':k)
    else if(k==='srcset')for(const entry of v.split(','))add(entry.trim().split(/\s+/)[0],'source-set')
   }
  }
 } else if(ext==='.css')style(s)
 else if(['.mjs','.cjs','.js'].includes(ext)){
  const tree=javascript(raw,ext)
  const pending=[tree]
  while(pending.length){
   const val=pending.pop()
   if(!val||typeof val!=='object')continue
   if(val.type==='Literal'&&typeof val.value==='string'&&photo.test(val.value))add(val.value)
   if(val.source?.value&&/^(?:\.{1,2}\/|\/)/.test(val.source.value)&&!photo.test(val.source.value))add(val.source.value)
   for(const child of Object.values(val))if(child&&typeof child==='object')pending.push(child)
  }
 } else if(ext==='.json'){
  let obj
  try{obj=JSON.parse(s)}catch{throw Error('syntax')}
  const pending=[obj]
  while(pending.length){
   const v=pending.pop()
   if(v&&typeof v==='object')pending.push(...Object.values(v))
   if(typeof v==='string'&&photo.test(v))add(v)
  }
 } else {
  for(const m of s.matchAll(/[^\s"'()<>{}\[\]]+\.(?:png|jpe?g|gif|webp|pdf|zip|svg|xlsx?|docx?|pptx?)\b/gi))add(m[0])
 }
 return links
}
export function protect(file,before,after,files) {
 clean(after)
 const old=references(file,before)
 const next=references(file,after)
 const count=new Map()
 const key=ref=>JSON.stringify([ref.role,ref.target])
 for(const ref of next){
  if(!ref.external)check(files.has(ref.target),'missing-link')
  count.set(key(ref),(count.get(key(ref))||0)+1)
 }
 for(const ref of old){
  check(count.get(key(ref))>0,'missing-link')
  count.set(key(ref),count.get(key(ref))-1)
 }
 for(const ref of next)if(ref.external)check(!count.get(key(ref)),'external-review')
 if(before.length>=48)check(bytes(after)*2>=bytes(before)&&
   (before.split('\n').length<12||after.split('\n').length*2>=before.split('\n').length),'large-removal')
 return true
}

// Only explicit ES module edges can be checked without running the proposal.
// Dynamic imports and re-export through "export *" are outside this guarantee.
export function checkImports(files){
 const modules=new Map(), links=[]
 const symbol=v=>v?.name??v?.value
 function binding(node,names){
  if(!node)return
  if(node.type==='Identifier')names.add(node.name)
  if(node.type==='RestElement')binding(node.argument,names)
  if(node.type==='AssignmentPattern')binding(node.left,names)
  for(const p of node.elements||[])binding(p,names)
  for(const p of node.properties||[])binding(p.value||p,names)
 }
 for(const [file,buf] of files){
  if(!/\.(mjs|js)$/i.test(file))continue
  const name=file.normalize('NFC')
  const program=javascript(buf.toString('utf8'),path.posix.extname(name))
  const declared=new Set()
  modules.set(name,declared)
  for(const n of program.body){
   if(n.type==='ExportDefaultDeclaration')declared.add('default')
   if(n.type==='ExportNamedDeclaration'){
    binding(n.declaration?.id,declared)
    for(const d of n.declaration?.declarations||[])binding(d.id,declared)
    for(const spec of n.specifiers)declared.add(symbol(spec.exported))
   }
   if(n.type==='ExportAllDeclaration'){
    if(n.exported)declared.add(symbol(n.exported))
    else declared.add('*')
   }
   const src=n.source?.value
   if(!src||!/^\.{1,2}\/|^\//.test(src))continue
   const mod=(src.startsWith('/')?src.slice(1):path.posix.join(path.posix.dirname(name),src)).split(/[?#]/)[0].normalize('NFC')
   if(!/\.(mjs|js)$/i.test(mod))continue
   for(const spec of n.specifiers||[]){
    if(spec.type==='ImportNamespaceSpecifier')continue
    const target=spec.type==='ImportDefaultSpecifier'?'default':symbol(spec.imported??spec.local)
    links.push([mod,target])
   }
  }
 }
 for(const [file,target]of links){
  const names=modules.get(file)
  check(names?.has(target)||(target!=='default'&&names?.has('*')),'dependency')
 }
}
