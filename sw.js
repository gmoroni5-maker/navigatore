/* Navigatore - lavoratore offline.
   Tiene in memoria sul telefono: l'app, le librerie, i caratteri della mappa e le tessere della mappa.
   Le tessere si salvano con una chiave SENZA la versione di OpenFreeMap (che cambia ogni settimana),
   cosi' restano valide anche dopo gli aggiornamenti. La stessa chiave la usa index.html. */
const APP = "nav-app-v4", STATIC = "nav-static-v1", TILES = "nav-tiles", RECENT = "nav-recenti";
const SHELL = ["./", "./index.html", "https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js", "https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css"];
const TKEY = k => "https://tiles.openfreemap.org/planet/" + k + ".pbf";
const MAX_RECENT = 5000;   // tessere viste di recente tenute in memoria (oltre alle zone scaricate)

self.addEventListener("install", e => { e.waitUntil(caches.open(APP).then(c => c.addAll(SHELL.map(u => new Request(u, {cache:"reload"})))).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("nav-app-") && k !== APP).map(k => caches.delete(k)))).then(() => self.clients.claim())); });

const timeout = (p, ms) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error("timeout")), ms))]);

async function networkFirst(req, cacheName, ms, fresh){
  // fresh: chiede sempre al sito se c'e' una versione nuova (senza usare la copia del browser)
  try{ const r = await timeout(fresh ? fetch(req.url, {cache:"no-cache", credentials:"same-origin"}) : fetch(req), ms); if(r && r.ok){ const c = await caches.open(cacheName); c.put(req, r.clone()); } return r; }
  catch(e){ const m = await caches.match(req, {ignoreSearch:true}); if(m) return m; throw e; }
}
async function cacheFirst(req, cacheName){
  const m = await caches.match(req); if(m) return m;
  const r = await fetch(req); if(r && (r.ok || r.type === "opaque")){ const c = await caches.open(cacheName); c.put(req, r.clone()); } return r;
}
let puts = 0;
async function tile(req, key){
  const m = await caches.match(key); if(m) return m;
  try{
    const r = await fetch(req);
    if(r.ok){ const c = await caches.open(RECENT); await c.put(key, r.clone()); if(++puts % 300 === 0) trim(); }
    return r;
  }catch(e){ return new Response(null, {status:204}); }   // senza rete e senza tessera: zona vuota, niente errore
}
async function trim(){
  const c = await caches.open(RECENT), ks = await c.keys();
  for(let i = 0; i < ks.length - MAX_RECENT; i++) await c.delete(ks[i]);
}

self.addEventListener("fetch", e => {
  const req = e.request; if(req.method !== "GET") return;
  const u = new URL(req.url);
  if(u.hostname === "tiles.openfreemap.org"){
    const m = u.pathname.match(/^\/planet\/[^/]+\/(\d+\/\d+\/\d+)\.pbf$/);
    if(m){ if(u.searchParams.has("dl")) return; e.respondWith(tile(req, TKEY(m[1]))); return; }
    if(u.pathname === "/planet"){ e.respondWith(networkFirst(req, STATIC, 5000)); return; }   // indice delle tessere
    if(u.pathname.startsWith("/fonts/")){ e.respondWith(cacheFirst(req, STATIC)); return; }    // caratteri delle scritte
    return;
  }
  if(u.hostname === "unpkg.com" || u.hostname === "fonts.googleapis.com" || u.hostname === "fonts.gstatic.com"){ e.respondWith(cacheFirst(req, STATIC)); return; }
  if(u.origin === self.location.origin){ e.respondWith(networkFirst(req, APP, 4000, true)); return; }
  // percorsi, ricerca, autovelox: sempre dalla rete
});
