import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Service-role keys are read only on the server; never expose them to the client bundle.
  env: {},
};

export default nextConfig;
