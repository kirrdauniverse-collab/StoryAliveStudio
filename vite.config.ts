import path from 'path';
import fs from 'fs';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// ============================================================================
// GATEWAY-PROXY PLUGIN
// ----------------------------------------------------------------------------
// A Story Alive app egy külön porton (3001) fut, a Next.js preview pedig a
// 3000-es porton. A beépített Caddy gateway a query paraméter
// `XTransformPort=<port>` alapján irányítja a kéréseket a megfelelő portra.
//
// A probléma: a HTML-ben lévő <link>/<script src="/..."> és a JS-ből indított
// fetch('/api/...') hívások NEM öröklik a query paramétert, így alapból a
// 3000-es portra (Next.js) mennek, ami 404-et ad.
//
// A megoldás: ez a plugin a production build során a HTML-ben lévő összes
// root-relatív src/href URL-hez hozzáadja a `?XTransformPort=3001` query-t.
// A futás közbeni (dinamikus) fetch/XHR hívásokat pedig egy korai inline
// script írja felül az index.html-ben.
// ============================================================================
const GATEWAY_PORT = '3001';
const QUERY_NAME = 'XTransformPort';

function addGatewayQuery(url: string): string {
  if (typeof url !== 'string' || url.length === 0) return url;
  // Csak root-relatív URL-eket módosítunk (/ -val kezdődnek, de nem // -vel)
  if (url.charAt(0) !== '/') return url;
  if (url.charAt(1) === '/') return url; // protocol-relative
  if (url.includes(QUERY_NAME + '=')) return url; // már tartalmazza
  const hashIndex = url.indexOf('#');
  const pathPart = hashIndex === -1 ? url : url.substring(0, hashIndex);
  const hash = hashIndex === -1 ? '' : url.substring(hashIndex);
  const queryIndex = pathPart.indexOf('?');
  if (queryIndex === -1) {
    return pathPart + '?' + QUERY_NAME + '=' + GATEWAY_PORT + hash;
  } else {
    return pathPart.substring(0, queryIndex + 1) +
           QUERY_NAME + '=' + GATEWAY_PORT + '&' +
           pathPart.substring(queryIndex + 1) + hash;
  }
}

