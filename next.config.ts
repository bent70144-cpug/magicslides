import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Allow the sandbox preview proxy domains to load /_next/* assets during dev.
  // Without this, Next 16 rejects cross-origin dev requests from preview-*.space-z.ai
  // and assets/HMR fail (502s seen in the browser).
  allowedDevOrigins: ["*.space-z.ai"],
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
};

export default nextConfig;
