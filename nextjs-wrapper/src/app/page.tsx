'use client';

import { useEffect, useState, useRef } from 'react';

export default function Home() {
  // HIBA JAVÍTÁS (2026-10-21): Azonnal mutatjuk az iframe-et, hogy a
  // felhasználó böngészője ne akadjon meg a betöltő képernyőn. A korábbi
  // verzió a /api/sa válaszra várt, ami a konténer újraindulás után
  // lassú lehet (a Next.js dev server első fordítása 4.2s). Ha a fetch
  // lóg (pl. a böngésző nem kap választ), a saReady sosem lesz true,
  // és a betöltő képernyő megmarad.
  //
  // Új megközelítés: saReady alapból true (az iframe azonnal megjelenik).
  // A /api/sa hívás a háttérben fut (hogy elindítsa a SA szervert, ha nem
  // fut), de nem blokkolja az iframe-et. Ha a SA szerver nem fut, az
  // iframe "lassú betöltés" oldalt mutat (a SA szerver ERROR TRAP logikája).
  // De ha a SA szerver fut (ami a konténer újraindulás után hamarosan
  // megtörténik), az iframe betöltődik.

  // CACHE-BUSTING az iframe src-hez.
  // HIBA JAVÍTÁS (2026-10-23): A `useState(() => Date.now())` hydration
  // error-t okozott, mert a szerver és a kliens különböző időbélyeget kapott.
  // Megoldás: kezdetben fix érték (`0`), amit a `useEffect`-ben frissítünk
  // a `Date.now()` értékre a hydration után. Így a szerver és a kliens
  // hydration-kor ugyanazt az értéket látja (`0`), majd a hydration után
  // frissül az egyedi időbélyegre — nincs mismatch.
  const [iframeBust, setIframeBust] = useState<number>(0);
  const [retries, setRetries] = useState(0);
  const startedRef = useRef(false);

  useEffect(() => {
    // JAVÍTÁS (böngésző gyorsítótár problémára): a külön fülön a böngésző
    // a régi Service Workert és HTTP cache-t használja. Ez a script
    // törli a Service Workert és a cache-t a betöltéskor.
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistrations().then(regs => {
        regs.forEach(reg => reg.unregister());
      }).catch(() => {});
    }
    if ('caches' in window) {
      caches.keys().then(keys => {
        keys.forEach(key => caches.delete(key));
      }).catch(() => {});
    }

    // HIBA JAVÍTÁS (2026-10-23): A cache-busting értéket csak a kliensoldalon
    // állítjuk be (a hydration után), hogy elkerüljük a hydration error-t.
    // Kezdetben `0` (fix), hydration után `Date.now()` (egyedi).
    setIframeBust(Date.now());

    if (startedRef.current) return;
    startedRef.current = true;

    // A /api/sa hívás a háttérben fut — elindítja a SA szervert, ha nem fut.
    // Nem blokkolja az iframe-et (az iframe azonnal megjelenik, lásd alább).
    // Timeout: 10 másodperc, ha a Next.js dev server első fordítása lassú.
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    fetch('/api/sa', { cache: 'no-store', signal: controller.signal })
      .then(res => res.json())
      .then(data => {
        clearTimeout(timeout);
        console.log('[SA] spawn API response:', data);
      })
      .catch(e => {
        clearTimeout(timeout);
        console.log('[SA] spawn API (non-blocking):', e?.name === 'AbortError' ? 'timeout (10s)' : (e?.message || String(e)));
      });

    // Retries számláló a betöltő képernyőhöz (megtartjuk a UI-ban, de
    // az iframe már megjelenik).
    let count = 0;
    const interval = setInterval(() => {
      count++;
      setRetries(count);
      if (count >= 8) clearInterval(interval);
    }, 1000);

    return () => {
      clearInterval(interval);
      clearTimeout(timeout);
      controller.abort();
    };
  }, []);

  return (
    <main style={{ position: 'fixed', inset: 0, overflow: 'hidden', background: '#0f172a' }}>
      <iframe
        src={`/?XTransformPort=3001&_t=${iframeBust}`}
        title="Story Alive"
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          border: 'none',
          margin: 0,
          padding: 0,
          display: 'block',
          background: '#fff',
        }}
        allow="microphone; camera; clipboard-write; clipboard-read; fullscreen"
        allowFullScreen
      />
    </main>
  );
}
