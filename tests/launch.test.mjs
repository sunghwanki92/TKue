import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {configuration,lockWorkspace} from '../src/launch.mjs'

test('an occupied or publicly forwarded port or mismatched identity is never reused',()=>{
 const name='pc.example.ts.net'
 const info={BackendState:'Running',Self:{Online:true,DNSName:name+'.',UserID:12},CertDomains:[name],User:{12:{LoginName:'demo@example.org'}}}
 assert.deepEqual(configuration(info,{}),{owner:'demo@example.org',privateHost:name+':8479'})
 for(const conflict of [{TCP:{8479:{}}},{Foreground:{x:{Web:{[name+':8479']:{}}}}},{AllowFunnel:{[name+':8479']:true}},{Web:{[name+':8479']:{}}}]){
  assert.throws(()=>configuration(info,conflict))
 }
 for(const change of [{User:{}},{CertDomains:[]},{Self:{...info.Self,Online:false}},{BackendState:'NeedsLogin'}])assert.throws(()=>configuration({...info,...change},{}))
})
test('single active process per copy, explicit clean release',t=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'tkue-start-'))
 t.after(()=>fs.rmSync(folder,{recursive:true,force:true}))
 const unlock=lockWorkspace(folder)
 assert.throws(()=>lockWorkspace(folder))
 unlock()
 lockWorkspace(folder)()
})
