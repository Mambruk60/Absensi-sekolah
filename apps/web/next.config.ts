import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Output mandiri untuk image container (GHCR) dan deployment Node.js.
  output: "standalone",
  poweredByHeader: false,
  // Webapp ini adalah panel admin client-side (data via Supabase di browser),
  // jadi PPR/cache components tidak memberi manfaat - dimatikan agar tidak
  // menimbulkan peringatan validasi "instant navigation".
  cacheComponents: false,
  partialPrefetching: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
