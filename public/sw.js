// ============================================================================
// sw.js — Story Alive OFFLINE APP-SHELL Service Worker (M19, 2026-11-14)
// ----------------------------------------------------------------------------
// A felhasználó jelzése: internet-kieséskor az app „lassú betöltést mutatott,
// de nem indult el". Ok: az app shellje (HTML/CSS/JS) a hálózatról jön, semmi
// offline gyorsítótár. Ez a SW az első ellátogatás UTÁN cache-eli a shellt:
//   • Navigáció (HTML): hálózat-először, offline → az utolsó mentett shell
//   • Hash-elt assetek (/assets/*): cache-first (immutable tartalom)
//   • Cross-origin fontok/képek: cache-first (offline tipográfia is rendben)
//   • /api/*: SOHA nem cache-elünk (a szerverre szükség van; a hibakezelésük
//     a kliensben már robusztus)
//
// BIZTONSÁGI KAPU: a gateway (Caddy :81) TÖBB appot szolgál ki ugyanarról az
// originről (XTransformPort query szerint irányít). Ez a SW CSAK azokat a
// kéréseket kezeli, amelyekben szerepel az XTransformPort=3001 query — a más
// porton futó appok (pl. a :3000-es Next.js preview) kéréseihez NYÚLHATATLAN.
// ============================================================================

const CACHE_NAME = 'storyalive-shell-v2'; // v2 (2026-12-17): régi cache törlése, szűkebb cache-szabályok
const APP_QUERY = 'XTransformPort=3001';

// M19-javítás (élő tesztben talált): localhoston (közvetlen :3001 elérés,
// pl. saját gépen futtatva) a kérések NEM viselik az XTransformPort queryt —
// de ott CSAK a mi appunk fut, minden engedhető. A megosztott gateway-origin
// (több app egy originen) esetén marad a query-szűrő.
const IS_LOCALHOST = self.location.hostname === 'localhost'
  || self.location.hostname === '127.0.0.1'
  || self.location.hostname === '0.0.0.0';

/** Csak a MI appunk kérései: localhost-originnal minden, gatewayen query-szűrve. */
function isOurApp(url) {
  if (IS_LOCALHOST) return true;
  return url.search.indexOf(APP_QUERY) !== -1;
}

self.addEventListener('install', () => {
  // Azonnali aktiválás — nem várunk a régi fülek bezárására
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // Régi verziójú cache-ek takarítása
    const names = await caches.keys();
    await Promise.all(names.filter(n => n !== CACHE_NAME).map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }

  // BIZTONSÁGI KAPU: más appok (más XTransformPort / query nélküli kérések)
  // kéréseihez nyúlatunk — ők így teljesen érintetlenek maradnak.
  if (!isOurApp(url)) return;

  // Saját API: mindig hálózat (semmilyen cache)
  if (url.origin === self.location.origin && url.pathname.startsWith('/api/')) return;

  // 2026-12-17 (kulcsszivárgási kör): kulcsot hordozó URL-t SOHA nem
  // cache-elünk, és kereszt-eredetű választ is csak betűtípusra
  // (Google Fonts). Korábban minden GET válasz cache-elődött, így egy
  // szolgáltatói API-válasz vagy tokenes kép-URL is a Cache Storage-ba
  // kerülhetett.
  if (/[?&](key|api_key|apikey|token|auth|access_token)=/i.test(url.search)) return;
  const isFontHost = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (url.origin !== self.location.origin && !isFontHost) return;

  // Navigáció (az app HTML-je): HÁLÓZAT-ELŐSZÖR, offline → cache-tartalék.
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        try {
          const cache = await caches.open(CACHE_NAME);
          cache.put(req, fresh.clone());
        } catch (e) { /* cache-írás elbukása nem hiúsíthatja meg a betöltést */ }
        return fresh;
      } catch (e) {
        // Offline: az utolsó mentett app-shell indítása
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(req, { ignoreSearch: true })
          || await cache.match('/', { ignoreSearch: true })
          || await cache.match('/index.html', { ignoreSearch: true });
        if (cached) return cached;
        throw e;
      }
    })());
    return;
  }

  // Minden más (assetek, fontok, képek): CACHE-FIRST — offline is rendben.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(req, { ignoreSearch: true });
    if (cached) return cached;
    try {
      const fresh = await fetch(req);
      // Hash-elt assetek és opaque (CORS) válaszok cache-elése — a hibás
      // válaszokat (4xx/5xx) NEM cache-eljük.
      if (fresh && (fresh.ok || fresh.type === 'opaque')) {
        cache.put(req, fresh.clone()).catch(() => {});
      }
      return fresh;
    } catch (e) {
      // Offline és nincs cache: a hívó kapja a hibát (a betűtípus/link
      // hibák nem döntik össze az appot)
      throw e;
    }
  })());
});
