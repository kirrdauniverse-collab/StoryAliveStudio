// Reverse proxy: 3000 → 3010
// Ez azért kell, mert a Caddy gateway a 3000-es portra van konfigurálva,
// de a felhasználó kérésére az app a 3010-es porton fut.
// Ez a proxy átirányítja a forgalmat a 3000-es portról a 3010-es portra.

import express from "express";
import { createProxyMiddleware } from "http-proxy-middleware";

const app = express();
const PORT = 3000;
const TARGET = "http://localhost:3010";

app.use(
  "/",
  createProxyMiddleware({
    target: TARGET,
    changeOrigin: true,
    ws: true,
  })
);

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Reverse proxy: http://localhost:${PORT} → ${TARGET}`);
});
