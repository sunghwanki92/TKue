import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {nonce} from './workspace.mjs'
import {check} from './protect.mjs'
const assets=new Map([
 ['/',['../setup/index.html','text/html; charset=utf-8']],
 ['/style.css',['../setup/style.css','text/css; charset=utf-8']],
 ['/guide.js',['../setup/guide.js','text/javascript; charset=utf-8']],
 ['/mobile-setup.png',['../setup/mobile-setup.png','image/png']],
 ['/icon.png',['../web/icon.png','image/png']]
].map(([url,[f,type]])=>[url,[readFileSync(new URL(f,import.meta.url)),type]]))
const policy={
 'cache-control':'no-store, max-age=0','x-content-type-options':'nosniff',
 'x-frame-options':'DENY','referrer-policy':'no-referrer','cross-origin-resource-policy':'same-origin',
 'cross-origin-opener-policy':'same-origin',
 'content-security-policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'",
 'permissions-policy':'camera=(),microphone=(),geolocation=(),usb=(),payment=()'
}
export async function setupServer(guide,{stop=()=>{}}={}){
 let host='',origin='',secret=nonce(32),alive=true
 const server=createServer({maxHeaderSize:12288,requestTimeout:10000,headersTimeout:8000},async(req,res)=>{
  const send=(status,data)=>{
   if(res.destroyed)return
   res.writeHead(status,{...policy,'content-type':'application/json; charset=utf-8'})
   res.end(JSON.stringify(data))
  }
  try{
   const h=req.headers
   check(alive&&req.socket.remoteAddress==='127.0.0.1'&&h.host===host,'denied')
   check(!Object.keys(h).some(k=>/^(forwarded|x-forwarded-|tailscale-)/.test(k)),'denied')
   if(req.method==='GET'){
    const asset=assets.get(req.url)
    if(!asset)return send(404,{})
    res.writeHead(200,{...policy,'content-type':asset[1]})
    return res.end(asset[0])
   }
   check(req.method==='POST'&&req.url==='/command'&&h.origin===origin&&h['content-type']==='application/json'&&h['x-tkue-setup']===secret,'denied')
   check(!h['sec-fetch-site']||h['sec-fetch-site']==='same-origin','denied')
   let size=0,buf=[]
   for await(const chunk of req){size+=chunk.length;check(size<=1024,'denied');buf.push(chunk)}
   const body=JSON.parse(Buffer.concat(buf).toString())
   check(alive&&body&&typeof body.op==='string'&&(!Object.hasOwn(body,'id')||typeof body.id==='string')&&Object.keys(body).every(k=>k==='op'||k==='id'),'denied')
   const {op,id}=body
   if(op==='stop'){
    check(id==='confirm'&&!guide.runningTool,'busy')
    alive=false
    send(200,{stopped:true})
    setTimeout(stop,180)
    return
   }
   if(op==='view')return send(200,guide.view())
   const reply=await guide.action(op,id)
   return send(200,{...guide.view(),...reply})
  }catch(e){
   if(e.message==='busy')return send(409,{busy:true})
   return send(403,{denied:true})
  }
 })
 server.maxConnections=24
 await new Promise((resolve,reject)=>{
  server.once('error',reject)
  server.listen(0,'127.0.0.1',()=>{host='127.0.0.1:'+server.address().port;origin='http://'+host;resolve()})
 })
 return {url:origin+'/#start='+secret,close:()=>new Promise(resolve=>{
  alive=false;secret=null
  server.close(resolve)
  server.closeAllConnections()
 })}
}
