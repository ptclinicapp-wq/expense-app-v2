/* Static app shell only. Ledger data stays in IndexedDB and is never cached
   as a network response. An update activates only after the user's click. */
const CACHE='krapao-rao-shell-20261207-1';
const ASSETS=['./','./index.html','./styles.css','./modern.css','./storage.js','./boot.js','./finance-core.js','./modern-core.js','./app.js','./modern.js','./vendor/exceljs.min.js','./manifest.webmanifest','./icon.svg','./apple-touch-icon.png','./icon-192.png','./icon-512.png'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS))));
self.addEventListener('message',event=>{if(event.data?.type==='ACTIVATE_UPDATE')self.skipWaiting();});
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('krapao-rao-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET'||new URL(event.request.url).origin!==self.location.origin)return;
  const url=new URL(event.request.url);if(!ASSETS.some(a=>new URL(a,self.registration.scope).pathname===url.pathname))return;
  event.respondWith(caches.open(CACHE).then(async cache=>{
    const hit=await cache.match(url.pathname,{ignoreSearch:true});
    if(hit)return hit;
    return fetch(event.request);
  }));
});
