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
  await nudge(m);})());});
/* ---------- timely reminders (v7.6): built here from your study data – thousands of combinations,
   one per time slot (morning / afternoon / evening / night), never between 10 pm and 7 am, never twice in a slot,
   never right after you used the app, and never the same message twice in a row ---------- */
const NP=a=>a[Math.floor(Math.random()*a.length)];
const NSLOT=h=>h<12?'morning':h<17?'afternoon':h<21?'evening':'night';
const NDAY=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const NT={
 greet:{morning:['☀️ Good morning{n}','🌅 Rise and revise{n}','☕ Morning{n}!','📚 Fresh {day} morning','🌤️ New day, new marks{n}'],afternoon:['🌞 Afternoon check-in{n}','⏰ Quick break?{n}','📖 Lunch done{n}?','🌤️ Afternoon power hour'],evening:['🌇 Evening study time{n}','🕖 Golden study hour','📚 Evening session{n}?','🌆 Wind-up time{n}'],night:['🌙 Before you sleep{n}','✨ Night owl check{n}','🌜 Last 5 minutes{n}?','🛏️ Bedtime revision{n}']},
 wrong:['❌ {w} to fix in {subj} · {ch}','🎯 {w} mistakes waiting – {ch}','🧹 Clear your Wrong Tab · {subj}','🔁 Fix {w} from {ch} today','✅ Turn {w} mistakes into marks'],
 wrongB:['Start with {ch} – the ones you got wrong are the marks you get back.','Fix 5 of them now. Each fixed one is a mark you won’t lose in NEET.','{subj} · {ch}: answer them right once and they move to Fixed.','Ten minutes is enough to clear a few from {ch}.','Your future self in the exam hall says thank you.'],
 rev:['🔁 {ch} is due for revision','⏳ Revision day: {subj} · {ch}','🧠 Keep {ch} fresh','📅 {ch} – revise today','♻️ Time to revisit {ch}'],
 revB:['A 10-question round now saves you re-learning it later.','Revise {subj} · {ch} today – spaced revision is how memory sticks.','5 minutes on {ch} keeps it from fading.','It’s been a few days – one quick round of {ch}?'],
 d10:['🔥 Daily 10 is waiting','🔥 Keep the streak alive{n}','📆 Your {day} Daily 10','⚡ 10 questions, 5 minutes','🔥 Streak check: {streak} days'],
 d10B:['Ten mixed questions from {subj} · {ch} and more – keep the streak going.','Daily 10 mixes your mistakes and due revision. Tap to start.','Do it now and the rest of the day is free.','{streak} day streak – don’t let it break today.'],
 learn:['📖 Next up: {lesson}','📘 {subj} · {ch} – next lesson','🆕 One new lesson today?','📚 Continue {subj}','🧭 Pick up where you left off'],
 learnB:['{lesson} ({ch}) – notes, diagrams and a quick check.','One lesson from {subj} · {ch} – about 15 minutes.','Read it, then answer 5 questions to lock it in.','You stopped at {lesson}. Continue in one tap.'],
 weak:['🎯 Weak spot: {topic}','💪 Make {topic} strong','📉 {topic} needs you','🎯 Practise {topic} ({subj})'],
 weakB:['{subj} · {ch}: this is where you lose the most marks. 10 questions on it now?','Atlas says {topic} is your weakest topic. One focused round fixes a lot.','Read the notes for {topic}, then practise – that’s the fastest gain.'],
 test:['📝 Time for a timed paper','⏱️ {day} test day?','🏁 One mock this week{n}?','📝 Test yourself – {subj}'],
 testB:['A timed paper shows where you really stand. 30 minutes, NEET pattern.','You haven’t written a test in a while. Try one from {subj} · {ch}.','Sunday is a great day for a full mock.'],
 night:['🌙 5-minute bedtime revision','🛏️ Revise, then sleep','✨ One calm round before bed','🌜 Sleep on {ch}'],
 nightB:['Today’s mistakes and a few key cards – calm, no scores. Memory saves while you sleep.','Five quiet minutes on {subj} · {ch}, then lights out.','Read, flip, sleep. Open bedtime revision in Atlas.'],
 tip:['💡 NEET tip{n}','💡 Study tip for {day}','🧠 Smart study','💡 Did you know?'],
 tipB:['Biology is half of NEET – read {ch} line by line; NEET lifts NCERT sentences.','Read every option to the end – “NOT” and “incorrect” are where marks go.','50 minutes study + 10 minutes break beats 3 hours of scrolling.','Assertion–Reason: judge A and R separately before asking if R explains A.','If you can’t cut it to two options, leave it – −1 hurts.','Sleep 7–8 hours. That’s when revision turns into memory.','Draw the diagram once yourself – diagram questions come in every chapter.','Write units at every step in Physics – it catches half your mistakes.']
};
const ND={ /* Doomsday Mode – December only */
 t:['☄️ The sky is falling{n}','⏳ The Deadline is watching','🛡️ Verdant needs you in {ch}','⚡ Ion is charging up – {subj}','🏹 Vector has a target: {ch}','🌋 Battlefield alert: {subj}','☄️ Meteor shower over {ch}','🔥 Doomsday Mode: day {dd}','⏳ Tick… tock…{n}','🛡️ Hold the line{n}','🌑 The Deadline moved closer','⚔️ Battle Arena is open','🧯 {w} scars need healing','🚨 THREAT: HIGH in {ch}','🌠 Survived the night?','🦾 Heroes don’t skip revision'],
 b:['The Deadline hates one thing: students who revise. Clear {ch} today.','Verdant, Ion and Vector can’t win this without you. 10 questions from {subj}.','Every mistake fixed is one less crack in the sky. Open your Scars.','Defend {subj} · {ch} – the Battle Arena has a timed paper ready.','The meteors are slowing down… because you’re revising. Keep going.','One Daily 10 = one shield up. Your streak: {streak}.','Survive tonight with a 5-minute bedtime revision.','{ch} is under attack. Deploy now.','The Deadline is counting. You’re faster.','Training Ground is quiet. Too quiet. Go practise {topic}.','Heroes revise at {time}. Villains scroll. Choose wisely.','Your Scars Tab has {w} wounds. Heal three before the next wave.']};
