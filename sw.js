const CACHE="auto-crm-demo-v17", FILES=[
  "./",
  "index.html",
  "./manifest.webmanifest?v=20261201-2",
  "./apple-touch-icon.png?v=20261201-2",
  "./app-icon-192.png?v=20261201-2",
  "./style.css?v=20261201-25",
  "./form-overrides.css?v=20261217-1",
  "./pages-overrides.css?v=20261217-1",
  "./mock-api.js?v=20261217-1",
  "./app.js?v=20261217-1",
  "./pages-overrides.js?v=20261217-1",
  "./customer-languages.json?v=20261217-1",
  "./app-icon-192.png?v=20261127-1",
  "./app-icon-512.png?v=20261127-1"
];
self.addEventListener("install",event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES.map(file=>new Request(file,{cache:"reload"})))).then(()=>self.skipWaiting())));
self.addEventListener("activate",event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith("auto-crm-demo-v")&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",event=>{if(event.request.mode==="navigate"){event.respondWith(fetch(event.request).then(response=>{let copy=response.clone();caches.open(CACHE).then(cache=>cache.put(event.request,copy));return response}).catch(()=>caches.match(event.request).then(hit=>hit||caches.match("./"))));return}event.respondWith(caches.match(event.request).then(hit=>hit||fetch(event.request)))});
