import type { MetadataRoute } from "next";
import { PLATFORM_INFO, POLICY_BRANCHES } from "@/lib/legal/navigation";

const SITE_URL = PLATFORM_INFO.url;
const LEGAL_LAST_MODIFIED = new Date("2026-11-01T00:00:00.000Z");

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();

  const coreRoutes: MetadataRoute.Sitemap = [
    {
      url: SITE_URL,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 1.0,
    },
    {
      url: `${SITE_URL}/about`,
      lastModified: LEGAL_LAST_MODIFIED,
      changeFrequency: "monthly",
      priority: 0.85,
    },
    {
      url: `${SITE_URL}/contact`,
      lastModified: LEGAL_LAST_MODIFIED,
      changeFrequency: "monthly",
      priority: 0.8,
    },
  ];

  // Include all legal & compliance policy routes while avoiding duplicates with coreRoutes
  const corePaths = new Set(["/", "/about", "/contact"]);
  const legalRoutes: MetadataRoute.Sitemap = POLICY_BRANCHES.flatMap((branch) =>
    branch.items
      .filter((item) => !corePaths.has(item.href))
      .map((item) => ({
        url: `${SITE_URL}${item.href}`,
        lastModified: LEGAL_LAST_MODIFIED,
        changeFrequency: "monthly" as const,
        priority: 0.5,
      }))
  );

  // Future dynamic public course / syllabus routes can be appended here
  return [...coreRoutes, ...legalRoutes];
}
