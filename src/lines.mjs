// One policy for the tablet, broker and both workers. User text is never HTML.
export const MAX_FILE=65536
export const bytes=value=>new TextEncoder().encode(value).length
const reserved=/[\0-\x08\x0b-\x1f\x7f-\x9f\u061c\u200b\u200e\u200f\u2028-\u202e\u2066-\u2069\ufeff\ud800-\udfff]/u
const privateText=/-----BEGIN [^\r\n]*PRIVATE KEY-----|(?:\bsk-[\w-]{24,}|\bgh[pousr]_[a-zA-Z0-9]{32,})|(?:password|api_?key|access_?token)\s*[:=]\s*["'][^"'\n]{6,}/i
const requireFile=(ok,why='selection')=>{if(!ok)throw Error(why)}
export const wholeKinds=['whole-markdown','whole-javascript']
export function wholeText(s){
 // Text areas expose LF even when the file on the PC uses CRLF. Treat a
 // paired CRLF as one newline without admitting raw CR or other controls.
 requireFile(typeof s==='string'&&s.trim()&&!reserved.test(s.replace(/\r\n/g,'\n')),'text')
 requireFile(!(/\r\n/.test(s)&&/(^|[^\r])\n/.test(s)),'line-ending')
 requireFile(!privateText.test(s),'sensitive')
 requireFile(bytes(s)<=MAX_FILE,'size')
 return s
}
export const lineEnding=s=>s.includes('\r\n')?'\r\n':'\n'
export const withEnding=(base,text)=>text.replace(/\r?\n/g,lineEnding(base))
const splitRows=s=>s.match(/[^\n]*\n|[^\n]+$/g)||[]
export function fileChanges(before,after){
 requireFile(typeof before==='string'&&typeof after==='string','edit')
 requireFile(bytes(before)<=MAX_FILE&&bytes(after)<=MAX_FILE,'size')
 if(before===after)return []
 const a=splitRows(before),b=splitRows(after),blocks=[]
 let p=0,i=a.length,j=b.length
 while(p<i&&p<j&&a[p]===b[p])p++
 while(i>p&&j>p&&a[i-1]===b[j-1]){i--;j--}
 const m=i-p,n=j-p,cols=n+1
 // Limit worst-case time and memory. Keep the common prefix and suffix out
 // of the table so a short edit in a large document stays inexpensive.
 requireFile((m+1)*cols<=4000000,'too-many')
 const lcs=new Uint16Array((m+1)*cols)
 for(let x=m-1;x>=0;--x){
  const at=x*cols
  for(let y=n-1;y>=0;--y){
   const k=at+y
   lcs[k]=a[p+x]===b[p+y]?1+lcs[k+cols+1]:Math.max(lcs[k+cols],lcs[k+1])
  }
 }
 let x=0,y=0
 function emit(a0,a1,b0,b1){
  requireFile(blocks.length<128,'too-many')
  blocks.push({start:a0,end:a1,line:a0+1,next:b0+1,from:a.slice(a0,a1).join(''),to:b.slice(b0,b1).join('')})
 }
 while(x<m||y<n){
  if(x<m&&y<n&&a[p+x]===b[p+y]){x++;y++;continue}
  const u=x,w=y
  while(x<m||y<n){
   if(x<m&&y<n&&a[p+x]===b[p+y])break
   const k=x*cols+y
   if(x<m&&(y===n||lcs[k+cols]>=lcs[k+1]))x++
   else y++
  }
  // Adjacent one-for-one replacements remain separately selectable.
  if(x-u===y-w)for(let k=0;k<x-u;k++)emit(p+u+k,p+u+k+1,p+w+k,p+w+k+1)
  else emit(p+u,p+x,p+w,p+y)
 }
 return blocks
}
export function composeFile(before,edit){
 requireFile(!!edit&&Object.getPrototypeOf(edit)===Object.prototype&&Object.keys(edit).sort().join('|')==='picked|text','edit')
 const {text,picked}=edit
 requireFile(typeof text==='string'&&text===withEnding(before,text),'line-ending')
 requireFile(Array.isArray(picked)&&picked.length>0&&picked.length<=128)
 const rows=splitRows(before),blocks=fileChanges(before,text),pieces=[]
 let last=-1,pos=0
 for(const id of picked){
  requireFile(Number.isSafeInteger(id)&&id>last&&id<blocks.length)
  const b=blocks[id]
  pieces.push(rows.slice(pos,b.start).join(''),b.to)
  pos=b.end;last=id
 }
 pieces.push(rows.slice(pos).join(''))
 const result=pieces.join('')
 requireFile(bytes(result)<=MAX_FILE,'size')
 requireFile(result!==before,'edit')
 return result
}
