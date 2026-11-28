/* Class 11 Revision – app service worker.
   Opens instantly from the saved copy, quietly fetches the newest version in the background,
   sends daily study reminders (where the phone allows) and opens the app from a notification. */
const CACHE='se-app-v3';
const SHELL=['./','./index.html','./manifest.webmanifest','./icon-192.png','./icon-512.png','./icon-maskable-512.png','./apple-touch-icon.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE&&k!=='se-meta').map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
const tell=async m=>{(await self.clients.matchAll({type:'window'})).forEach(c=>c.postMessage(m));};
self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET')return;const u=new URL(r.url);
  if(u.origin===location.origin){
    if(r.mode==='navigate'){
      /* network first (skipping the browser's 10-minute HTTP cache) so a fresh upload shows at once;
         falls back to the saved copy if the network is slow (3 s) or offline */
      e.respondWith(caches.open(CACHE).then(async c=>{
        const fresh=fetch(new Request(r.url,{cache:'no-cache',credentials:'same-origin'})).then(async res=>{if(res.ok){await c.put('./index.html',res.clone());}return res;});
        const saved=await c.match('./index.html');
        if(!saved)return fresh.catch(()=>Response.error());
        const timer=new Promise(ok=>setTimeout(()=>ok(null),3000));
        try{const res=await Promise.race([fresh,timer]);if(res&&res.ok)return res;}catch(x){}
        e.waitUntil(fresh.catch(()=>{}));return saved;}));return;}
    if(u.search){return;}/* version checks go straight to the network */
    e.respondWith(fetch(r).then(res=>{if(res.ok){const cp=res.clone();caches.open(CACHE).then(c=>c.put(r,cp));}return res;}).catch(()=>caches.match(r,{ignoreSearch:true})));return;}
  if(/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)){
    e.respondWith(caches.match(r).then(m=>m||fetch(r).then(res=>{const cp=res.clone();caches.open(CACHE).then(c=>c.put(r,cp));return res;})));}
});
/* daily reminder (Android, installed app, when the phone allows background sync):
   a fresh message each time, and an alert when a new version or chapter has been uploaded */
self.addEventListener('periodicsync',e=>{if(e.tag!=='se-daily')return;e.waitUntil((async()=>{
  let m={};try{const c=await caches.open('se-meta');const r=await c.match('meta.json');if(r)m=await r.json();}catch(x){}
  if(!m.notify)return;
  try{const res=await fetch('./?bg='+Date.now(),{cache:'no-store'});if(res.ok){const t=await res.text();const v=(t.match(/const APP_VERSION='([\d.]+)'/)||[])[1];
    if(v&&m.ver&&v!==m.ver&&m.toldVer!==v){const item=(t.match(/\{v:'[\d.]+',items:\['([^']*)'/)||[])[1]||'New improvements are ready.';
      const ttl=/new chapter|chapter \d+ (is )?(added|ready)/i.test(item)?'📖 New chapter just landed!':/question/i.test(item)?'➕ New questions added!':/notes?\b/i.test(item)?'📝 Notes updated!':/game/i.test(item)?'🎮 New game to play!':'✨ New update – version '+v;
      await self.registration.showNotification(ttl,{body:item.slice(0,160),tag:'se-update',icon:'icon-192.png',badge:'icon-192.png',data:{url:'./'}});
      m.toldVer=v;try{const c=await caches.open('se-meta');await c.put('meta.json',new Response(JSON.stringify(m),{headers:{'content-type':'application/json'}}));}catch(x){}return;}}}catch(x){}
  if(m.last&&Date.now()-m.last<18*3600*1000)return;
  const pool=(m.msgs&&m.msgs.length)?m.msgs:[['🔥 Keep the streak alive','Ten minutes of revision keeps the streak going.']];
  const pick=pool[Math.floor(Math.random()*pool.length)];
  await self.registration.showNotification(pick[0],{body:pick[1],tag:'se-daily',icon:'icon-192.png',badge:'icon-192.png',data:{url:pick[2]||'./?go=continue'}});
  if(self.navigator&&'setAppBadge' in self.navigator&&m.wrong){try{await self.navigator.setAppBadge(m.wrong);}catch(x){}}})());});
self.addEventListener('notificationclick',e=>{e.notification.close();const url=(e.notification.data&&e.notification.data.url)||'./';
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(cs=>{for(const c of cs){if('focus' in c){c.navigate&&url!=='./'&&c.navigate(url);return c.focus();}}return self.clients.openWindow(url);}));});
