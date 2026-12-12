const scope = new URL(self.registration.scope);
const cachePrefix = 'flender-shell:' + scope.pathname + ':';
const CACHE = cachePrefix + 'v10';
const shell = new Set(['./', 'index.html', 'style.css?v=4', 'app.js?v=9', 'data.js?v=5', 'config.js', 'player.js',
  'manifest.webmanifest', 'icon-192.png', 'icon-512.png'].map(path=>new URL(path,scope).href));
const calendar = new URL('./#calendar',scope).href;
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll([...shell])).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for (const key of await caches.keys()) {
    if ((key.startsWith(cachePrefix) && key!==CACHE)
        || (scope.pathname==='/' && /^jk-scheduler-v\d+$/.test(key))) await caches.delete(key);
  }
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const request=event.request;
  const url=new URL(request.url);
  if (request.method!=='GET'||url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname)) return;
  if (request.mode==='navigate') {
    event.respondWith(fetch(request).catch(()=>caches.open(CACHE).then(cache=>cache.match(scope.href))));
  } else if (shell.has(url.href)) {
    event.respondWith(fetch(request).catch(()=>caches.open(CACHE).then(cache=>cache.match(url.href))));
  }
});
self.addEventListener('push',event=>{
  let payload;
  try { payload=event.data?.json(); } catch { return; }
  const id=payload?.data?.reminder;
  if (!/^[\w-]{1,128}$/.test(id || '')) return;
  const isTest = !payload.data.kind || payload.data.kind === 'test';
  event.waitUntil(self.registration.showNotification('frender',{
    body:payload.data.kind==='activity'?'共有予定にコメント・リアクションが付きました。':payload.data.kind==='soon'?'予定まであと30分です。':payload.data.kind==='start'?'予定の開始時刻になりました。':'frenderのテスト通知です。',
    tag:'reminder-'+id, icon:new URL('icon-192.png',scope).href
  }).then(async ()=>{
    if (!isTest) return;
    const tabs=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    for (const tab of tabs) {
      if (tab.url.startsWith(scope.href)) tab.postMessage({type:'frender-test-received'});
    }
  }));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil((async()=>{
    const tabs=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const existing=tabs.find(tab=>tab.url.startsWith(scope.href));
    if (existing) {await existing.navigate(calendar);await existing.focus();}
    else await self.clients.openWindow(calendar);
  })());
});
