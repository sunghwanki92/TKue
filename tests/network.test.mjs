import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {fileURLToPath} from 'node:url'
import http from 'node:http'
import {Review,setup} from '../src/review.mjs'
import {serve,allowPush} from '../src/server.mjs'

async function start(t){
 const parent=fs.mkdtempSync(path.join(os.tmpdir(),'tkue-net-'))
 const folder=setup(fileURLToPath(new URL('../demo/',import.meta.url)),path.join(parent,'work'))
 const srv=await serve(new Review(folder),{privateHost:'device.private.ts.net:8479',owner:'user@example.org',poll:100})
 const origin=srv.local
 t.after(async()=>{await srv.close();fs.rmSync(parent,{recursive:true,force:true})})
 async function post(route,data,more={}){
  return fetch(origin+'/tkue'+route,{method:'POST',body:JSON.stringify(data),headers:{origin,'content-type':'application/json','x-tkue':'web',...more}})
 }
 return {folder,srv,origin,post}
}
test('one-use web pairing, secure request origin and immediate revocation',async t=>{
 const {srv,post,origin}=await start(t)
 const code=srv.code()
 assert.match(code,/^\d{8}$/)
 assert.equal((await post('/native',{action:'inbox'})).status,403)
 assert.equal((await post('/pair',{code},{origin:'https://example.org'})).status,403)
 assert.equal((await post('/pair',{code},{'x-tkue':'fake'})).status,403)
 const r=await post('/pair',{code})
 assert.equal(r.status,200)
 assert.equal((await r.json()).token,undefined)
 const cookie=r.headers.get('set-cookie')
 assert.match(cookie,/HttpOnly/i);assert.match(cookie,/SameSite=Strict/i)
 assert.equal((await post('/pair',{code})).status,403)
 const auth={cookie:cookie.split(';')[0]}
 assert.equal((await post('/native',{action:'inbox'},auth)).status,200)
 assert.equal((await post('/native',{action:'inbox'},{...auth,origin:'null'})).status,403)
 assert.equal((await post('/native',{action:'inbox'},{...auth,'x-forwarded-for':'1.1.1.1'})).status,403)
 assert.equal((await fetch(origin+'/.devices.json')).status,404)
 srv.revoke()
 assert.equal((await post('/native',{action:'inbox'},auth)).status,403)
})
test('client identity, scope, account and forwarded host all have to match',async t=>{
 const {srv,origin}=await start(t)
 const code=srv.code()
 const base={host:'device.private.ts.net:8479','x-tkue':'android','tailscale-user-login':'user@example.org','content-type':'application/json'}
 function req(headers,route='/pair',val={code}){
  return new Promise((resolve,reject)=>{
   const r=http.request(origin+route,{method:'POST',headers},res=>{
    let body='';res.on('data',b=>body+=b);res.on('end',()=>resolve([res.statusCode,JSON.parse(body)]))
   })
   r.on('error',reject)
   r.end(JSON.stringify(val))
  })
 }
 for(const newHeaders of [{host:'outside.test'},{'tailscale-user-login':'unrelated'},{origin:'https://fake.test'}]){
  assert.equal((await req({...base,...newHeaders}))[0],403)
 }
 const [status,{token}]=await req(base)
 assert.equal(status,200);assert.match(token,/^[a-f0-9]{64}$/)
 const headers={...base,authorization:'Bearer '+token}
 assert.equal((await req(headers,'/native',{action:'inbox'}))[0],200)
 assert.equal((await req({...headers,host:new URL(origin).host},'/native',{action:'inbox'}))[0],403)
 assert.equal((await req(headers,'/native',{action:'wait'}))[1].active,true)
})
test('pair attempts are bounded, raw endpoints and arbitrary destinations are refused',async t=>{
 const {post,srv}=await start(t)
 const code=srv.code()
 for(let i=0;i<5;i++)assert.equal((await post('/pair',{code:'invalid'})).status,403)
 assert.equal((await post('/pair',{code})).status,403)
 const endpoint='https://web.push.apple.com/test'
 const keys={p256dh:'A'.repeat(87),auth:'B'.repeat(22)}
 for(const bad of ['http://127.0.0.1/',endpoint+'.t?redirect=xx',endpoint.replace('apple.com','apple.com.elsewhere.net'),endpoint.replace('https:','http:'),endpoint.replace('apple.com','apple.com:1234'),endpoint.replace('web.','evil@web.')]){
  assert.throws(()=>allowPush({endpoint:bad,keys}))
 }
 assert.doesNotThrow(()=>allowPush({endpoint,keys}))
})
test('client → preview → selected lines → checked receipt → restored. No filename in notices',async t=>{
 const {origin,srv,folder,post}=await start(t)
 const r=await post('/pair',{code:srv.code()})
 const auth={cookie:r.headers.get('set-cookie').split(';')[0]}
 const send=async(route,data)=>{
  const response=await post(route,data,auth)
  assert.equal(response.status,200)
  return response.json()
 }
 const file=path.join(folder,'Proposals','README.md')
 const old=fs.readFileSync(file,'utf8')
 fs.writeFileSync(file,old.replace('오늘의 작업','내일의 작업').replace('마무리','복구'))
 const {tasks:[task]}=await send('/native',{action:'inbox'})
 const {id,rev}=task
 const {key,to}=task.parts[0]
 const text=to.replace('내일','모레')
 const {ranges}=await send('/native',{action:'diff',id,rev,key,text})
 assert.equal(ranges.length,2)
 const choice={rev,selected:[key],edits:{[key]:{text,picked:[0]}}}
 const {seal,changes}=await send('/preview',{id,choice})
 assert.equal(changes[0].result,old.replace('오늘','모레'))
 assert.equal((await send('/api',{id,choice,seal})).checked,true)
 const notice=await send('/native',{action:'wait'})
 assert.equal(notice.items[0].phase,'saved')
 assert.ok(!JSON.stringify(notice).includes('README'))
 await send('/undo',{id})
 assert.equal(fs.readFileSync(file,'utf8'),old)
 assert.equal((await send('/native',{action:'wait'})).items[0].phase,'restored')
})
