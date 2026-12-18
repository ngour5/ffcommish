import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    viewTransition: true,
    // Pasted ESPN seasons (app/actions/espn-link.ts) are trimmed in the
    // browser to a few hundred KB each, but one paste of several old seasons
    // can pass the 1 MB default.
    serverActions: { bodySizeLimit: '4mb' },
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
    ],
  },
};

export default nextConfig;
