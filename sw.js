const CACHE='vapefree-cloud-v1';
const ASSETS=['./','./index.html','./style.css','./app.js','./model.js','./wellbeing.js','./wellbeing-ui.js','./sounds.js','./icon.svg','./manifest.webmanifest'];
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS)));self.skipWaiting()});
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('vapefree-')&&key!==CACHE).map(key=>caches.delete(key))))));
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 // Nunca guardar respuestas de Auth, REST, OAuth o URLs con código de acceso.
 if(event.request.method!=='GET'||url.origin!==self.location.origin||url.search||!ASSETS.some(asset=>new URL(asset,self.registration.scope).pathname===url.pathname))return;
 event.respondWith(fetch(event.request).catch(()=>caches.match(event.request)));
});
self.addEventListener('notificationclick',event=>{event.notification.close();event.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(async windows=>{const url=new URL('./#sos',self.location.href).href;const client=windows.find(c=>c.url.startsWith(self.registration.scope));if(client){await client.navigate(url);return client.focus()}return clients.openWindow(url)}))});
