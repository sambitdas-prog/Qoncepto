---
trigger: always_on
description: "Strict design system, library enforcement, and anti-AI-slop rules for Qoncepto's student landing page (qoncepto.com)."
---

# Qoncepto Landing Page — Design System & Engineering Rules

## 1. Core Aesthetic & Anti-Slop Guardrails (STRICTLY ENFORCED)
- **Visual Direction:** Light-first, airy, playful bento-style EdTech interface harmonized with Qoncepto Studio (`#FAF8FF` canvas, `#5B4DFF` electric indigo).
- **BANNED PATTERNS (NEVER USE):**
  - Dark mode backgrounds, black/purple neon gradients, or glowing cyberpunk borders.
  - Generic `Inter`, `Roboto`, or `Arial` fonts.
  - Generic 3-column symmetric feature cards with centered icons and lorem-ipsum text.
  - Stock photos of students with laptops or fake placeholder charts.
  - Static screenshots where an interactive mini-UI component should exist.
- **MANDATORY PATTERNS:**
  - Build real, interactive mini-UI product previews inside hero and feature cards (live syllabus progress bars, clickable MAKAUT subject chips like `BS-PH101`, interactive video player previews, and filterable study-plan toggles).
  - Use asymmetrical bento grids, tilted floating badge pills, and tactile spring animations.

---

## 2. Enforced Library Stack
You MUST use only these libraries—do not introduce competing animation, icon, or carousel packages:
- **Framework:** Next.js (App Router) + TypeScript + Tailwind CSS v4.
- **UI Primitives:** `shadcn/ui` (customized with Qoncepto tokens—override default grays with `#FAF8FF` and `#E2E8F0`).
- **Animations & Physics:** `motion/react` (Framer Motion). Use spring physics (`type: "spring", stiffness: 300, damping: 25`), `layoutId` for active pill/tab transitions, and `whileInView` viewport reveals (`once: true, amount: 0.2`).
- **Smooth Scrolling:** `lenis` initialized cleanly in a client wrapper (`<SmoothScroll>`), respecting `prefers-reduced-motion`.
- **Icons:** `lucide-react` for crisp UI controls + `@iconify/react` (`solar:*` duotone/bold-duotone icon set) for rounded, friendly feature badges.
- **Carousels & Decks:** `embla-carousel-react` combined with `motion/react` for interactive tilted card stacks.

---

## 3. Color Tokens (Qoncepto Brand + Landing Accents)
Configure these exact CSS variables in `globals.css` and map them to Tailwind:

### Base & Brand Tokens (Harmonized with Qoncepto Studio)
- `--surface`: `#FAF8FF` (Primary page canvas — soft violet-tinted off-white)
- `--surface-elevated`: `#FFFFFF` (Cards, floating widgets, navbar, modals)
- `--surface-subtle`: `#F8FAFC` (Secondary panels, pill tracks, input backgrounds)
- `--outline`: `#E2E8F0` (`1px solid` hairline dividers and card borders)
- `--ink-primary`: `#171B2A` (Headings, high-contrast labels, primary buttons in dark pill variants)
- `--ink-muted`: `#64748B` (Subtitles, metadata, secondary copy)
- `--primary`: `#5B4DFF` (Electric indigo — primary CTAs, active tabs, progress fills)
- `--primary-hover`: `#4636E3` (Button hover state)
- `--primary-tint`: `#EEF2FF` (Soft indigo badge fills and active pill backgrounds)

### Landing Page Playful Accent Tokens (For Bento Highlights & Badges)
- `--accent-lime`: `#D9F99D` / `--on-accent-lime`: `#1A2E05` (Highlight pills, "Free Mock Test" tags, streak badges)
- `--accent-pink`: `#FBCFE8` / `--on-accent-pink`: `#500724` (Floating student review badges, discount callouts)
- `--accent-lavender`: `#E0E7FF` (Stacked card back-layers and soft geometric shapes)

### Semantic Status Tokens (Live UI Previews Only)
- `--success`: `#10B981` / `--success-tint`: `#ECFDF5` (Completed units, "Syllabus Mapped" badges)
- `--warning`: `#F59E0B` / `--warning-tint`: `#FFFBEB` (PYQ high-weightage tags)

---

## 4. Typography Rules (`next/font/google`)
Load both fonts in `app/layout.tsx` and attach to CSS variables `--font-jakarta` and `--font-mono`:
- **Display & UI (`Plus Jakarta Sans`, weights `400, 500, 600, 700, 800`):**
  - Hero Headline: `48px–64px`, `font-extrabold` (`800`), `tracking-[-0.03em]`, `leading-[1.08]`, color `#171B2A`.
  - Section Headline: `32px–40px`, `font-bold` (`700`), `tracking-[-0.02em]`, `leading-[1.15]`.
  - Card Title: `18px–20px`, `font-semibold` (`600`), `tracking-[-0.015em]`.
  - Body Copy: `15px–16px`, `font-normal` (`400`), `leading-[1.6]`, color `#64748B`.
- **Technical & Academic Metadata (`JetBrains Mono`, weights `500, 600`):**
  - MUST use `JetBrains Mono` with `tabular-nums` for all MAKAUT subject codes (`BS-PH101`, `ES-CS201`), semester tags (`SEM-03`), page references (`p. 07`), video durations (`14:22`), and pricing figures (`₹299`).

---

## 5. Geometry, Elevation & Layout
- **Container:** `max-w-7xl mx-auto px-6 md:px-8`.
- **Border Radius:**
  - Outer Bento Cards & Ticket Containers: `rounded-[24px]` (`24px`)
  - Inner UI Widgets & Modals: `rounded-[16px]` (`16px`)
  - Buttons & Inputs: `rounded-[12px]` or `rounded-full` (for primary pill CTAs)
  - Status Chips & Subject Tags: `rounded-full` (`9999px`)
- **Borders & Shadows:**
  - Always pair elevated `#FFFFFF` cards with `border border-[#E2E8F0]`.
  - Shadow: `shadow-[0_4px_24px_-4px_rgba(15,23,42,0.06)]` (never harsh black drop-shadows).
  - Sticky Navbar: `bg-[#FAF8FF]/80 backdrop-blur-md border-b border-[#E2E8F0]/80`.

---

## 6. Signature Section Blueprints
When asked to build landing page sections, follow these structural patterns:
1. **Hero Section:** Asymmetric 2-column split. Left: Pill badge (`#EEF2FF` + `#5B4DFF`), bold `Plus Jakarta Sans` headline, concise MAKAUT value prop, and pill CTA button with a circular trailing arrow badge. Right: Floating interactive Qoncepto lesson preview card with tilted floating student-rating pills (`rotate-[-3deg]` and `rotate-[3deg]`).
2. **Interactive Advantages Deck:** 3-layer stacked card deck where back cards peek out at `rotate-[-4deg]` and `rotate-[3deg]` in `#E0E7FF` and `#FBCFE8`, controlled by spring-animated circular `Prev` / `Next` buttons.
3. **Pricing / Semester Pass Section:** Interactive `layoutId` spring-animated pill toggle (e.g., `Single Subject` vs `All-Access Semester Pass`) above 3 clean cards with `#5B4DFF` highlight border on the recommended plan.
4. **Live Workshop / Marathon Ticket Card:** Horizontal bento card featuring CSS radial-gradient circular cutouts (`24px` notches) on the top and bottom edges aligned with a vertical dashed divider (`border-dashed border-[#E2E8F0]`), mimicking a perforated event pass.
