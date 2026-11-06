import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
  // HIBA JAVÍTÁS (2026-10-21): A böngésző dynamic import kérései (amelyek
  // a böngésző belső modul loader-ével jönnek) NEM tartalmazzák a
  // XTransformPort query-t, így a Caddy gateway a 3000-es portra (Next.js)
  // forwardolja, ami 404-et ad. A rewrites opció a /assets/* útvonalat a
  // Story Alive szerverre (3001) forwardolja, így a dynamic import kérések
  // is sikeresek lesznek.
  async rewrites() {
    return [
      {
        source: "/assets/:path*",
        destination: "http://localhost:3001/assets/:path*",
      },
    ];
  },
};

export default nextConfig;
