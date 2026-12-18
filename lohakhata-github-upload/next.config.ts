import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Service-role keys are read only on the server; never expose them to the client bundle.
  env: {},
  experimental: {
    // Backstop for the browser-side photo shrinking in ActionForm. Attachments are capped at 15 MB on the server.
    serverActions: { bodySizeLimit: "16mb" },
  },
};

export default nextConfig;
