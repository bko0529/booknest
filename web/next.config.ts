import type { NextConfig } from "next";

const backendUrl = process.env.BACKEND_URL ?? "http://localhost:4000";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  experimental: {
    // Express로 전달할 수 있는 요청 크기. 기본값 10MB로는 4MB 상품 사진 5장을 한 번에 보낼 수 없다.
    proxyClientMaxBodySize: "21mb",
  },
  // 브라우저가 보낸 /api 요청을 Express 서버로 전달한다.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${backendUrl}/api/:path*` }];
  },
};

export default nextConfig;
