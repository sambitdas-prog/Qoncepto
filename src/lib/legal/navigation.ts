export type LegalDocKey =
  | "terms"
  | "privacy"
  | "refund-policy"
  | "shipping-delivery"
  | "academic-disclaimer"
  | "copyright-policy"
  | "fair-usage"
  | "about"
  | "contact";

export interface PolicyNavItem {
  key: LegalDocKey;
  label: string;
  shortLabel: string;
  href: string;
  description: string;
}

export interface PolicyBranch {
  id: "legal" | "safety" | "company";
  label: string;
  items: PolicyNavItem[];
}

export const PLATFORM_INFO = {
  name: "Qoncepto",
  tagline: "Syllabus To Mastery",
  domain: "qoncepto.com",
  url: "https://qoncepto.com",
  lastUpdated: "November, 2026",
  phoneDisplay: "+91-87092 87648",
  phoneHref: "tel:+918709287648",
  operatingHours: "Monday – Saturday | 10:00 AM – 7:00 PM IST",
  averageResponseTime: "Within 2 to 6 business hours",
  address: {
    street: "49/1, Circular Garden Reach Road, P.O. Khidderpore, Circus Avenue",
    line1: "49/1, Circular Garden Reach Road,",
    line2: "P.O. Khidderpore, Circus Avenue,",
    city: "Kolkata",
    state: "West Bengal",
    pinCode: "700023",
    country: "India",
    full: "49/1, Circular Garden Reach Road, P.O. Khidderpore, Circus Avenue, Kolkata, West Bengal – 700023, India",
  },
  emails: {
    support: "support@qoncepto.com",
    privacy: "privacy@qoncepto.com",
    terms: "terms@qoncepto.com",
    legal: "legal@qoncepto.com",
    grievance: "grievance@qoncepto.com",
  },
} as const;

export const POLICY_BRANCHES: PolicyBranch[] = [
  {
    id: "legal",
    label: "Legal & Compliance",
    items: [
      {
        key: "terms",
        label: "Terms & Conditions",
        shortLabel: "Terms & Conditions",
        href: "/terms",
        description: "Platform usage guidelines, licensing & user rules",
      },
      {
        key: "privacy",
        label: "Student Privacy Policy",
        shortLabel: "Student Privacy",
        href: "/privacy",
        description: "Data stewardship, security & payment privacy",
      },
      {
        key: "refund-policy",
        label: "Refund & Cancellation Policy",
        shortLabel: "Refund & Cancellation",
        href: "/refund-policy",
        description: "Strict no-refund rules & batch replacement",
      },
      {
        key: "shipping-delivery",
        label: "Shipping & Delivery Policy",
        shortLabel: "Shipping & Delivery",
        href: "/shipping-delivery",
        description: "Instant digital access & delivery support",
      },
    ],
  },
  {
    id: "safety",
    label: "Safety & Integrity",
    items: [
      {
        key: "academic-disclaimer",
        label: "Academic Disclaimer",
        shortLabel: "Academic Disclaimer",
        href: "/academic-disclaimer",
        description: "Non-affiliation notice & academic score scope",
      },
      {
        key: "copyright-policy",
        label: "Copyright & IP Policy",
        shortLabel: "Copyright & IP",
        href: "/copyright-policy",
        description: "Content ownership, watermarking & enforcement",
      },
      {
        key: "fair-usage",
        label: "Fair Usage Policy",
        shortLabel: "Fair Usage",
        href: "/fair-usage",
        description: "Single-user license, sessions & anti-piracy",
      },
    ],
  },
  {
    id: "company",
    label: "Company & Support",
    items: [
      {
        key: "about",
        label: "About Us",
        shortLabel: "About Us",
        href: "/about",
        description: "Qoncepto mission, architecture & curriculum story",
      },
      {
        key: "contact",
        label: "Contact Us & Grievance Redressal",
        shortLabel: "Contact & Grievance",
        href: "/contact",
        description: "Student helpline, address & grievance officer",
      },
    ],
  },
];
