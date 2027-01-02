const SW_BUILD='swe-player-filter-tournament-delete159';
const CACHE_NAME='swe-pwa-'+SW_BUILD;
const APP_SHELL=['./swe-crown137.js?v=157-crown-reserves','./','./index.html','./styles.css?v=159-inactive-tournament-delete','./player-home.css?v=143b-tournament-player','./friday48.css?v=archive-payment117b','./friday-test.js?v=145-cooler-option','./manifest.webmanifest','./icon-192.png','./icon-512.png','./favicon.png','./startup-visual96.js?v=96b','./app-return98.js?v=archive-payment117b','./app-return98.css?v=98','./player-phrase-rotation.js?v=104','./player-performance-phrases101.js?v=101','./player-performance-phrases101.css?v=101','./registration-comments103.js?v=103','./registration-comments103.css?v=103','./registration-presentation.css?v=154-mobile-awards','./assets/generated/swe-preapp-r5609.js?v=157-crown-reserves','./king-scoring131.js?v=146-crown-opening','./email-profile-link150.js?v=150','./app.js?v=159-inactive-tournament-delete','./rating-v2.js?v=125-clean-sheet','./tournament-mvp119.js?v=125-clean-sheet','./assets/generated/swe-runtime-r550-part1.js?v=143b-tournament-player','./tournament-mvp119.css?v=125-clean-sheet','./group-player-phrases.css?v=118','./assets/generated/swe-runtime-r550-part2.js?v=159-player-activity','./assets/generated/swe-runtime-r550-part3.js?v=148-opening-team-swap'];

self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE_NAME).then(cache=>cache.addAll(APP_SHELL).catch(()=>{})));
  self.skipWaiting();
});

self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    await Promise.all(keys.filter(key=>key.startsWith('swe-pwa-')&&key!==CACHE_NAME).map(key=>caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message',event=>{
  if(event.data?.type==='SWE_GET_BUILD'&&event.ports?.[0])event.ports[0].postMessage({build:SW_BUILD});
});

self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET')return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin)return;

  event.respondWith((async()=>{
    try{
      const response=await fetch(request,{cache:'no-store'});
      if(response&&response.ok){
        const cache=await caches.open(CACHE_NAME);
        cache.put(request,response.clone()).catch(()=>{});
      }
      return response;
    }catch(_){
      const cached=await caches.match(request);
      if(cached)return cached;
      if(request.mode==='navigate')return (await caches.match('./index.html'))||(await caches.match('./'));
      return Response.error();
    }
  })());
});

self.addEventListener('notificationclick',event=>{event.notification.close();event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(async clients=>{const existing=clients.find(c=>c.url.startsWith(self.location.origin));if(existing&&!event.notification.data?.url?.startsWith('/bilan.html?')&&!event.notification.data?.url?.startsWith('/swe-public.html?')){await existing.focus();return;}return self.clients.openWindow(event.notification.data?.url||'/?start=home')}));});

self.addEventListener('push',event=>{
  let message={};
  try{message=event.data?.json()||{}}catch(_){message={body:event.data?.text()||''}}
  const url=typeof message.url==='string'&&message.url.startsWith('/')?message.url:'/?start=home';
  event.waitUntil(self.registration.showNotification(String(message.title||'SWÉ Tournament'),{
    body:String(message.body||'Nouvelle notification'),
    icon:'/icon-192.png',badge:'/icon-192.png',
    tag:message.id?'swe-'+message.id:undefined,data:{url}
  }));
});
