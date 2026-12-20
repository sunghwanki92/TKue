self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()))
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
self.addEventListener('push',e=>{
 let d
 try{d=e.data.json()}catch{return}
 const kinds={request:'승인할 변경이 있습니다.',saved:'선택한 내용을 저장하고 대조했습니다.',restored:'승인 전 사본으로 복구했습니다.',blocked:'누락 또는 오류로 저장을 막았습니다.'}
 if(!Object.hasOwn(kinds,d?.phase)||!/^[a-f0-9]{32}$/.test(d?.id))return
 e.waitUntil(self.registration.showNotification('Tkue AI승인함',{
  body:(d.pc==='office'?'Windows':'Mac')+' · '+kinds[d.phase],icon:'/icon.png',tag:'tkue-current',data:{id:d.id}
 }))
})
self.addEventListener('notificationclick',e=>{
 e.notification.close()
 e.waitUntil((async()=>{
  const id=e.notification.data?.id
  if(!/^[a-f0-9]{32}$/.test(id))return
  const tabs=await self.clients.matchAll({type:'window',includeUncontrolled:true})
  const tab=tabs.find(t=>new URL(t.url).origin===self.location.origin)
  if(tab){tab.postMessage({id});return tab.focus()}
  return self.clients.openWindow('/#'+id)
 })())
})
