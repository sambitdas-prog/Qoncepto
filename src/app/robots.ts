import type { MetadataRoute } from "next";
import { PLATFORM_INFO } from "@/lib/legal/navigation";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/app/", "/api/", "/auth/", "/onboarding"],
      },
    ],
    sitemap: `${PLATFORM_INFO.url}/sitemap.xml`,
    host: PLATFORM_INFO.url,
  };
}
