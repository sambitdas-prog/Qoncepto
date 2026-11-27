import type { Metadata } from "next";
import { PLATFORM_INFO } from "@/lib/legal/navigation";

export const SITE_URL = PLATFORM_INFO.url;
export const SITE_NAME = PLATFORM_INFO.name;
export const SITE_TAGLINE = PLATFORM_INFO.tagline;

export const DEFAULT_TITLE =
  "Qoncepto — Syllabus To Mastery | University Engineering Study Workspace";
export const TITLE_TEMPLATE = "%s | Qoncepto";

export const DEFAULT_DESCRIPTION =
  "An academic platform uniting official university syllabus blueprints (MAKAUT, WBSCTE, AICTE), verified step-by-step mathematical derivations, and past exam question archives into one structured workspace.";

export const DEFAULT_KEYWORDS: string[] = [
  "Qoncepto",
  "MAKAUT syllabus",
  "MAKAUT notes",
  "MAKAUT B.Tech study material",
  "WBSCTE syllabus",
  "AICTE engineering curriculum",
  "engineering semester notes",
  "B.Tech first year notes",
  "BS-PH101 Physics notes",
  "BS-M101 Mathematics derivations",
  "ES-EE101 Basic Electrical Engineering",
  "ES-CS101 Programming for Problem Solving",
  "engineering previous year questions",
  "university exam preparation India",
];

export const OG_IMAGE = {
  url: "/og-image.png",
  width: 1200,
  height: 630,
  alt: "Qoncepto — Syllabus To Mastery. University Engineering Curriculum & Exam Workspace.",
} as const;

export const NO_INDEX_ROBOTS: Metadata["robots"] = {
  index: false,
  follow: false,
  googleBot: {
    index: false,
    follow: false,
    noimageindex: true,
  },
};

export interface PageMetadataOptions {
  title: string;
  description: string;
  path: string;
  noIndex?: boolean;
  absoluteTitle?: boolean;
  keywords?: string[];
}

export function createPageMetadata({
  title,
  description,
  path,
  noIndex = false,
  absoluteTitle = false,
  keywords,
}: PageMetadataOptions): Metadata {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const fullTitle = absoluteTitle ? title : `${title} | ${SITE_NAME}`;

  return {
    title: absoluteTitle ? { absolute: title } : title,
    description,
    ...(keywords ? { keywords } : {}),
    alternates: {
      canonical: normalizedPath,
    },
    openGraph: {
      title: fullTitle,
      description,
      url: normalizedPath,
      siteName: SITE_NAME,
      locale: "en_IN",
      type: "website",
      images: [
        {
          url: OG_IMAGE.url,
          width: OG_IMAGE.width,
          height: OG_IMAGE.height,
          alt: OG_IMAGE.alt,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description,
      images: [OG_IMAGE.url],
    },
    ...(noIndex ? { robots: NO_INDEX_ROBOTS } : {}),
  };
}

/**
 * Safely serializes JSON-LD payloads for embedding inside `<script type="application/ld+json">`.
 * Escapes `<` to prevent `</script>` breakout injection per Next.js JSON-LD guidance.
 */
export function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

const ORG_ID = `${SITE_URL}/#organization`;
const WEBSITE_ID = `${SITE_URL}/#website`;
const FORMATTED_TELEPHONE = PLATFORM_INFO.phoneDisplay.replace(/\s+/g, "");

export function getOrganizationSchema(): Record<string, unknown> {
  return {
    "@type": "EducationalOrganization",
    "@id": ORG_ID,
    name: SITE_NAME,
    alternateName: `${SITE_NAME} — ${SITE_TAGLINE}`,
    url: SITE_URL,
    logo: {
      "@type": "ImageObject",
      url: `${SITE_URL}/logo.png`,
    },
    image: `${SITE_URL}${OG_IMAGE.url}`,
    description: DEFAULT_DESCRIPTION,
    email: PLATFORM_INFO.emails.support,
    telephone: FORMATTED_TELEPHONE,
    address: {
      "@type": "PostalAddress",
      streetAddress: PLATFORM_INFO.address.street,
      addressLocality: PLATFORM_INFO.address.city,
      addressRegion: PLATFORM_INFO.address.state,
      postalCode: PLATFORM_INFO.address.pinCode,
      addressCountry: "IN",
    },
    areaServed: {
      "@type": "Country",
      name: "India",
    },
    contactPoint: [
      {
        "@type": "ContactPoint",
        contactType: "customer support",
        email: PLATFORM_INFO.emails.support,
        telephone: FORMATTED_TELEPHONE,
        areaServed: "IN",
        availableLanguage: ["English"],
      },
      {
        "@type": "ContactPoint",
        contactType: "grievance redressal",
        email: PLATFORM_INFO.emails.grievance,
        areaServed: "IN",
        availableLanguage: ["English"],
      },
    ],
  };
}

export function getHomePageJsonLd(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@graph": [
      getOrganizationSchema(),
      {
        "@type": "WebSite",
        "@id": WEBSITE_ID,
        url: SITE_URL,
        name: SITE_NAME,
        description: DEFAULT_DESCRIPTION,
        inLanguage: "en-IN",
        publisher: {
          "@id": ORG_ID,
        },
      },
      {
        "@type": "WebPage",
        "@id": `${SITE_URL}/#webpage`,
        url: SITE_URL,
        name: DEFAULT_TITLE,
        description: DEFAULT_DESCRIPTION,
        isPartOf: {
          "@id": WEBSITE_ID,
        },
        about: {
          "@id": ORG_ID,
        },
        inLanguage: "en-IN",
      },
    ],
  };
}

export function getAboutPageJsonLd(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "AboutPage",
    "@id": `${SITE_URL}/about#webpage`,
    url: `${SITE_URL}/about`,
    name: `About Us | ${SITE_NAME}`,
    description:
      "Discover Qoncepto — Syllabus To Mastery. Learn how our independent academic workspace organizes university syllabus blueprints, verified derivations, and exam prep.",
    inLanguage: "en-IN",
    isPartOf: {
      "@id": WEBSITE_ID,
    },
    mainEntity: getOrganizationSchema(),
  };
}

export function getContactPageJsonLd(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "ContactPage",
    "@id": `${SITE_URL}/contact#webpage`,
    url: `${SITE_URL}/contact`,
    name: `Contact Us & Grievance Redressal | ${SITE_NAME}`,
    description:
      "Reach Qoncepto student support, view registered operating details, or escalate issues to our Grievance & Compliance Officer under the IT Act, 2000 and Consumer Protection (E-Commerce) Rules, 2020.",
    inLanguage: "en-IN",
    isPartOf: {
      "@id": WEBSITE_ID,
    },
    mainEntity: getOrganizationSchema(),
  };
}
