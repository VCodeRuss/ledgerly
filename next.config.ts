import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep existing local dev/next start workflows; Docker builds standalone.
  ...(process.env.LEDGERLY_STANDALONE === "1" ? { output: "standalone" as const } : {}),
  // Ledgerly uses no Next.js image optimization; do not distribute its native runtime.
  images: { unoptimized: true },
  allowedDevOrigins: ["127.0.0.1", "localhost"],
};

export default nextConfig;
