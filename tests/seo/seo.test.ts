import { describe, expect, it } from "vitest";
import sitemap from "@/app/sitemap";
import robots from "@/app/robots";
import manifest from "@/app/manifest";
import {
  DEFAULT_DESCRIPTION,
  DEFAULT_TITLE,
  SITE_URL,
  createPageMetadata,
  getAboutPageJsonLd,
  getContactPageJsonLd,
  getHomePageJsonLd,
  getOrganizationSchema,
  serializeJsonLd,
} from "@/lib/seo/config";

describe("Technical SEO configuration", () => {
  it("generates a valid XML sitemap with unique public routes and excludes auth/private routes", () => {
    const entries = sitemap();
    const urls = entries.map((e) => e.url);

    // No duplicates
    expect(new Set(urls).size).toBe(urls.length);

    // Required public content & policy pages included
    expect(urls).toContain(SITE_URL);
    expect(urls).toContain(`${SITE_URL}/about`);
    expect(urls).toContain(`${SITE_URL}/contact`);
    expect(urls).toContain(`${SITE_URL}/terms`);
    expect(urls).toContain(`${SITE_URL}/privacy`);
    expect(urls).toContain(`${SITE_URL}/refund-policy`);
    expect(urls).toContain(`${SITE_URL}/shipping-delivery`);
    expect(urls).toContain(`${SITE_URL}/academic-disclaimer`);
    expect(urls).toContain(`${SITE_URL}/copyright-policy`);
    expect(urls).toContain(`${SITE_URL}/fair-usage`);

    // Auth & private routes strictly excluded from sitemap
    for (const url of urls) {
      expect(url).not.toMatch(/\/sign-in(\/|$)/);
      expect(url).not.toMatch(/\/sign-up(\/|$)/);
      expect(url).not.toMatch(/\/app(\/|$)/);
      expect(url).not.toMatch(/\/api(\/|$)/);
      expect(url).not.toMatch(/\/onboarding(\/|$)/);
      expect(url).not.toMatch(/\/reset-password(\/|$)/);
      expect(url).not.toMatch(/\/auth(\/|$)/);
    }

    // Homepage has highest priority
    const home = entries.find((e) => e.url === SITE_URL);
    expect(home?.priority).toBe(1.0);
  });

  it("generates robots.txt disallowing private paths while allowing /reset-password so noindex is readable", () => {
    const config = robots();
    expect(config.sitemap).toBe(`${SITE_URL}/sitemap.xml`);
    expect(config.host).toBe(SITE_URL);

    const rules = Array.isArray(config.rules) ? config.rules : [config.rules];
    const wildcardRule = rules.find((r) => r.userAgent === "*");
    expect(wildcardRule).toBeDefined();
    expect(wildcardRule?.allow).toBe("/");

    const disallow = Array.isArray(wildcardRule?.disallow)
      ? wildcardRule.disallow
      : [wildcardRule?.disallow];
    expect(disallow).toContain("/app/");
    expect(disallow).toContain("/api/");
    expect(disallow).toContain("/auth/");
    expect(disallow).toContain("/onboarding");
    expect(disallow).not.toContain("/reset-password");
  });

  it("generates a valid web app manifest", () => {
    const data = manifest();
    expect(data.name).toContain("Qoncepto");
    expect(data.short_name).toBe("Qoncepto");
    expect(data.start_url).toBe("/");
    expect(data.icons?.length).toBeGreaterThan(0);
  });

  it("creates canonical, OpenGraph, and Twitter metadata without duplicating brand suffix", () => {
    const meta = createPageMetadata({
      title: "About Us",
      description: "About Qoncepto",
      path: "/about",
    });

    expect(meta.title).toBe("About Us");
    expect(meta.alternates?.canonical).toBe("/about");
    expect(meta.openGraph?.title).toBe("About Us | Qoncepto");
    expect(meta.twitter?.title).toBe("About Us | Qoncepto");
    expect(meta.robots).toBeUndefined();

    const privateMeta = createPageMetadata({
      title: "Reset Password",
      description: "Recover account",
      path: "/reset-password",
      noIndex: true,
    });
    expect(privateMeta.robots).toMatchObject({ index: false, follow: false });

    const homeMeta = createPageMetadata({
      title: DEFAULT_TITLE,
      description: DEFAULT_DESCRIPTION,
      path: "/",
      absoluteTitle: true,
    });
    expect(homeMeta.title).toEqual({ absolute: DEFAULT_TITLE });
  });

  it("produces factual, XSS-safe JSON-LD structured data for Home, About, and Contact", () => {
    const homeLd = getHomePageJsonLd();
    const aboutLd = getAboutPageJsonLd();
    const contactLd = getContactPageJsonLd();
    const org = getOrganizationSchema();

    expect(homeLd["@context"]).toBe("https://schema.org");
    expect(Array.isArray(homeLd["@graph"])).toBe(true);
    expect(aboutLd["@type"]).toBe("AboutPage");
    expect(contactLd["@type"]).toBe("ContactPage");

    // Verify factual telephone formatting (no internal spaces) & English-only language
    expect(org.telephone).toBe("+91-8709287648");
    const contactPoints = org.contactPoint as Array<Record<string, unknown>>;
    expect(contactPoints[0]?.telephone).toBe("+91-8709287648");
    expect(contactPoints[0]?.availableLanguage).toEqual(["English"]);

    const serialized = serializeJsonLd({ test: "</script><script>alert(1)" });
    expect(serialized).not.toContain("<");
    expect(serialized).toContain("\\u003c");
    expect(JSON.parse(serialized)).toEqual({
      test: "</script><script>alert(1)",
    });
  });
});
