import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep existing local dev/next start workflows; Docker builds standalone.
  ...(process.env.LEDGERLY_STANDALONE === "1" ? { output: "standalone" as const } : {}),
  allowedDevOrigins: ["127.0.0.1", "localhost"],
};

export default nextConfig;
