"use client";

import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import { VideoPipProvider, useVideoPip } from "./VideoPipContext";

const PersistentVideoPlayer = dynamic(
  () => import("./PersistentVideoPlayer").then((m) => m.PersistentVideoPlayer),
  { ssr: false }
);

function ActivePlayerOverlay() {
  const player = useVideoPip();
  if (!player?.lecture) return null;
  return <PersistentVideoPlayer />;
}

/**
 * Root-level persistent video player host mounted in `src/app/layout.tsx`.
 * Keeps ONE `<video>` + `HLS.js` instance alive as it glides smoothly between the
 * inline cinema frame and the draggable corner Picture-in-Picture across every route.
 */
export function GlobalPipHost({ children }: { children: ReactNode }) {
  return (
    <VideoPipProvider>
      {children}
      <ActivePlayerOverlay />
    </VideoPipProvider>
  );
}