function nfill(t,c){return t.replace(/\{(\w+)\}/g,(_,k)=>c[k]!=null?c[k]:'');}
async function nudge(m){const now=new Date(),h=now.getHours();if(h<7||h>=22)return;const slot=NSLOT(h);const day=now.toDateString();
  m.sent=m.sent||{};if(m.sent[slot]===day)return;if(m.lastSent&&Date.now()-m.lastSent<4*3600*1000)return;if(m.last&&Date.now()-m.last<2*3600*1000)return;
  const x=m.ctx||{};const nm=m.name?m.name.split(' ')[0]:'';
  const c={n:nm?', '+nm:'',name:nm,day:NDAY[now.getDay()],w:m.wrong||0,streak:x.streak||0,subj:x.subj||'Biology',ch:x.ch||'your chapter',lesson:x.lesson||'the next lesson',topic:x.topic||x.ch||'your weakest topic',time:now.toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'}),dd:now.getDate()};
  const kinds=[];const add=(k,w)=>{for(let i=0;i<w;i++)kinds.push(k);};
  if(slot==='night')add('night',4);if(m.wrong)add('wrong',3);if(x.rev)add('rev',3);if(!x.d10)add('d10',slot==='morning'?4:2);if(x.lesson)add('learn',slot==='morning'||slot==='afternoon'?3:1);if(x.topic)add('weak',2);if(x.test)add('test',now.getDay()===0||now.getDay()===6?3:1);add('tip',1);
  let title,body,url='./?go=continue',tries=0;const R=m.recent||[];
  do{const doom=x.doom&&Math.random()<.45;const k=NP(kinds);
    if(doom){title=nfill(NP(ND.t),c);body=nfill(NP(ND.b),c);}
    else{const T=k==='night'?NT.night:NT[k];title=nfill(Math.random()<.25?NP(NT.greet[slot]):NP(T),c);body=nfill(NP(NT[k+'B']),c);}
    url=k==='wrong'?'./?go=wrong':k==='d10'?'./?go=continue':'./?go=continue';tries++;}while(R.includes(title+body)&&tries<8);
  if(!(title+body).includes(c.ch))body+=` · ${c.subj} – ${c.ch}`;
  await self.registration.showNotification(title,{body,tag:'se-daily',icon:'icon-192.png',badge:'icon-192.png',data:{url}});
  m.sent[slot]=day;m.lastSent=Date.now();m.recent=[title+body].concat(R).slice(0,40);
  try{const cc=await caches.open('se-meta');await cc.put('meta.json',new Response(JSON.stringify(m),{headers:{'content-type':'application/json'}}));}catch(e){}
  if(self.navigator&&'setAppBadge' in self.navigator&&m.wrong){try{await self.navigator.setAppBadge(m.wrong);}catch(e){}}}
self.addEventListener('notificationclick',e=>{e.notification.close();const url=(e.notification.data&&e.notification.data.url)||'./';
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(cs=>{for(const c of cs){if('focus' in c){c.navigate&&url!=='./'&&c.navigate(url);return c.focus();}}return self.clients.openWindow(url);}));});
