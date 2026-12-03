import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The SQL Server driver must stay a plain Node dependency, not bundled.
  serverExternalPackages: ["mssql", "tedious"],
  poweredByHeader: false,
  experimental: {
    // Allow attachments up to 15 MB through the upload route.
    serverActions: { bodySizeLimit: "15mb" },
  },
};

export default nextConfig;
