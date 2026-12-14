import type { Metadata } from "next";
import {
  DEFAULT_DESCRIPTION,
  DEFAULT_TITLE,
  createPageMetadata,
  getHomePageJsonLd,
  serializeJsonLd,
} from "@/lib/seo/config";
import { PageTransition } from "@/components/ui/ViewTransitions";
import { SmoothScroll } from "@/components/marketing/SmoothScroll";
import { LandingNavbar } from "@/components/marketing/LandingNavbar";
import { LandingHero } from "@/components/marketing/LandingHero";
import { StorytellingSection } from "@/components/marketing/StorytellingSection";
import { InteractiveBentoSection } from "@/components/marketing/InteractiveBentoSection";
import { AdvantagesDeckSection } from "@/components/marketing/AdvantagesDeckSection";
import { FaqSection } from "@/components/marketing/FaqSection";
import { MarathonTicketSection } from "@/components/marketing/MarathonTicketSection";
import { LandingFooter } from "@/components/marketing/LandingFooter";

export const metadata: Metadata = createPageMetadata({
  title: DEFAULT_TITLE,
  description: DEFAULT_DESCRIPTION,
  path: "/",
  absoluteTitle: true,
});

export default function HomePage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(getHomePageJsonLd()),
        }}
      />
      <PageTransition>
        <SmoothScroll>
          <div className="min-h-screen bg-[#FAF8FF] text-[#171B2A] font-sans selection:bg-[#5B4DFF] selection:text-white">
            <LandingNavbar />
            <main>
              <LandingHero />
              <StorytellingSection />
              <InteractiveBentoSection />
              <AdvantagesDeckSection />
              <FaqSection />
              <MarathonTicketSection />
            </main>
            <LandingFooter />
          </div>
        </SmoothScroll>
      </PageTransition>
    </>
  );
}
