"use client";

import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import { VideoPipProvider, useVideoPip } from "./VideoPipContext";

const FloatingPipPlayer = dynamic(
  () => import("./FloatingPipPlayer").then((m) => m.FloatingPipPlayer),
  { ssr: false }
);

function ActivePipOverlay() {
  const pip = useVideoPip();
  if (!pip?.session) return null;
  return <FloatingPipPlayer />;
}

/**
 * Root-level Picture-in-Picture host mounted in `src/app/layout.tsx`.
 * Keeps the floating video playing smoothly across EVERY route in the app
 * while lazy-loading `hls.js` only when PiP is actually active.
 */
export function GlobalPipHost({ children }: { children: ReactNode }) {
  return (
    <VideoPipProvider>
      {children}
      <ActivePipOverlay />
    </VideoPipProvider>
  );
}