function gatewayProxyPlugin() {
  return {
    name: 'gateway-proxy-rewrite',
    // enforce: 'post' — a plugin a többi plugin UTÁN fusson (különösen a
    // React plugin és a Vite saját transzformációi után). Ez szükséges a
    // generateBundle hook-hoz, hogy a bundle már elkészült állapotban
    // módosíthassuk a dynamic import hivatkozásokat.
    enforce: 'post',
    apply: 'build',
    // A build során a HTML-ben lévő src/href attribútumokat módosítja.
    transformIndexHtml(html: string) {
      // src="..." és href="..." attribútumok, amik / -val kezdődnek.
      return html.replace(
        /((?:src|href)\s*=\s*["'])(\/[^"']*)(["'])/g,
        (_match: string, prefix: string, url: string, suffix: string) => {
          return prefix + addGatewayQuery(url) + suffix;
        }
      );
    },
    // HIBA JAVÍTÁS (2026-10-21): A JavaScript bundle-ben lévő dynamic import
    // hivatkozásokat is módosítani kell. A Vite a dynamic importokat
    // `"assets/xxxx.js"` formátumra fordítja a bundle-ben. Amikor a React/Vite
    // app fut, a böngésző belső modul loader-e ezeket a fájlokat kéri, de a
    // modul loader NEM használja a window.fetch API-t, így a rewrite script
    // (amely a fetch/XHR/DOM elemeket módosítja) nem tudja módosítani ezeket
    // a kéréseket. Emiatt a kérések query nélkül jönnek, és a gateway (81)
    // a 3000-es portra (Next.js) forwardolja, ami 404-et ad.
    //
    // FONTOS: A generateBundle hook-ban a chunk.code MÉG NEM tartalmazza a
    // dynamic import hivatkozásokat — a Vite a generateBundle hook UTÁN
    // adja hozzá a __vite_preload helper-t és a "assets/..." hivatkozásokat.
    // Ezért a generateBundle hook NEM alkalmas a módosításra.
    //
    // A MEGOLDÁS: a writeBundle hook a fájlok írása UTÁN fut. Itt a dist/assets/
    // könyvtárban lévő .js fájlokat közvetlenül olvassuk, módosítjuk, és
    // visszaírjuk. Így a dynamic import hivatkozások is query-vel lesznek
    // ellátva.
    writeBundle(_options: any, bundle: Record<string, any>) {
      try {
        const lines: string[] = [];
        lines.push(`=== writeBundle hívva ===`);
        const distDir = path.resolve(__dirname, 'dist');
        const assetsDir = path.join(distDir, 'assets');
        for (const fileName of Object.keys(bundle)) {
          const chunk = bundle[fileName];
          if (!fileName.endsWith('.js')) continue;
          if (!chunk || !chunk.fileName) continue;
          const filePath = path.join(distDir, chunk.fileName);
          if (!fs.existsSync(filePath)) {
            lines.push(`  [skip] ${fileName}: fájl nem létezik (${filePath})`);
            continue;
          }
          const code = fs.readFileSync(filePath, 'utf-8');
          const hasAssetsStr = code.includes('"assets/');
          lines.push(`  [debug] ${fileName}: fájl hossz=${code.length}, tartalmaz "assets/ = ${hasAssetsStr}`);
          const newCode = code.replace(
            /"assets\/([^"?"]+\.(?:js|css))"/g,
            (match: string, fn: string) => {
              if (fn.includes(QUERY_NAME)) return match;
              return `"assets/${fn}?${QUERY_NAME}=${GATEWAY_PORT}"`;
            }
          );
          if (newCode !== code) {
            fs.writeFileSync(filePath, newCode, 'utf-8');
            lines.push(`  >>> Módosítva: ${fileName} (assets hivatkozások query-vel ellátva)`);
          } else {
            lines.push(`  >>> ${fileName}: nem volt módosítandó assets hivatkozás`);
          }
        }
        fs.appendFileSync('/tmp/vite-gateway-debug.log', lines.join('\n') + '\n');
      } catch (e) {
        try { fs.appendFileSync('/tmp/vite-gateway-debug.log', 'HIBA: ' + e + '\n'); } catch {}
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  return {
    // A `base` üres string, hogy a Vite root-relatív URL-eket generáljon.
    // (A Vite alapértelmezett base-je is '/', de explicitbe tesszük.)
    base: '/',

    server: {
      port: 3000,
      host: '0.0.0.0',
      allowedHosts: true,
      hmr: false,
      watch: {
        usePolling: false,
        interval: 0,
        binary: false,
      },
      ws: false,
      cors: true,
    },

    plugins: [react(), gatewayProxyPlugin()],

    define: {
      'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY)
    },

    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      }
    },

    build: {
      target: 'es2022',
      chunkSizeWarningLimit: 1500,
      outDir: 'dist',
      rollupOptions: {
        output: {
          manualChunks: {
            'react-vendor': ['react', 'react-dom'],
            'doc-vendor': ['docx', 'mammoth', 'jszip'],
            'media-vendor': ['html2canvas', 'lamejs'],
          },
        },
      },
    },

    optimizeDeps: {
      include: ['react', 'react-dom', '@google/genai'],
    },
  };
});



================================================================================
ÚJRAÉPÍTÉSI INSTRUKCIÓK
================================================================================
1. cd /home/z/my-project/storyalive && bun install
2. cd /home/z/my-project/storyalive && bun run build
3. cd /home/z/my-project && bun install
4. python3 /home/z/my-project/start-servers.py restart

================================================================================
EXPORT VÉGE