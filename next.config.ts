import path from "path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.join(process.cwd()),
  // lib/store.ts reads these at runtime, so bundle them with every server route.
  outputFileTracingIncludes: {
    "/**": ["./data/*.json"],
  },
  devIndicators: false,
  async headers() {
    return [
      {
        source: "/maplibre-gl-worker.mjs",
        headers: [{ key: "Content-Type", value: "text/javascript; charset=utf-8" }],
      },
    ]
  },
};

export default nextConfig;
