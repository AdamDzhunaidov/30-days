const CACHE="30-days-shell-v82";
const FILES=["./","./index.html","./manifest.json?v=5","./manifest.json","./src/app.js?v=76","./src/styles/app.css?v=62","./src/day-close.mjs","./src/day-report.mjs","./assets/wallpapers/mountain-lake.webp","./src/metric-grid.mjs","./src/challenge-timeline.mjs","./src/challenge-weekly-targets.mjs","./src/challenge-stats.mjs","./assets/icons/icon-180-v5.png"];
self.addEventListener("install",event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener("activate",event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(name=>name.startsWith("30-days-shell-")&&name!==CACHE).map(name=>caches.delete(name)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",event=>{
 const request=event.request;
 if(request.method!=="GET")return;
 const url=new URL(request.url);
 if(url.hostname==="images.unsplash.com"&&request.destination==="image"){
  event.respondWith((async()=>{
   const cache=await caches.open(CACHE),cached=await cache.match(request);
   if(cached)return cached;
   try{const response=await fetch(request);if(response&&(response.ok||response.type==="opaque")){await cache.put(request,response.clone());return response}}catch(error){}
   return new Response("",{status:504,statusText:"Image unavailable offline"});
  })());
  return;
 }
 if(url.origin!==location.origin)return;
 const isDocument=request.mode==="navigate";
 const isAppAsset=url.pathname.endsWith("/src/app.js")||url.pathname.endsWith("/src/styles/app.css")||url.pathname.endsWith("/src/metric-grid.mjs")||url.pathname.endsWith("/src/challenge-timeline.mjs")||url.pathname.endsWith("/src/challenge-weekly-targets.mjs")||url.pathname.endsWith("/src/challenge-stats.mjs")||url.pathname.endsWith("/src/day-close.mjs")||url.pathname.endsWith("/src/day-report.mjs")||url.pathname.endsWith("/assets/wallpapers/mountain-lake.webp")||url.pathname.endsWith("/index.html")||url.pathname.endsWith("/manifest.json");
 if(!isDocument&&!isAppAsset)return;
 event.respondWith((async()=>{
  try{
   const fresh=await fetch(request,{cache:"no-store"});
   if(fresh&&fresh.ok){const copy=fresh.clone();caches.open(CACHE).then(cache=>cache.put(request,copy));return fresh}
  }catch(error){}
  const cached=await caches.match(request)||await caches.match("./index.html");
  if(cached)return cached;
  return new Response("Offline",{status:503,statusText:"Offline"});
 })());
});