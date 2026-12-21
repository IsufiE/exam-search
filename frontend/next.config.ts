import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  // Allow for multipart overhead and local OCR on scanned lecture decks.
  experimental: { proxyClientMaxBodySize: "51mb", proxyTimeout: 600_000 },
  async rewrites() {
    const backend = (
      process.env.API_URL ||
      process.env.NEXT_PUBLIC_API_URL ||
      "http://127.0.0.1:8000"
    ).replace(/\/+$/, "");

    return [
      "/notes/:path*",
      "/papers",
      "/papers/:id",
      "/papers/:id/file",
      "/papers/:id/download",
      "/papers/:id/questions",
      "/search",
      "/trends/:module",
      "/repeated-questions/:module",
    ].map((path) => ({
      source: `/api${path}`,
      destination: `${backend}${path}`,
    }));
  },
};

export default nextConfig;
