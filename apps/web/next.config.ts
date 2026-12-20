import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@conflux/core"],
  serverExternalPackages: ["@prisma/client", "bcryptjs"],
  experimental: { serverActions: { bodySizeLimit: "5mb" } },
};

export default nextConfig;
