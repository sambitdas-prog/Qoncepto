"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import Hls from "hls.js";
import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  FastForward,
  Gauge,
  GripHorizontal,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  PictureInPicture2,
  Play,
  PlayCircle,
  RectangleHorizontal,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Settings,
  SkipForward,
  SlidersHorizontal,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { issueTopicDrmTicket } from "@/app/app/subjects/[subjectId]/notes/actions";
import {
  clearVideoResumeTime,
  readVideoResumeTime,
  saveVideoResumeTime,
  useAppPreferences,
} from "@/lib/settings/preferences";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { useVideoPip } from "./VideoPipContext";

const SKIP_SECONDS = 5;
const PLAYBACK_SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;
const EDGE_MARGIN = 16;
const TOP_SAFE_MARGIN = EDGE_MARGIN;
const MIN_PIP_WIDTH = 260;
const MAX_PIP_WIDTH = 720;
const GLIDE_MS = 320;
const GLIDE_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";

type ResizeEdge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

interface BoxRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

function formatVideoTime(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return "0:00";
  const safe = Math.floor(totalSeconds);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function getDefaultPipWidth(viewportW: number): number {
  const ideal = viewportW < 640 ? Math.min(312, viewportW - 24) : 400;
  return Math.max(
    MIN_PIP_WIDTH,
    Math.min(ideal, viewportW - EDGE_MARGIN * 2)
  );
}

function clampPipSize(
  rawWidth: number,
  viewportW: number,
  viewportH: number
): { width: number; height: number } {
  const maxByW = Math.max(
    MIN_PIP_WIDTH,
    Math.min(MAX_PIP_WIDTH, viewportW - EDGE_MARGIN * 2)
  );
  const maxByH = Math.max(
    MIN_PIP_WIDTH,
    Math.floor(((viewportH - TOP_SAFE_MARGIN - EDGE_MARGIN) * 16) / 9)
  );
  const maxAllowed = Math.max(MIN_PIP_WIDTH, Math.min(maxByW, maxByH));
  const width = Math.round(
    Math.min(maxAllowed, Math.max(MIN_PIP_WIDTH, rawWidth))
  );
  return { width, height: Math.round((width * 9) / 16) };
}

function snapRectToNearestBorder(
  rect: BoxRect,
  viewportW: number,
  viewportH: number
): BoxRect {
  const { width, height } = clampPipSize(rect.width, viewportW, viewportH);
  const minX = EDGE_MARGIN;
  const maxX = Math.max(minX, viewportW - width - EDGE_MARGIN);
  const minY = Math.min(
    TOP_SAFE_MARGIN,
    Math.max(EDGE_MARGIN, viewportH - height - EDGE_MARGIN)
  );
  const maxY = Math.max(minY, viewportH - height - EDGE_MARGIN);

  const clampedX = Math.min(maxX, Math.max(minX, rect.x));
  const clampedY = Math.min(maxY, Math.max(minY, rect.y));

  const distLeft = Math.abs(clampedX - minX);
  const distRight = Math.abs(maxX - clampedX);
  const distTop = Math.abs(clampedY - minY);
  const distBottom = Math.abs(maxY - clampedY);
  const minDist = Math.min(distLeft, distRight, distTop, distBottom);
  const cornerMagnet = 56;

  if (minDist === distLeft) {
    const y =
      distTop <= cornerMagnet
        ? minY
        : distBottom <= cornerMagnet
          ? maxY
          : clampedY;
    return { x: minX, y, width, height };
  }
  if (minDist === distRight) {
    const y =
      distTop <= cornerMagnet
        ? minY
        : distBottom <= cornerMagnet
          ? maxY
          : clampedY;
    return { x: maxX, y, width, height };
  }
  if (minDist === distTop) {
    const x =
      distLeft <= cornerMagnet
        ? minX
        : distRight <= cornerMagnet
          ? maxX
          : clampedX;
    return { x, y: minY, width, height };
  }
  const x =
    distLeft <= cornerMagnet
      ? minX
      : distRight <= cornerMagnet
        ? maxX
        : clampedX;
  return { x, y: maxY, width, height };
}

function getDefaultPipRect(): BoxRect {
  if (typeof window === "undefined") {
    return { x: EDGE_MARGIN, y: TOP_SAFE_MARGIN, width: 400, height: 225 };
  }
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = getDefaultPipWidth(vw);
  const height = Math.round((width * 9) / 16);
  return {
    x: Math.max(EDGE_MARGIN, vw - width - EDGE_MARGIN),
    y: Math.max(TOP_SAFE_MARGIN, vh - height - EDGE_MARGIN),
    width,
    height,
  };
}

function SkipBack5Icon({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className}>
      <path
        d="M9.6 10.2A10.2 10.2 0 1 1 6.4 17.5"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <path
        d="M6.4 7.2V11.2H10.4"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <text
        x="16.2"
        y="20.2"
        textAnchor="middle"
        fill="currentColor"
        fontSize="10.5"
        fontWeight="700"
        fontFamily="ui-sans-serif, system-ui, -apple-system, sans-serif"
      >
        5
      </text>
    </svg>
  );
}

function SkipForward5Icon({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className}>
      <path
        d="M22.4 10.2A10.2 10.2 0 1 0 25.6 17.5"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <path
        d="M25.6 7.2V11.2H21.6"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <text
        x="15.8"
        y="20.2"
        textAnchor="middle"
        fill="currentColor"
        fontSize="10.5"
        fontWeight="700"
        fontFamily="ui-sans-serif, system-ui, -apple-system, sans-serif"
      >
        5
      </text>
    </svg>
  );
}

const RESIZE_HANDLES: ReadonlyArray<{ edge: ResizeEdge; cls: string }> = [
  { edge: "n", cls: "top-0 inset-x-3 h-2 cursor-ns-resize" },
  { edge: "s", cls: "bottom-0 inset-x-3 h-2 cursor-ns-resize" },
  { edge: "w", cls: "left-0 inset-y-3 w-2 cursor-ew-resize" },
  { edge: "e", cls: "right-0 inset-y-3 w-2 cursor-ew-resize" },
  { edge: "nw", cls: "top-0 left-0 w-3.5 h-3.5 cursor-nwse-resize" },
  { edge: "ne", cls: "top-0 right-0 w-3.5 h-3.5 cursor-nesw-resize" },
  { edge: "sw", cls: "bottom-0 left-0 w-3.5 h-3.5 cursor-nesw-resize" },
  { edge: "se", cls: "bottom-0 right-0 w-3.5 h-3.5 cursor-nwse-resize" },
];

export function PersistentVideoPlayer() {
  const player = useVideoPip();
  const router = useRouter();
  const pathname = usePathname();

  const lecture = player?.lecture ?? null;
  const mode = player?.mode ?? "inline";
  const dock = player?.dock ?? null;
  const seekRequest = player?.seekRequest ?? null;
  const activeDock =
    lecture && dock && dock.topicId === lecture.topicId ? dock : null;
  const isPip = mode === "pip";

  // Stream & DRM state (only re-runs when `topicId` or `reloadNonce` changes — NEVER on PiP toggle)
  const [videoStreamUrl, setVideoStreamUrl] = useState<string | null>(null);
  const [isVideoHls, setIsVideoHls] = useState(false);
  const [isVideoLoading, setIsVideoLoading] = useState(true);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Chrome & interaction state
  const [controlsVisible, setControlsVisible] = useState(true);
  const [speedMenuOpen, setSpeedMenuOpen] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [hoverPercent, setHoverPercent] = useState<number | null>(null);
  const [skipFeedback, setSkipFeedback] = useState<{
    direction: "back" | "forward";
    seq: number;
  } | null>(null);
  const [watermarkPos, setWatermarkPos] = useState({ top: 18, left: 32 });
  const [watermarkTime, setWatermarkTime] = useState("");

  // HLS quality state (used by mobile settings bottom sheet)
  const [qualityLevels, setQualityLevels] = useState<
    Array<{ index: number; height: number; bitrate: number }>
  >([]);
  const [selectedQuality, setSelectedQuality] = useState<number>(-1);
  const [activeAutoHeight, setActiveAutoHeight] = useState<number | null>(null);

  // Mobile (< 768px + phone landscape fullscreen) state & gestures
  const [isMobilePlayer, setIsMobilePlayer] = useState(false);
  const [isLandscapeViewport, setIsLandscapeViewport] = useState(false);
  const [mobileSettingsOpen, setMobileSettingsOpen] = useState(false);
  const [mobileSettingsView, setMobileSettingsView] = useState<
    "main" | "quality" | "speed"
  >("main");
  const [mobileSeekRipple, setMobileSeekRipple] = useState<{
    side: "left" | "right";
    totalSeconds: number;
    seq: number;
  } | null>(null);
  const [isHoldSpeedActive, setIsHoldSpeedActive] = useState(false);
  const [mobileScrubTime, setMobileScrubTime] = useState<number | null>(null);
  const [mobileScrubPercent, setMobileScrubPercent] = useState<number | null>(
    null
  );

  // Positioning, glide animation, and PiP drag/resize geometry
  const [inlineDocRect, setInlineDocRect] = useState<BoxRect | null>(null);
  const [pipRect, setPipRect] = useState<BoxRect>(() => getDefaultPipRect());
  const [glide, setGlide] = useState<{
    rect: BoxRect;
    animating: boolean;
  } | null>(null);
  const [interactionMode, setInteractionMode] = useState<
    "idle" | "dragging" | "resizing"
  >("idle");

  // Refs
  const frameRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scrubTrackRef = useRef<HTMLDivElement | null>(null);
  const mobileScrubTrackRef = useRef<HTMLDivElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hideControlsTimerRef = useRef<number | null>(null);
  const skipFeedbackTimerRef = useRef<number | null>(null);
  const mobileTapTimerRef = useRef<number | null>(null);
  const mobileRippleTimerRef = useRef<number | null>(null);
  const holdSpeedTimerRef = useRef<number | null>(null);
  const preHoldPlaybackRateRef = useRef<number>(1);
  const holdSpeedTriggeredRef = useRef<boolean>(false);
  const mobilePointerStartRef = useRef<{
    x: number;
    y: number;
    pointerId: number;
    moved: boolean;
  } | null>(null);
  const mobileLastTapRef = useRef<{
    side: "left" | "right" | "center";
    time: number;
  }>({ side: "center", time: 0 });
  const mobileSeekStreakRef = useRef<{
    side: "left" | "right";
    totalSeconds: number;
    lastTime: number;
  } | null>(null);
  const isMobilePlayerRef = useRef<boolean>(false);
  const mobileSettingsOpenRef = useRef<boolean>(false);
  const isScrubbingRef = useRef<boolean>(false);
  const playbackRateRef = useRef<number>(1);
  const mobileScrubTimeRef = useRef<number | null>(null);
  const lastNonZeroVolumeRef = useRef<number>(1);
  const autoPlayAttemptedRef = useRef<string | null>(null);
  const pipRectRef = useRef<BoxRect>(pipRect);
  const prevModeRef = useRef<"inline" | "pip">(mode);
  const lastMeasuredViewportRectRef = useRef<BoxRect | null>(null);
  const dragStateRef = useRef<{
    pointerX: number;
    pointerY: number;
    startRect: BoxRect;
    moved: boolean;
  } | null>(null);
  const resizeStateRef = useRef<{
    edge: ResizeEdge;
    pointerX: number;
    pointerY: number;
    startRect: BoxRect;
  } | null>(null);

  const { prefs: appPrefs } = useAppPreferences();
  const videoResumeEnabledRef = useRef(appPrefs.videoResume);
  const resumeRestoredTopicRef = useRef<string | null>(null);
  const lastSavedResumeMsRef = useRef(0);

  useEffect(() => {
    videoResumeEnabledRef.current = appPrefs.videoResume;
  }, [appPrefs.videoResume]);

  useEffect(() => {
    pipRectRef.current = pipRect;
  }, [pipRect]);

  useEffect(() => {
    isMobilePlayerRef.current = isMobilePlayer;
  }, [isMobilePlayer]);

  useEffect(() => {
    mobileSettingsOpenRef.current = mobileSettingsOpen;
  }, [mobileSettingsOpen]);

  useEffect(() => {
    isScrubbingRef.current = isScrubbing;
  }, [isScrubbing]);

  useEffect(() => {
    playbackRateRef.current = playbackRate;
  }, [playbackRate]);

  // Detect phone viewports (< 768px, plus coarse-pointer phone landscape fullscreen)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia(
      "(max-width: 767px), ((pointer: coarse) and (max-height: 500px))"
    );
    const update = () => {
      setIsMobilePlayer(mq.matches);
      setIsLandscapeViewport(window.innerWidth > window.innerHeight);
    };
    update();
    mq.addEventListener("change", update);
    window.addEventListener("resize", update);
    return () => {
      mq.removeEventListener("change", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  const topicId = lecture?.topicId ?? null;
  const topicIdRef = useRef<string | null>(topicId);
  useEffect(() => {
    topicIdRef.current = topicId;
  }, [topicId]);
  const subjectId = lecture?.subjectId ?? null;
  const unitId = lecture?.unitId ?? null;
  const studentId = lecture?.studentId ?? null;
  const activeDockEl = activeDock?.el ?? null;
  const isTheaterMode = activeDock?.isTheaterMode ?? false;

  // Measure the inline 16:9 dock slot (document-relative so native scroll has 0ms lag)
  const measureDock = useCallback((): BoxRect | null => {
    if (!activeDockEl || typeof window === "undefined") return null;
    const r = activeDockEl.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    const viewportBox: BoxRect = {
      x: r.left,
      y: r.top,
      width: r.width,
      height: r.height,
    };
    lastMeasuredViewportRectRef.current = viewportBox;
    const docBox: BoxRect = {
      x: r.left + window.scrollX,
      y: r.top + window.scrollY,
      width: r.width,
      height: r.height,
    };
    setInlineDocRect(docBox);
    return viewportBox;
  }, [activeDockEl]);

  useIsomorphicLayoutEffect(() => {
    if (!activeDockEl) return;
    measureDock();
    const ro = new ResizeObserver(() => {
      measureDock();
    });
    ro.observe(activeDockEl);
    window.addEventListener("resize", measureDock);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measureDock);
    };
  }, [activeDockEl, isTheaterMode, measureDock]);

  // Keep PiP cleanly snapped inside viewport on window resize
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onResize = () => {
      setPipRect((prev) =>
        snapRectToNearestBorder(prev, window.innerWidth, window.innerHeight)
      );
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Smooth YouTube-style glide animation whenever mode switches between "inline" <-> "pip"
  useIsomorphicLayoutEffect(() => {
    const prevMode = prevModeRef.current;
    prevModeRef.current = mode;
    if (prevMode === mode || typeof window === "undefined") return;

    let raf1 = 0;
    let raf2 = 0;
    let timer = 0;

    if (mode === "pip") {
      const currentElRect = frameRef.current?.getBoundingClientRect();
      const fromRect: BoxRect =
        currentElRect && currentElRect.width > 0
          ? {
              x: currentElRect.left,
              y: currentElRect.top,
              width: currentElRect.width,
              height: currentElRect.height,
            }
          : (lastMeasuredViewportRectRef.current ?? pipRectRef.current);

      const targetPip = snapRectToNearestBorder(
        pipRectRef.current,
        window.innerWidth,
        window.innerHeight
      );
      setPipRect(targetPip);
      setGlide({ rect: fromRect, animating: false });

      raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          setGlide({ rect: targetPip, animating: true });
        });
      });
      timer = window.setTimeout(() => {
        setGlide(null);
      }, GLIDE_MS + 40);
    } else if (activeDockEl) {
      const fromRect = pipRectRef.current;
      const targetViewport = measureDock();
      if (targetViewport) {
        setGlide({ rect: fromRect, animating: false });
        raf1 = window.requestAnimationFrame(() => {
          raf2 = window.requestAnimationFrame(() => {
            setGlide({ rect: targetViewport, animating: true });
          });
        });
        timer = window.setTimeout(() => {
          measureDock();
          setGlide(null);
        }, GLIDE_MS + 40);
      }
    }

    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
      window.clearTimeout(timer);
    };
  }, [mode, activeDockEl, measureDock]);

  // 1. Issue DRM video ticket strictly once per lecture (`topicId`), never on PiP transitions
  useEffect(() => {
    if (!topicId || !subjectId || !unitId) return;

    let cancelled = false;
    autoPlayAttemptedRef.current = null;
    resumeRestoredTopicRef.current = null;
    lastSavedResumeMsRef.current = 0;

    queueMicrotask(() => {
      if (cancelled) return;
      setIsVideoLoading(true);
      setVideoError(null);
      setVideoStreamUrl(null);
      setIsVideoHls(false);
      setIsPlaying(false);
      setIsBuffering(false);
      setCurrentTime(0);
      setDuration(0);
      setBufferedEnd(0);
      setSpeedMenuOpen(false);
      setMobileSettingsOpen(false);
      setMobileSettingsView("main");
      setQualityLevels([]);
      setSelectedQuality(-1);
      setActiveAutoHeight(null);

      issueTopicDrmTicket(topicId, "video", { subjectId, unitId })
        .then((res) => {
          if (cancelled) return;
          if (res.ok && res.url) {
            setVideoStreamUrl(res.url);
            setIsVideoHls(Boolean(res.isHls));
          } else {
            setVideoError(
              res.error || "Unable to authorize this video lecture stream."
            );
          }
          setIsVideoLoading(false);
        })
        .catch(() => {
          if (!cancelled) {
            setVideoError("Network error while loading the video lecture.");
            setIsVideoLoading(false);
          }
        });
    });

    return () => {
      cancelled = true;
    };
  }, [topicId, subjectId, unitId, reloadNonce]);

  const attemptAutoPlay = useCallback((el: HTMLVideoElement, url: string) => {
    if (autoPlayAttemptedRef.current === url) return;
    autoPlayAttemptedRef.current = url;
    setIsBuffering(true);
    const playPromise = el.play();
    if (playPromise !== undefined) {
      playPromise.catch((err: unknown) => {
        const errName =
          err && typeof err === "object" && "name" in err
            ? String((err as { name?: unknown }).name)
            : "";
        if (errName === "NotAllowedError" && !el.muted) {
          el.muted = true;
          setIsMuted(true);
          void el.play().catch(() => setIsBuffering(false));
          return;
        }
        setIsBuffering(false);
      });
    }
  }, []);

  // Persist exact playback position before Effect 2 flushes the decoder on lecture switch
  useEffect(() => {
    if (!topicId) return;
    const persistCurrent = () => {
      if (!videoResumeEnabledRef.current) return;
      const el = videoRef.current;
      if (!el || !Number.isFinite(el.currentTime) || el.currentTime < 3) return;
      saveVideoResumeTime(
        topicId,
        el.currentTime,
        Number.isFinite(el.duration) ? el.duration : 0
      );
    };
    const onVisibility = () => {
      if (document.hidden) persistCurrent();
    };
    window.addEventListener("pagehide", persistCurrent);
    window.addEventListener("beforeunload", persistCurrent);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      persistCurrent();
      window.removeEventListener("pagehide", persistCurrent);
      window.removeEventListener("beforeunload", persistCurrent);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [topicId]);

  // 2. Attach HLS.js / native HLS strictly once per stream URL (never recreated on PiP glide!)
  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl || !videoStreamUrl || isVideoLoading) return;

    const flushVideoDecoder = () => {
      videoEl.pause();
      videoEl.removeAttribute("src");
      videoEl.load();
    };

    if (!isVideoHls) {
      videoEl.src = videoStreamUrl;
      return flushVideoDecoder;
    }

    if (Hls.isSupported()) {
      const activeTopicId = topicIdRef.current;
      const savedResume =
        activeTopicId && videoResumeEnabledRef.current
          ? readVideoResumeTime(activeTopicId)
          : null;
      const startPosition =
        savedResume !== null && savedResume > 0 ? savedResume : -1;
      if (startPosition > 0 && activeTopicId) {
        resumeRestoredTopicRef.current = activeTopicId;
      }

      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        startPosition,
        capLevelToPlayerSize: true,
        maxBufferLength: 30,
        maxMaxBufferLength: 60,
        backBufferLength: 30,
        nudgeOffset: 0.15,
        nudgeMaxRetry: 5,
        fragLoadingMaxRetry: 4,
        fragLoadingRetryDelay: 750,
        xhrSetup: (xhr) => {
          xhr.withCredentials = true;
        },
      });
      hlsRef.current = hls;

      let networkRetries = 0;
      let mediaRetries = 0;

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        const byHeight = new Map<
          number,
          { index: number; height: number; bitrate: number }
        >();
        hls.levels.forEach((lvl, idx) => {
          if (!lvl.height || lvl.height <= 0) return;
          const existing = byHeight.get(lvl.height);
          if (!existing || lvl.bitrate > existing.bitrate) {
            byHeight.set(lvl.height, {
              index: idx,
              height: lvl.height,
              bitrate: lvl.bitrate,
            });
          }
        });
        const sorted = Array.from(byHeight.values()).sort(
          (a, b) => b.height - a.height
        );
        setQualityLevels(sorted);
        setSelectedQuality(-1);
        attemptAutoPlay(videoEl, videoStreamUrl);
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
        const lvl = hls.levels[data.level];
        if (lvl?.height && lvl.height > 0) {
          setActiveAutoHeight(lvl.height);
        }
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;

        if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRetries < 2) {
          networkRetries += 1;
          setIsBuffering(true);
          hls.startLoad();
          return;
        }

        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetries < 2) {
          mediaRetries += 1;
          setIsBuffering(true);
          if (mediaRetries === 2) {
            hls.swapAudioCodec();
          }
          hls.recoverMediaError();
          return;
        }

        setVideoError(
          "Stream interrupted or unavailable. Click Retry to refresh your protected session."
        );
      });

      hls.loadSource(videoStreamUrl);
      hls.attachMedia(videoEl);

      return () => {
        hlsRef.current = null;
        hls.destroy();
        flushVideoDecoder();
      };
    }

    if (videoEl.canPlayType("application/vnd.apple.mpegurl")) {
      videoEl.src = videoStreamUrl;
      return flushVideoDecoder;
    }
  }, [videoStreamUrl, isVideoHls, isVideoLoading, attemptAutoPlay]);

  // Sync playback rate & volume
  useEffect(() => {
    const el = videoRef.current;
    if (el) el.playbackRate = playbackRate;
  }, [playbackRate]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.volume = volume;
    el.muted = isMuted;
  }, [volume, isMuted]);

  // Track native fullscreen changes
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Moving forensic student watermark
  useEffect(() => {
    if (!videoStreamUrl) return;
    const updateWatermark = () => {
      setWatermarkPos({
        top: Math.floor(16 + Math.random() * 56),
        left: Math.floor(8 + Math.random() * 38),
      });
      setWatermarkTime(
        new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        })
      );
    };
    updateWatermark();
    const timer = window.setInterval(updateWatermark, 17000);
    return () => window.clearInterval(timer);
  }, [videoStreamUrl]);

  // Watch-hour telemetry heartbeat (one single timer across both inline & PiP)
  useEffect(() => {
    if (!videoStreamUrl || !topicId || !studentId) return;
    let supabase: ReturnType<typeof createBrowserSupabaseClient>;
    try {
      supabase = createBrowserSupabaseClient();
    } catch {
      return;
    }
    const timer = window.setInterval(() => {
      const el = videoRef.current;
      if (!el || el.paused || el.ended || document.hidden) return;
      void supabase
        .rpc("log_watch_heartbeat", { p_video_id: topicId })
        .then(
          () => {},
          () => {}
        );
    }, 30000);
    return () => window.clearInterval(timer);
  }, [videoStreamUrl, topicId, studentId]);

  // Controls auto-hide (inline / fullscreen)
  const scheduleHideControls = useCallback(() => {
    if (hideControlsTimerRef.current) {
      window.clearTimeout(hideControlsTimerRef.current);
      hideControlsTimerRef.current = null;
    }
    if (mobileSettingsOpenRef.current || isScrubbingRef.current) return;
    const delay = isMobilePlayerRef.current ? 3000 : 2600;
    hideControlsTimerRef.current = window.setTimeout(() => {
      const el = videoRef.current;
      if (
        el &&
        !el.paused &&
        !el.ended &&
        !mobileSettingsOpenRef.current &&
        !isScrubbingRef.current
      ) {
        setControlsVisible(false);
      }
    }, delay);
  }, []);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    scheduleHideControls();
  }, [scheduleHideControls]);

  useEffect(() => {
    return () => {
      if (hideControlsTimerRef.current) {
        window.clearTimeout(hideControlsTimerRef.current);
      }
      if (skipFeedbackTimerRef.current) {
        window.clearTimeout(skipFeedbackTimerRef.current);
      }
      if (mobileTapTimerRef.current) {
        window.clearTimeout(mobileTapTimerRef.current);
      }
      if (mobileRippleTimerRef.current) {
        window.clearTimeout(mobileRippleTimerRef.current);
      }
      if (holdSpeedTimerRef.current) {
        window.clearTimeout(holdSpeedTimerRef.current);
      }
    };
  }, []);

  // Respond to chapter timestamp seek requests from the watch page
  useEffect(() => {
    if (!seekRequest) return;
    const el = videoRef.current;
    if (!el) return;
    const target = Math.max(0, seekRequest.timeSeconds);
    el.currentTime = target;
    queueMicrotask(() => {
      setCurrentTime(target);
      void el.play().catch(() => {});
      revealControls();
    });
  }, [seekRequest, revealControls]);

  const togglePlayPause = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    setSpeedMenuOpen(false);
    if (el.paused || el.ended) {
      void el.play().catch(() => {});
    } else {
      el.pause();
    }
    revealControls();
  }, [revealControls]);

  const skipBy = useCallback(
    (delta: number) => {
      const el = videoRef.current;
      if (!el) return;
      const maxT =
        Number.isFinite(el.duration) && el.duration > 0
          ? el.duration
          : duration;
      const next = Math.min(
        Math.max(0, el.currentTime + delta),
        maxT > 0 ? maxT : Math.max(0, el.currentTime + delta)
      );
      el.currentTime = next;
      setCurrentTime(next);
      setSkipFeedback((prev) => ({
        direction: delta < 0 ? "back" : "forward",
        seq: (prev?.seq ?? 0) + 1,
      }));
      if (skipFeedbackTimerRef.current) {
        window.clearTimeout(skipFeedbackTimerRef.current);
      }
      skipFeedbackTimerRef.current = window.setTimeout(() => {
        setSkipFeedback(null);
      }, 600);
      revealControls();
    },
    [duration, revealControls]
  );

  const toggleMute = useCallback(() => {
    if (isMuted || volume === 0) {
      const restored =
        lastNonZeroVolumeRef.current > 0 ? lastNonZeroVolumeRef.current : 1;
      setIsMuted(false);
      setVolume(restored);
    } else {
      lastNonZeroVolumeRef.current = volume;
      setIsMuted(true);
    }
    revealControls();
  }, [isMuted, volume, revealControls]);

  const handleVolumeChange = useCallback(
    (nextVol: number) => {
      const clamped = Math.min(1, Math.max(0, nextVol));
      setVolume(clamped);
      if (clamped > 0) {
        lastNonZeroVolumeRef.current = clamped;
        setIsMuted(false);
      } else {
        setIsMuted(true);
      }
      revealControls();
    },
    [revealControls]
  );

  const toggleFullscreen = useCallback(async () => {
    const container = frameRef.current;
    const videoEl = videoRef.current as
      | (HTMLVideoElement & { webkitEnterFullscreen?: () => void })
      | null;
    if (!container) return;
    setSpeedMenuOpen(false);
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (container.requestFullscreen) {
        await container.requestFullscreen();
      } else if (videoEl?.webkitEnterFullscreen) {
        videoEl.webkitEnterFullscreen();
      }
    } catch {
      // Ignore fullscreen rejection
    }
    revealControls();
  }, [revealControls]);

  const handleEnterPip = useCallback(async () => {
    if (!player) return;
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
    }
    setSpeedMenuOpen(false);
    setMobileSettingsOpen(false);
    player.enterPip();
  }, [player]);

  const handleSelectQuality = useCallback(
    (levelIndex: number) => {
      setSelectedQuality(levelIndex);
      if (hlsRef.current) {
        hlsRef.current.currentLevel = levelIndex;
      }
      setMobileSettingsOpen(false);
      setMobileSettingsView("main");
      revealControls();
    },
    [revealControls]
  );

  const openMobileSettings = useCallback(() => {
    if (hideControlsTimerRef.current) {
      window.clearTimeout(hideControlsTimerRef.current);
      hideControlsTimerRef.current = null;
    }
    mobileSettingsOpenRef.current = true;
    setControlsVisible(true);
    setMobileSettingsView("main");
    setMobileSettingsOpen(true);
  }, []);

  const closeMobileSettings = useCallback(() => {
    setMobileSettingsOpen(false);
    setMobileSettingsView("main");
    mobileSettingsOpenRef.current = false;
    scheduleHideControls();
  }, [scheduleHideControls]);

  // Mobile silent seek (does not toggle full HUD — used by double-tap zones)
  const seekSilentlyBy = useCallback(
    (delta: number) => {
      const el = videoRef.current;
      if (!el) return;
      const maxT =
        Number.isFinite(el.duration) && el.duration > 0
          ? el.duration
          : duration;
      const next = Math.min(
        Math.max(0, el.currentTime + delta),
        maxT > 0 ? maxT : Math.max(0, el.currentTime + delta)
      );
      el.currentTime = next;
      setCurrentTime(next);
    },
    [duration]
  );

  // Mobile Edge Scrubber (shows live frosted-glass timestamp preview, commits on release)
  const computeMobileScrubFromClientX = useCallback(
    (clientX: number) => {
      const track = mobileScrubTrackRef.current;
      const el = videoRef.current;
      if (!track || !el) return null;
      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) return null;
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      const total =
        Number.isFinite(el.duration) && el.duration > 0
          ? el.duration
          : duration;
      if (total <= 0) return null;
      return { percent: ratio * 100, time: ratio * total };
    },
    [duration]
  );

  const handleMobileScrubDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    if (hideControlsTimerRef.current) {
      window.clearTimeout(hideControlsTimerRef.current);
      hideControlsTimerRef.current = null;
    }
    setIsScrubbing(true);
    isScrubbingRef.current = true;
    setControlsVisible(true);
    const res = computeMobileScrubFromClientX(e.clientX);
    if (res) {
      mobileScrubTimeRef.current = res.time;
      setMobileScrubTime(res.time);
      setMobileScrubPercent(res.percent);
    }
  };

  const handleMobileScrubMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isScrubbingRef.current) return;
    e.stopPropagation();
    const res = computeMobileScrubFromClientX(e.clientX);
    if (res) {
      mobileScrubTimeRef.current = res.time;
      setMobileScrubTime(res.time);
      setMobileScrubPercent(res.percent);
    }
  };

  const handleMobileScrubUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isScrubbingRef.current) return;
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const committed = mobileScrubTimeRef.current;
    const el = videoRef.current;
    if (el && committed !== null && Number.isFinite(committed)) {
      el.currentTime = committed;
      setCurrentTime(committed);
    }
    mobileScrubTimeRef.current = null;
    setMobileScrubTime(null);
    setMobileScrubPercent(null);
    setIsScrubbing(false);
    isScrubbingRef.current = false;
    scheduleHideControls();
  };

  // Mobile Canvas Touch Gestures: Single Tap HUD toggle, Double-Tap ±5s Seek (stacked), 400ms Hold 2x Speed
  const endMobileHoldSpeed = useCallback(() => {
    if (holdSpeedTimerRef.current) {
      window.clearTimeout(holdSpeedTimerRef.current);
      holdSpeedTimerRef.current = null;
    }
    if (holdSpeedTriggeredRef.current) {
      const el = videoRef.current;
      if (el) el.playbackRate = preHoldPlaybackRateRef.current;
      setIsHoldSpeedActive(false);
    }
  }, []);

  const handleMobileCanvasPointerDown = (
    e: ReactPointerEvent<HTMLDivElement>
  ) => {
    if (!isMobilePlayer || showPipChrome || mobileSettingsOpen) return;
    if ((e.target as HTMLElement).closest("[data-player-controls='true']")) {
      return;
    }
    holdSpeedTriggeredRef.current = false;
    mobilePointerStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      pointerId: e.pointerId,
      moved: false,
    };

    if (holdSpeedTimerRef.current) {
      window.clearTimeout(holdSpeedTimerRef.current);
    }
    holdSpeedTimerRef.current = window.setTimeout(() => {
      holdSpeedTimerRef.current = null;
      const el = videoRef.current;
      if (!el || !mobilePointerStartRef.current || mobilePointerStartRef.current.moved) {
        return;
      }
      preHoldPlaybackRateRef.current = playbackRateRef.current;
      holdSpeedTriggeredRef.current = true;
      el.playbackRate = 2.0;
      setIsHoldSpeedActive(true);
    }, 400);
  };

  const handleMobileCanvasPointerMove = (
    e: ReactPointerEvent<HTMLDivElement>
  ) => {
    const start = mobilePointerStartRef.current;
    if (!start || start.pointerId !== e.pointerId) return;
    if (Math.abs(e.clientX - start.x) > 12 || Math.abs(e.clientY - start.y) > 12) {
      start.moved = true;
      if (holdSpeedTimerRef.current) {
        window.clearTimeout(holdSpeedTimerRef.current);
        holdSpeedTimerRef.current = null;
      }
    }
  };

  const handleMobileCanvasPointerUp = (
    e: ReactPointerEvent<HTMLDivElement>
  ) => {
    if (!isMobilePlayer || showPipChrome) return;
    const start = mobilePointerStartRef.current;
    mobilePointerStartRef.current = null;

    if (holdSpeedTriggeredRef.current) {
      endMobileHoldSpeed();
      holdSpeedTriggeredRef.current = false;
      return;
    }
    endMobileHoldSpeed();

    if (!start || start.moved || mobileSettingsOpen) return;
    if ((e.target as HTMLElement).closest("[data-player-controls='true']")) {
      return;
    }

    const box = frameRef.current?.getBoundingClientRect();
    if (!box || box.width <= 0) return;
    const relX = (e.clientX - box.left) / box.width;
    const side: "left" | "right" | "center" =
      relX <= 0.35 ? "left" : relX >= 0.65 ? "right" : "center";
    const now = Date.now();

    const triggerMobileSeek = (
      seekSide: "left" | "right",
      accumulated: number
    ) => {
      if (mobileTapTimerRef.current) {
        window.clearTimeout(mobileTapTimerRef.current);
        mobileTapTimerRef.current = null;
      }
      seekSilentlyBy(seekSide === "left" ? -SKIP_SECONDS : SKIP_SECONDS);
      mobileSeekStreakRef.current = {
        side: seekSide,
        totalSeconds: accumulated,
        lastTime: now,
      };
      setMobileSeekRipple((prev) => ({
        side: seekSide,
        totalSeconds: accumulated,
        seq: (prev?.seq ?? 0) + 1,
      }));
      if (mobileRippleTimerRef.current) {
        window.clearTimeout(mobileRippleTimerRef.current);
      }
      mobileRippleTimerRef.current = window.setTimeout(() => {
        mobileRippleTimerRef.current = null;
        setMobileSeekRipple(null);
      }, 650);
    };

    // Continue active seek streak (rapid consecutive taps within 600ms stack ±5s)
    const streak = mobileSeekStreakRef.current;
    if (
      side !== "center" &&
      streak &&
      streak.side === side &&
      now - streak.lastTime <= 600
    ) {
      mobileLastTapRef.current = { side, time: now };
      triggerMobileSeek(side, streak.totalSeconds + SKIP_SECONDS);
      return;
    }

    // Second tap within 280ms on Left (0-35%) or Right (65-100%) starts ±5s seek
    if (
      side !== "center" &&
      mobileLastTapRef.current.side === side &&
      now - mobileLastTapRef.current.time <= 280
    ) {
      mobileLastTapRef.current = { side, time: now };
      triggerMobileSeek(side, SKIP_SECONDS);
      return;
    }

    mobileLastTapRef.current = { side, time: now };
    mobileSeekStreakRef.current = null;

    const toggleHud = () => {
      setControlsVisible((prev) => {
        const next = !prev;
        if (next) {
          scheduleHideControls();
        } else if (hideControlsTimerRef.current) {
          window.clearTimeout(hideControlsTimerRef.current);
          hideControlsTimerRef.current = null;
        }
        return next;
      });
    };

    if (side === "center") {
      if (mobileTapTimerRef.current) {
        window.clearTimeout(mobileTapTimerRef.current);
        mobileTapTimerRef.current = null;
      }
      toggleHud();
      return;
    }

    if (mobileTapTimerRef.current) {
      window.clearTimeout(mobileTapTimerRef.current);
    }
    mobileTapTimerRef.current = window.setTimeout(() => {
      mobileTapTimerRef.current = null;
      toggleHud();
    }, 240);
  };

  const handleMobileCanvasPointerCancel = () => {
    mobilePointerStartRef.current = null;
    endMobileHoldSpeed();
    holdSpeedTriggeredRef.current = false;
  };

  const handleRestoreFromPip = useCallback(() => {
    if (!player || !lecture) return;
    if (activeDock) {
      player.restoreToInline(lecture.topicId);
      return;
    }
    player.markPendingRestore(lecture.topicId);
    if (pathname !== lecture.watchHref) {
      router.push(lecture.watchHref);
    }
  }, [player, lecture, activeDock, pathname, router]);

  // Keyboard shortcuts (only when inline or fullscreen — never hijacks Notes/Dashboard during PiP)
  useEffect(() => {
    if (!videoStreamUrl || (isPip && !isFullscreen)) return;
    let spaceDown = false;
    let spaceHoldActive = false;
    let spaceHoldTimer: number | null = null;

    const endSpaceHold = () => {
      if (spaceHoldTimer !== null) {
        window.clearTimeout(spaceHoldTimer);
        spaceHoldTimer = null;
      }
      spaceDown = false;
      if (spaceHoldActive) {
        spaceHoldActive = false;
        const el = videoRef.current;
        if (el) el.playbackRate = preHoldPlaybackRateRef.current;
        setIsHoldSpeedActive(false);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        if (e.repeat || spaceDown) return;
        spaceDown = true;
        spaceHoldActive = false;
        spaceHoldTimer = window.setTimeout(() => {
          spaceHoldTimer = null;
          if (!spaceDown) return;
          const el = videoRef.current;
          if (!el) return;
          preHoldPlaybackRateRef.current = playbackRateRef.current;
          el.playbackRate = 2.0;
          if (el.paused) {
            void el.play().catch(() => {});
          }
          spaceHoldActive = true;
          setIsHoldSpeedActive(true);
        }, 300);
        return;
      }
      if (e.key.toLowerCase() === "k") {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        skipBy(-SKIP_SECONDS);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        skipBy(SKIP_SECONDS);
      } else if (e.key.toLowerCase() === "m") {
        e.preventDefault();
        toggleMute();
      } else if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        void toggleFullscreen();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        handleVolumeChange((isMuted ? 0 : volume) + 0.1);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        handleVolumeChange((isMuted ? 0 : volume) - 0.1);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== "Space" || !spaceDown) return;
      e.preventDefault();
      const wasHolding = spaceHoldActive;
      endSpaceHold();
      if (!wasHolding) {
        togglePlayPause();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", endSpaceHold);
    return () => {
      endSpaceHold();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", endSpaceHold);
    };
  }, [
    videoStreamUrl,
    isPip,
    isFullscreen,
    togglePlayPause,
    skipBy,
    toggleMute,
    toggleFullscreen,
    handleVolumeChange,
    isMuted,
    volume,
  ]);

  // Scrubbing (inline timeline)
  const seekFromClientX = useCallback(
    (clientX: number) => {
      const track = scrubTrackRef.current;
      const el = videoRef.current;
      if (!track || !el) return;
      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      const total =
        Number.isFinite(el.duration) && el.duration > 0
          ? el.duration
          : duration;
      if (total <= 0) return;
      const targetTime = ratio * total;
      el.currentTime = targetTime;
      setCurrentTime(targetTime);
    },
    [duration]
  );

  const handleScrubPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsScrubbing(true);
    seekFromClientX(e.clientX);
    revealControls();
  };

  const handleScrubPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const track = scrubTrackRef.current;
    if (track) {
      const rect = track.getBoundingClientRect();
      if (rect.width > 0) {
        setHoverPercent(
          Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)) * 100
        );
      }
    }
    if (isScrubbing) seekFromClientX(e.clientX);
  };

  const handleScrubPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isScrubbing) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setIsScrubbing(false);
    scheduleHideControls();
  };

  // PiP Dragging (glides smoothly & snaps strictly to nearest viewport border)
  const handlePipDragDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isPip || isFullscreen) return;
    if (
      (e.target as HTMLElement).closest("[data-pip-action='true']") ||
      (e.target as HTMLElement).closest("[data-pip-resize='true']")
    ) {
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      startRect: pipRectRef.current,
      moved: false,
    };
    setInteractionMode("dragging");
  };

  const handlePipDragMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.pointerX;
    const dy = e.clientY - drag.pointerY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) drag.moved = true;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const x = Math.min(
      Math.max(EDGE_MARGIN, drag.startRect.x + dx),
      Math.max(EDGE_MARGIN, vw - drag.startRect.width - EDGE_MARGIN)
    );
    const y = Math.min(
      Math.max(EDGE_MARGIN, drag.startRect.y + dy),
      Math.max(EDGE_MARGIN, vh - drag.startRect.height - EDGE_MARGIN)
    );
    setPipRect((prev) => ({ ...prev, x, y }));
  };

  const handlePipDragUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragStateRef.current = null;
    setInteractionMode("idle");
    if (!drag.moved) return;
    setPipRect(
      snapRectToNearestBorder(
        pipRectRef.current,
        window.innerWidth,
        window.innerHeight
      )
    );
  };

  // PiP 8-Handle Edge & Corner Resizing (exact 16:9 ratio, anchors opposite edge)
  const handleResizeDown =
    (edge: ResizeEdge) => (e: ReactPointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      resizeStateRef.current = {
        edge,
        pointerX: e.clientX,
        pointerY: e.clientY,
        startRect: pipRectRef.current,
      };
      setInteractionMode("resizing");
    };

  const handleResizeMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const rz = resizeStateRef.current;
    if (!rz) return;
    e.stopPropagation();
    const dx = e.clientX - rz.pointerX;
    const dy = e.clientY - rz.pointerY;
    const { startRect, edge } = rz;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let desiredWidth = startRect.width;
    if (edge === "e" || edge === "se" || edge === "ne") {
      desiredWidth = startRect.width + dx;
    } else if (edge === "w" || edge === "sw" || edge === "nw") {
      desiredWidth = startRect.width - dx;
    } else if (edge === "s") {
      desiredWidth = ((startRect.height + dy) * 16) / 9;
    } else if (edge === "n") {
      desiredWidth = ((startRect.height - dy) * 16) / 9;
    }

    const { width, height } = clampPipSize(desiredWidth, vw, vh);
    let x = startRect.x;
    let y = startRect.y;
    if (edge.includes("w")) x = startRect.x + (startRect.width - width);
    if (edge.includes("n")) y = startRect.y + (startRect.height - height);

    const minX = EDGE_MARGIN;
    const maxX = Math.max(minX, vw - width - EDGE_MARGIN);
    const minY = Math.min(
      TOP_SAFE_MARGIN,
      Math.max(EDGE_MARGIN, vh - height - EDGE_MARGIN)
    );
    const maxY = Math.max(minY, vh - height - EDGE_MARGIN);

    setPipRect({
      x: Math.min(maxX, Math.max(minX, x)),
      y: Math.min(maxY, Math.max(minY, y)),
      width,
      height,
    });
  };

  const handleResizeUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!resizeStateRef.current) return;
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    resizeStateRef.current = null;
    setInteractionMode("idle");
    setPipRect(
      snapRectToNearestBorder(
        pipRectRef.current,
        window.innerWidth,
        window.innerHeight
      )
    );
  };

  const handleInlineSurfaceClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (isPip && !isFullscreen) return;
    if (isMobilePlayer) return;
    if (speedMenuOpen) {
      setSpeedMenuOpen(false);
      return;
    }
    if ((e.target as HTMLElement).closest("[data-player-controls='true']")) {
      return;
    }
    togglePlayPause();
  };

  const playedPercent = useMemo(() => {
    if (duration <= 0) return 0;
    return Math.min(100, Math.max(0, (currentTime / duration) * 100));
  }, [currentTime, duration]);

  const bufferedPercent = useMemo(() => {
    if (duration <= 0) return 0;
    return Math.min(100, Math.max(playedPercent, (bufferedEnd / duration) * 100));
  }, [bufferedEnd, duration, playedPercent]);

  if (!lecture) return null;

  // Hide until inline dock has measured when in inline mode (avoids 1-frame flash at 0,0)
  if (!isPip && !isFullscreen && !glide && !inlineDocRect) {
    return null;
  }

  const effectiveVolume = isMuted ? 0 : volume;
  const hoverPreviewTime =
    hoverPercent !== null && duration > 0
      ? (hoverPercent / 100) * duration
      : null;
  const showChrome =
    controlsVisible ||
    !isPlaying ||
    speedMenuOpen ||
    mobileSettingsOpen ||
    isScrubbing;
  const showPauseOverlay = !isPlaying && !isBuffering && !isPip;
  const showPipChrome = isPip && !isFullscreen;
  const isLandscapeFullscreen = isFullscreen && isLandscapeViewport;

  const mobileDisplayTime =
    mobileScrubTime !== null ? mobileScrubTime : currentTime;
  const mobileDisplayPercent =
    mobileScrubPercent !== null ? mobileScrubPercent : playedPercent;

  const selectedQualityObj = qualityLevels.find(
    (q) => q.index === selectedQuality
  );
  const currentQualityLabel =
    selectedQuality === -1
      ? activeAutoHeight
        ? `Auto (${activeAutoHeight}p)`
        : "Auto"
      : selectedQualityObj
        ? `${selectedQualityObj.height}p`
        : "Auto";
  const currentSpeedLabel =
    playbackRate === 1 ? "1x (Normal)" : `${playbackRate}x`;

  // Compute exact frame style for Fullscreen / Gliding / PiP / Inline Document-Anchored
  let frameStyle: CSSProperties;
  if (isFullscreen) {
    frameStyle = {
      position: "fixed",
      left: 0,
      top: 0,
      width: "100vw",
      height: "100vh",
      zIndex: 90,
      borderRadius: 0,
    };
  } else if (glide) {
    frameStyle = {
      position: "fixed",
      left: `${glide.rect.x}px`,
      top: `${glide.rect.y}px`,
      width: `${glide.rect.width}px`,
      height: `${glide.rect.height}px`,
      zIndex: 80,
      transition: glide.animating
        ? `left ${GLIDE_MS}ms ${GLIDE_EASING}, top ${GLIDE_MS}ms ${GLIDE_EASING}, width ${GLIDE_MS}ms ${GLIDE_EASING}, height ${GLIDE_MS}ms ${GLIDE_EASING}`
        : "none",
    };
  } else if (isPip) {
    frameStyle = {
      position: "fixed",
      left: `${pipRect.x}px`,
      top: `${pipRect.y}px`,
      width: `${pipRect.width}px`,
      height: `${pipRect.height}px`,
      zIndex: 80,
      transition:
        interactionMode === "idle"
          ? `left 220ms ${GLIDE_EASING}, top 220ms ${GLIDE_EASING}, width 220ms ${GLIDE_EASING}, height 220ms ${GLIDE_EASING}`
          : "none",
    };
  } else {
    frameStyle = {
      position: "absolute",
      left: `${inlineDocRect!.x}px`,
      top: `${inlineDocRect!.y}px`,
      width: `${inlineDocRect!.width}px`,
      height: `${inlineDocRect!.height}px`,
      zIndex: mobileSettingsOpen ? 70 : 20,
    };
  }

  return (
    <div
      ref={frameRef}
      style={frameStyle}
      role={showPipChrome ? "dialog" : undefined}
      aria-label={
        showPipChrome ? `Picture in picture: ${lecture.title}` : undefined
      }
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (showPipChrome) {
          handlePipDragDown(e);
        } else if (isMobilePlayer) {
          handleMobileCanvasPointerDown(e);
        }
      }}
      onPointerMove={(e) => {
        if (showPipChrome) {
          handlePipDragMove(e);
        } else if (isMobilePlayer) {
          handleMobileCanvasPointerMove(e);
        }
      }}
      onPointerUp={(e) => {
        if (showPipChrome) {
          handlePipDragUp(e);
        } else if (isMobilePlayer) {
          handleMobileCanvasPointerUp(e);
        }
      }}
      onPointerCancel={() => {
        if (isMobilePlayer && !showPipChrome) {
          handleMobileCanvasPointerCancel();
        }
      }}
      onMouseMove={!showPipChrome && !isMobilePlayer ? revealControls : undefined}
      onMouseLeave={
        !showPipChrome && !isMobilePlayer
          ? () => {
              setHoverPercent(null);
              if (isPlaying && !speedMenuOpen && !isScrubbing) {
                setControlsVisible(false);
              }
            }
          : undefined
      }
      onClick={handleInlineSurfaceClick}
      onDoubleClick={
        !showPipChrome && !isMobilePlayer
          ? (e) => {
              if (
                (e.target as HTMLElement).closest(
                  "[data-player-controls='true']"
                )
              ) {
                return;
              }
              void toggleFullscreen();
            }
          : undefined
      }
      className={`qoncepto-player-frame group/player group/pip overflow-hidden bg-black select-none [-webkit-touch-callout:none] ${
        isFullscreen
          ? "rounded-none"
          : showPipChrome
            ? `rounded-2xl touch-none ring-1 ring-white/20 ${
                interactionMode === "dragging"
                  ? "cursor-grabbing shadow-[0_30px_70px_-8px_rgba(15,23,42,0.7)]"
                  : interactionMode === "resizing"
                    ? "shadow-[0_24px_60px_-10px_rgba(15,23,42,0.55)]"
                    : "cursor-grab shadow-[0_24px_60px_-10px_rgba(15,23,42,0.55)]"
              }`
            : `rounded-none sm:rounded-2xl sm:ring-1 sm:ring-slate-900/15 sm:shadow-[0_18px_48px_-14px_rgba(15,23,42,0.35)] ${
                !showChrome && isPlaying ? "cursor-none" : "cursor-pointer"
              }`
      }`}
    >
      {/* 8 Edge & Corner Dynamic Resize Handles (PiP mode only) */}
      {showPipChrome &&
        RESIZE_HANDLES.map(({ edge, cls }) => (
          <div
            key={edge}
            data-pip-resize="true"
            onPointerDown={handleResizeDown(edge)}
            onPointerMove={handleResizeMove}
            onPointerUp={handleResizeUp}
            className={`absolute z-40 ${cls}`}
          />
        ))}

      {/* Single Persistent <video> Element (Never unmounts across Inline <-> PiP <-> Route changes) */}
      {isVideoLoading ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#090B10] text-slate-300 text-xs">
          <Loader2 className="h-7 w-7 animate-spin text-[#FACC15]" />
          {!showPipChrome && (
            <span className="font-medium tracking-wide text-slate-300">
              Authorizing protected stream...
            </span>
          )}
        </div>
      ) : videoError ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#090B10] px-6 text-center">
          <AlertCircle className="h-7 w-7 text-amber-400" />
          <p className="max-w-sm text-xs sm:text-sm leading-relaxed text-slate-300">
            {videoError}
          </p>
          <button
            type="button"
            data-player-controls="true"
            data-pip-action="true"
            onClick={(e) => {
              e.stopPropagation();
              setReloadNonce((n) => n + 1);
            }}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#FACC15] hover:bg-[#FDE047] px-4 py-2 text-xs font-bold text-slate-950 transition-colors cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry Stream</span>
          </button>
        </div>
      ) : (
        <>
          <video
            ref={videoRef}
            playsInline
            poster={lecture.posterUrl || undefined}
            crossOrigin="use-credentials"
            controlsList="nodownload noremoteplayback"
            disablePictureInPicture
            onContextMenu={(e) => e.preventDefault()}
            onLoadedMetadata={(e) => {
              const el = e.currentTarget;
              if (Number.isFinite(el.duration) && el.duration > 0) {
                setDuration(el.duration);
              }
              if (
                topicId &&
                videoResumeEnabledRef.current &&
                resumeRestoredTopicRef.current !== topicId
              ) {
                const saved = readVideoResumeTime(topicId);
                const maxSafe =
                  Number.isFinite(el.duration) && el.duration > 10
                    ? el.duration - 5
                    : Number.POSITIVE_INFINITY;
                if (saved !== null && saved < maxSafe) {
                  el.currentTime = saved;
                  setCurrentTime(saved);
                }
                resumeRestoredTopicRef.current = topicId;
              }
              el.playbackRate = playbackRate;
              el.volume = volume;
              el.muted = isMuted;
              if (videoStreamUrl) {
                attemptAutoPlay(el, videoStreamUrl);
              }
            }}
            onDurationChange={(e) => {
              const d = e.currentTarget.duration;
              if (Number.isFinite(d) && d > 0) setDuration(d);
            }}
            onTimeUpdate={(e) => {
              if (isScrubbing) return;
              const el = e.currentTarget;
              setCurrentTime(el.currentTime);
              if (el.buffered.length > 0) {
                setBufferedEnd(el.buffered.end(el.buffered.length - 1));
              }
              if (topicId && videoResumeEnabledRef.current) {
                const now = Date.now();
                if (now - lastSavedResumeMsRef.current >= 3000) {
                  lastSavedResumeMsRef.current = now;
                  saveVideoResumeTime(
                    topicId,
                    el.currentTime,
                    Number.isFinite(el.duration) ? el.duration : duration
                  );
                }
              }
            }}
            onProgress={(e) => {
              const el = e.currentTarget;
              if (el.buffered.length > 0) {
                setBufferedEnd(el.buffered.end(el.buffered.length - 1));
              }
            }}
            onPlay={() => {
              setIsPlaying(true);
              setIsBuffering(false);
              scheduleHideControls();
            }}
            onPause={(e) => {
              setIsPlaying(false);
              if (topicId && videoResumeEnabledRef.current) {
                const el = e.currentTarget;
                saveVideoResumeTime(
                  topicId,
                  el.currentTime,
                  Number.isFinite(el.duration) ? el.duration : duration
                );
              }
            }}
            onEnded={() => {
              setIsPlaying(false);
              setControlsVisible(true);
              if (topicId) clearVideoResumeTime(topicId);
            }}
            onWaiting={() => setIsBuffering(true)}
            onPlaying={() => setIsBuffering(false)}
            onCanPlay={() => setIsBuffering(false)}
            className={`relative z-0 w-full h-full object-contain bg-black ${
              showPipChrome ? "pointer-events-none" : ""
            }`}
          />

          {/* z-10: Mobile Double-Tap Seek Ripple & 2x Press-and-Hold Speed Pill */}
          {!showPipChrome && isMobilePlayer && mobileSeekRipple && (
            <div
              key={mobileSeekRipple.seq}
              className={`pointer-events-none absolute inset-y-0 z-10 w-[44%] flex flex-col items-center justify-center gap-1 bg-white/[0.13] backdrop-blur-[1px] ${
                mobileSeekRipple.side === "left"
                  ? "left-0 rounded-r-[100%]"
                  : "right-0 rounded-l-[100%]"
              }`}
            >
              <div className="flex items-center text-[#FEF08A]">
                {mobileSeekRipple.side === "left" ? (
                  <>
                    <ChevronLeft
                      className="h-4 w-4 -mr-1.5 qoncepto-seek-chevron"
                      style={{ animationDelay: "180ms" }}
                    />
                    <ChevronLeft
                      className="h-4 w-4 -mr-1.5 qoncepto-seek-chevron"
                      style={{ animationDelay: "90ms" }}
                    />
                    <ChevronLeft
                      className="h-4 w-4 qoncepto-seek-chevron"
                      style={{ animationDelay: "0ms" }}
                    />
                  </>
                ) : (
                  <>
                    <ChevronRight
                      className="h-4 w-4 -mr-1.5 qoncepto-seek-chevron"
                      style={{ animationDelay: "0ms" }}
                    />
                    <ChevronRight
                      className="h-4 w-4 -mr-1.5 qoncepto-seek-chevron"
                      style={{ animationDelay: "90ms" }}
                    />
                    <ChevronRight
                      className="h-4 w-4 qoncepto-seek-chevron"
                      style={{ animationDelay: "180ms" }}
                    />
                  </>
                )}
              </div>
              <span className="font-mono text-[11px] font-semibold text-white tabular-nums drop-shadow-xs">
                {mobileSeekRipple.side === "left"
                  ? `-${mobileSeekRipple.totalSeconds}s`
                  : `+${mobileSeekRipple.totalSeconds}s`}
              </span>
            </div>
          )}

          {!showPipChrome && isHoldSpeedActive && (
            <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-10 inline-flex items-center gap-1.5 rounded-full bg-black/65 backdrop-blur-md border border-white/[0.14] px-3 py-1 text-[11px] font-semibold text-white shadow-md">
              <span>2x Speed</span>
              <FastForward className="h-3 w-3 text-[#FACC15] fill-[#FACC15]" />
            </div>
          )}

          {/* z-20: Responsive Subtle Forensic Anti-Piracy Watermark (scaled by screen ratio) */}
          <div
            style={{
              top: `${watermarkPos.top}%`,
              left: `${watermarkPos.left}%`,
              textShadow: "0 1px 2px rgba(0, 0, 0, 0.32)",
            }}
            className={`pointer-events-none absolute z-20 max-w-[78%] truncate whitespace-nowrap font-mono tracking-tight select-none transition-all duration-700 ${
              showPipChrome
                ? "text-[7px] text-white/[0.17]"
                : isFullscreen
                  ? "text-[10px] sm:text-xs md:text-[13px] text-white/[0.20]"
                  : "text-[8px] sm:text-[10px] md:text-[11px] lg:text-xs text-white/[0.20]"
            }`}
          >
            {lecture.studentEmail || lecture.studentName || "Qoncepto"}
            {!showPipChrome && watermarkTime ? ` · ${watermarkTime}` : ""}
          </div>

          {/* Buffering Spinner */}
          {isBuffering && isPlaying && (
            <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
              <div
                className={
                  showPipChrome
                    ? ""
                    : "rounded-full bg-black/55 p-3.5 backdrop-blur-xs"
                }
              >
                <Loader2
                  className={`animate-spin text-[#FACC15] ${
                    showPipChrome ? "h-6 w-6" : "h-7 w-7"
                  }`}
                />
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* COMPACT PIP OVERLAY CHROME                                     */}
          {/* ============================================================== */}
          {showPipChrome ? (
            <>
              {/* Top Drag & Action Bar */}
              <div className="absolute inset-x-0 top-0 z-30 bg-gradient-to-b from-black/80 via-black/35 to-transparent px-3 pt-2.5 pb-6 flex items-center justify-between gap-2 opacity-0 group-hover/pip:opacity-100 focus-within:opacity-100 transition-opacity duration-150">
                <div className="flex items-center gap-1.5 min-w-0 text-white/90">
                  <GripHorizontal className="h-3.5 w-3.5 text-white/55 shrink-0" />
                  <span className="text-[11px] font-semibold truncate">
                    {lecture.topicNumber} · {lecture.title}
                  </span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    data-pip-action="true"
                    onClick={handleRestoreFromPip}
                    title="Return to full player"
                    aria-label="Return to full player"
                    className="h-7 w-7 rounded-full bg-black/45 hover:bg-[#FACC15] text-white hover:text-slate-950 flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    data-pip-action="true"
                    onClick={() => player?.closePlayer()}
                    title="Close Picture-in-Picture"
                    aria-label="Close Picture-in-Picture"
                    className="h-7 w-7 rounded-full bg-black/45 hover:bg-rose-500 text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Bottom Mini Controls + Golden Progress Bar */}
              <div className="absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black/90 via-black/55 to-transparent pt-7 pb-2.5 px-3 opacity-0 group-hover/pip:opacity-100 focus-within:opacity-100 transition-opacity duration-150">
                <div
                  data-pip-action="true"
                  onClick={(e) => {
                    const el = videoRef.current;
                    if (!el || duration <= 0) return;
                    const box = e.currentTarget.getBoundingClientRect();
                    const ratio = Math.min(
                      1,
                      Math.max(0, (e.clientX - box.left) / box.width)
                    );
                    el.currentTime = ratio * duration;
                    setCurrentTime(ratio * duration);
                  }}
                  className="w-full h-3 flex items-center cursor-pointer mb-1.5"
                >
                  <div className="w-full h-[3.5px] rounded-full bg-white/25 overflow-hidden">
                    <div
                      style={{
                        width: `${playedPercent}%`,
                        background:
                          "linear-gradient(90deg, #D97706 0%, #F59E0B 40%, #FACC15 80%, #FEF08A 100%)",
                      }}
                      className="h-full rounded-full"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      data-pip-action="true"
                      onClick={toggleMute}
                      aria-label={isMuted ? "Unmute" : "Mute"}
                      className="h-7 w-7 rounded-full flex items-center justify-center text-white/90 hover:text-[#FACC15] hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      {effectiveVolume === 0 ? (
                        <VolumeX className="h-3.5 w-3.5" />
                      ) : (
                        <Volume2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <span className="font-mono text-[10px] text-white/80 tabular-nums">
                      {formatVideoTime(currentTime)} /{" "}
                      {formatVideoTime(duration)}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      data-pip-action="true"
                      onClick={() => skipBy(-SKIP_SECONDS)}
                      aria-label="Rewind 5 seconds"
                      className="h-7 w-7 rounded-full flex items-center justify-center text-white/85 hover:text-[#FACC15] hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      data-pip-action="true"
                      onClick={togglePlayPause}
                      aria-label={isPlaying ? "Pause" : "Play"}
                      className="h-8 w-8 rounded-full border border-white/85 hover:border-[#FACC15] bg-black/40 text-white hover:text-[#FEF08A] flex items-center justify-center transition-colors cursor-pointer"
                    >
                      {isPlaying ? (
                        <Pause className="h-3.5 w-3.5 fill-current" />
                      ) : (
                        <Play className="h-3.5 w-3.5 fill-current translate-x-[1px]" />
                      )}
                    </button>
                    <button
                      type="button"
                      data-pip-action="true"
                      onClick={() => skipBy(SKIP_SECONDS)}
                      aria-label="Forward 5 seconds"
                      className="h-7 w-7 rounded-full flex items-center justify-center text-white/85 hover:text-[#FACC15] hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Slim always-visible bottom yellow progress hairline when not hovering */}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] bg-white/15 group-hover/pip:opacity-0 transition-opacity duration-150">
                <div
                  style={{
                    width: `${playedPercent}%`,
                    background:
                      "linear-gradient(90deg, #F59E0B 0%, #FACC15 100%)",
                  }}
                  className="h-full"
                />
              </div>
            </>
          ) : isMobilePlayer ? (
            /* ============================================================== */
            /* MOBILE (< 768px) 3-ZONE YOUTUBE MOBILE HUD + SETTINGS SHEET    */
            /* ============================================================== */
            <>
              {/* Unified Non-Blocking Dim + Edge Scrims (pointer-events-none so they NEVER steal touches) */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 z-20 transition-opacity duration-200 ${
                  showChrome ? "opacity-100" : "opacity-0"
                }`}
              >
                <div className="absolute inset-0 bg-black/30" />
                <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/70 via-black/25 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />
              </div>

              {/* Zone 1: Top Overlay Bar (z-30 — container is pointer-events-none; only buttons accept taps) */}
              <div
                className={`pointer-events-none absolute inset-x-0 top-0 z-30 pt-2 flex items-center justify-between gap-2 transition-opacity duration-200 ${
                  isFullscreen
                    ? "pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))]"
                    : "px-3"
                } ${showChrome ? "opacity-100" : "opacity-0"}`}
              >
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  <PlayCircle className="h-3.5 w-3.5 text-[#FACC15] shrink-0 drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)]" />
                  <span className="text-xs font-medium text-white truncate flex-1 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]">
                    {lecture.topicNumber} · {lecture.title}
                  </span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {lecture.nextLecture && (
                    <Link
                      href={lecture.nextLecture.href}
                      data-player-controls="true"
                      title={`Next lecture: ${lecture.nextLecture.title}`}
                      aria-label={`Next lecture: ${lecture.nextLecture.title}`}
                      onClick={(e) => e.stopPropagation()}
                      className={`touch-manipulation text-white active:text-[#FACC15] active:scale-90 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)] transition-all ${
                        isLandscapeFullscreen
                          ? "h-9 px-2 inline-flex items-center gap-1.5 text-[11px] font-semibold"
                          : "h-9 w-9 flex items-center justify-center"
                      } ${
                        showChrome
                          ? "pointer-events-auto"
                          : "pointer-events-none"
                      }`}
                    >
                      <SkipForward className="h-[19px] w-[19px] shrink-0" />
                      {isLandscapeFullscreen && <span>Next</span>}
                    </Link>
                  )}

                  <button
                    type="button"
                    data-player-controls="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      openMobileSettings();
                    }}
                    aria-label="Video settings"
                    className={`touch-manipulation h-9 w-9 flex items-center justify-center text-white active:text-[#FACC15] active:scale-90 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)] transition-all cursor-pointer ${
                      showChrome
                        ? "pointer-events-auto"
                        : "pointer-events-none"
                    }`}
                  >
                    <Settings className="h-[19px] w-[19px]" />
                  </button>
                </div>
              </div>

              {/* Zone 2: Center Transport Controls (z-30 — bare clean icons, vertically balanced above scrubber) */}
              <div
                className={`pointer-events-none absolute inset-x-0 top-10 bottom-14 z-30 flex items-center justify-center gap-11 transition-opacity duration-200 ${
                  showChrome ? "opacity-100" : "opacity-0"
                }`}
              >
                <button
                  type="button"
                  data-player-controls="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    skipBy(-SKIP_SECONDS);
                  }}
                  aria-label={`Rewind ${SKIP_SECONDS} seconds`}
                  className={`touch-manipulation h-11 w-11 shrink-0 flex items-center justify-center text-white active:text-[#FACC15] active:scale-90 drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)] transition-all cursor-pointer ${
                    showChrome ? "pointer-events-auto" : "pointer-events-none"
                  }`}
                >
                  <SkipBack5Icon className="h-7 w-7" />
                </button>

                <button
                  type="button"
                  data-player-controls="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    togglePlayPause();
                  }}
                  aria-label={isPlaying ? "Pause lecture" : "Play lecture"}
                  className={`touch-manipulation h-14 w-14 shrink-0 flex items-center justify-center text-white active:text-[#FACC15] active:scale-90 drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)] transition-all cursor-pointer ${
                    isBuffering && isPlaying ? "opacity-0" : "opacity-100"
                  } ${
                    showChrome ? "pointer-events-auto" : "pointer-events-none"
                  }`}
                >
                  {isPlaying ? (
                    <Pause className="h-9 w-9 fill-current" />
                  ) : (
                    <Play className="h-9 w-9 fill-current translate-x-[2px]" />
                  )}
                </button>

                <button
                  type="button"
                  data-player-controls="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    skipBy(SKIP_SECONDS);
                  }}
                  aria-label={`Forward ${SKIP_SECONDS} seconds`}
                  className={`touch-manipulation h-11 w-11 shrink-0 flex items-center justify-center text-white active:text-[#FACC15] active:scale-90 drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)] transition-all cursor-pointer ${
                    showChrome ? "pointer-events-auto" : "pointer-events-none"
                  }`}
                >
                  <SkipForward5Icon className="h-7 w-7" />
                </button>
              </div>

              {/* Zone 3: Bottom Bar & Edge Scrubber (z-30 — container is pointer-events-none; only controls accept taps) */}
              <div
                className={`pointer-events-none absolute inset-x-0 bottom-0 z-30 pb-2 flex flex-col gap-0.5 transition-opacity duration-200 ${
                  isFullscreen
                    ? "pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))]"
                    : "px-3"
                } ${showChrome ? "opacity-100" : "opacity-0"}`}
              >
                {/* Top Row: Combined Tabular Timestamp + Utility Icons */}
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-medium tabular-nums select-none drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]">
                    <span className="text-white font-semibold">
                      {formatVideoTime(mobileDisplayTime)}
                    </span>
                    <span className="text-white/[0.72]">
                      {" "}
                      / {formatVideoTime(duration)}
                    </span>
                  </div>

                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      data-player-controls="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleMute();
                      }}
                      aria-label={isMuted || volume === 0 ? "Unmute" : "Mute"}
                      className={`touch-manipulation h-9 w-9 flex items-center justify-center text-white active:text-[#FACC15] active:scale-90 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)] transition-all cursor-pointer ${
                        showChrome
                          ? "pointer-events-auto"
                          : "pointer-events-none"
                      }`}
                    >
                      {effectiveVolume === 0 ? (
                        <VolumeX className="h-[18px] w-[18px]" />
                      ) : effectiveVolume < 0.5 ? (
                        <Volume1 className="h-[18px] w-[18px]" />
                      ) : (
                        <Volume2 className="h-[18px] w-[18px]" />
                      )}
                    </button>

                    <button
                      type="button"
                      data-player-controls="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleEnterPip();
                      }}
                      aria-label="Picture-in-Picture mode"
                      className={`touch-manipulation h-9 w-9 flex items-center justify-center text-white active:text-[#FACC15] active:scale-90 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)] transition-all cursor-pointer ${
                        showChrome
                          ? "pointer-events-auto"
                          : "pointer-events-none"
                      }`}
                    >
                      <PictureInPicture2 className="h-[18px] w-[18px]" />
                    </button>

                    <button
                      type="button"
                      data-player-controls="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        void toggleFullscreen();
                      }}
                      aria-label={
                        isFullscreen ? "Exit fullscreen" : "Enter fullscreen"
                      }
                      className={`touch-manipulation h-9 w-9 flex items-center justify-center text-white active:text-[#FACC15] active:scale-90 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)] transition-all cursor-pointer ${
                        showChrome
                          ? "pointer-events-auto"
                          : "pointer-events-none"
                      }`}
                    >
                      {isFullscreen ? (
                        <Minimize2 className="h-[18px] w-[18px]" />
                      ) : (
                        <Maximize2 className="h-[18px] w-[18px]" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Bottom Row: Full-Width Edge Scrubber with 24px Touch Area & Floating Preview Pill */}
                <div
                  ref={mobileScrubTrackRef}
                  data-player-controls="true"
                  role="slider"
                  tabIndex={0}
                  aria-label="Seek video timeline"
                  aria-valuemin={0}
                  aria-valuemax={Math.floor(duration)}
                  aria-valuenow={Math.floor(mobileDisplayTime)}
                  onPointerDown={handleMobileScrubDown}
                  onPointerMove={handleMobileScrubMove}
                  onPointerUp={handleMobileScrubUp}
                  onPointerCancel={handleMobileScrubUp}
                  className={`relative w-full py-2.5 flex items-center cursor-pointer touch-none ${
                    showChrome ? "pointer-events-auto" : "pointer-events-none"
                  }`}
                >
                  {isScrubbing &&
                    mobileScrubTime !== null &&
                    mobileScrubPercent !== null && (
                      <div
                        style={{
                          left: `${Math.min(92, Math.max(8, mobileScrubPercent))}%`,
                        }}
                        className="pointer-events-none absolute -top-7 -translate-x-1/2 rounded-full bg-black/75 backdrop-blur-md border border-white/[0.14] px-2.5 py-0.5 text-[11px] font-semibold text-[#FEF08A] tabular-nums shadow-lg"
                      >
                        {formatVideoTime(mobileScrubTime)}
                      </div>
                    )}

                  <div
                    className={`relative w-full rounded-full bg-white/25 overflow-hidden transition-[height] duration-150 ${
                      isScrubbing ? "h-[5px]" : "h-[3px]"
                    }`}
                  >
                    <div
                      style={{ width: `${bufferedPercent}%` }}
                      className="absolute inset-y-0 left-0 bg-white/35 rounded-full"
                    />
                    <div
                      style={{
                        width: `${mobileDisplayPercent}%`,
                        background:
                          "linear-gradient(90deg, #D97706 0%, #F59E0B 35%, #FACC15 75%, #FEF08A 100%)",
                      }}
                      className="absolute inset-y-0 left-0 rounded-full shadow-[0_0_10px_rgba(250,204,21,0.55)]"
                    />
                    {duration > 0 &&
                      lecture.chapters &&
                      lecture.chapters.map((chapter, idx) => {
                        const pct = Math.min(
                          100,
                          Math.max(0, (chapter.time_seconds / duration) * 100)
                        );
                        return (
                          <span
                            key={`${chapter.time_seconds}-${idx}`}
                            style={{ left: `${pct}%` }}
                            className="pointer-events-none absolute top-0 bottom-0 w-[2px] bg-black/55"
                          />
                        );
                      })}
                  </div>

                  <span
                    style={{ left: `${mobileDisplayPercent}%` }}
                    className={`pointer-events-none absolute -translate-x-1/2 h-3.5 w-3.5 rounded-full bg-[#FEF08A] ring-2 ring-[#F59E0B] shadow-[0_0_12px_rgba(250,204,21,0.85)] transition-transform duration-150 ${
                      isScrubbing ? "scale-125" : "scale-95"
                    }`}
                  />
                </div>
              </div>

              {/* Mobile Settings Liquid Glass Bottom Sheet (z-50 — Swipe In / Swipe Out) */}
              <AnimatePresence>
                {mobileSettingsOpen && (
                  <motion.div
                    key="mobile-settings-backdrop"
                    data-player-controls="true"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2, ease: "easeOut" }}
                    onClick={(e) => {
                      e.stopPropagation();
                      closeMobileSettings();
                    }}
                    className="fixed inset-0 z-50 bg-slate-950/25 backdrop-blur-[3px] flex items-end justify-center px-2.5"
                  >
                    <motion.div
                      key="mobile-settings-sheet"
                      role="dialog"
                      aria-modal="true"
                      aria-label="Video player settings"
                      initial={{ y: "100%", opacity: 0.35, scale: 0.96 }}
                      animate={{ y: 0, opacity: 1, scale: 1 }}
                      exit={{ y: "108%", opacity: 0.2, scale: 0.96 }}
                      transition={{
                        type: "spring",
                        stiffness: 360,
                        damping: 32,
                        mass: 0.85,
                      }}
                      drag="y"
                      dragConstraints={{ top: 0 }}
                      dragElastic={{ top: 0.05, bottom: 0.45 }}
                      onDragEnd={(_event, info) => {
                        if (info.offset.y > 65 || info.velocity.y > 380) {
                          closeMobileSettings();
                        }
                      }}
                      onClick={(e) => e.stopPropagation()}
                      className={`qoncepto-liquid-glass relative w-full overflow-hidden rounded-[28px] text-[#171B2A] dark:text-slate-100 ${
                        isLandscapeFullscreen
                          ? "max-w-sm mx-auto mb-3 pb-2"
                          : "max-w-md mb-[max(0.75rem,env(safe-area-inset-bottom))] pb-2"
                      }`}
                    >
                      {/* Subtle Specular Glass Rim Sheen */}
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white dark:via-white/25 to-transparent"
                      />

                      {/* Drag Handle Pill */}
                      <div className="pt-2.5 pb-1.5 flex justify-center">
                        <div className="w-10 h-1 rounded-full bg-slate-900/20 dark:bg-white/25" />
                      </div>

                      <AnimatePresence mode="wait" initial={false}>
                        {mobileSettingsView === "main" ? (
                          <motion.div
                            key="view-main"
                            initial={{ x: -20, opacity: 0 }}
                            animate={{ x: 0, opacity: 1 }}
                            exit={{ x: -20, opacity: 0 }}
                            transition={{ duration: 0.16, ease: "easeOut" }}
                            className="px-2 pb-1 space-y-0.5"
                          >
                            <button
                              type="button"
                              onClick={() => setMobileSettingsView("quality")}
                              className="w-full min-h-[48px] px-3.5 rounded-2xl flex items-center justify-between gap-3 active:bg-white/60 dark:active:bg-white/10 transition-colors cursor-pointer touch-manipulation"
                            >
                              <span className="flex items-center gap-3 text-[14px] font-semibold text-[#171B2A] dark:text-slate-100">
                                <SlidersHorizontal className="h-4 w-4 text-slate-600 dark:text-slate-300 shrink-0" />
                                <span>Quality</span>
                              </span>
                              <span className="flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                                <span>{currentQualityLabel}</span>
                                <ChevronRight className="h-4 w-4 text-slate-400 dark:text-slate-500" />
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setMobileSettingsView("speed")}
                              className="w-full min-h-[48px] px-3.5 rounded-2xl flex items-center justify-between gap-3 active:bg-white/60 dark:active:bg-white/10 transition-colors cursor-pointer touch-manipulation"
                            >
                              <span className="flex items-center gap-3 text-[14px] font-semibold text-[#171B2A] dark:text-slate-100">
                                <Gauge className="h-4 w-4 text-slate-600 dark:text-slate-300 shrink-0" />
                                <span>Playback Speed</span>
                              </span>
                              <span className="flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                                <span>{currentSpeedLabel}</span>
                                <ChevronRight className="h-4 w-4 text-slate-400 dark:text-slate-500" />
                              </span>
                            </button>
                          </motion.div>
                        ) : mobileSettingsView === "quality" ? (
                          <motion.div
                            key="view-quality"
                            initial={{ x: 24, opacity: 0 }}
                            animate={{ x: 0, opacity: 1 }}
                            exit={{ x: 24, opacity: 0 }}
                            transition={{ duration: 0.16, ease: "easeOut" }}
                          >
                            <button
                              type="button"
                              onClick={() => setMobileSettingsView("main")}
                              className="w-full min-h-[42px] px-3.5 border-b border-slate-900/[0.07] dark:border-white/[0.09] flex items-center gap-2 text-xs font-bold text-[#171B2A] dark:text-slate-100 active:bg-white/50 dark:active:bg-white/10 transition-colors cursor-pointer touch-manipulation"
                            >
                              <ChevronLeft className="h-4 w-4 text-slate-600 dark:text-slate-300" />
                              <span>Quality</span>
                            </button>
                            <div className="max-h-[46vh] overflow-y-auto px-2 py-1.5 space-y-0.5">
                              <button
                                type="button"
                                onClick={() => handleSelectQuality(-1)}
                                className={`w-full min-h-[46px] px-3.5 rounded-2xl flex items-center justify-between text-[13.5px] transition-all cursor-pointer touch-manipulation ${
                                  selectedQuality === -1
                                    ? "bg-white/80 dark:bg-amber-400/15 border border-amber-400/45 text-[#171B2A] dark:text-[#FEF08A] font-semibold shadow-[0_4px_14px_-4px_rgba(245,158,11,0.22)]"
                                    : "border border-transparent text-slate-700 dark:text-slate-200 active:bg-white/55 dark:active:bg-white/10"
                                }`}
                              >
                                <span>
                                  Auto
                                  {activeAutoHeight && selectedQuality === -1
                                    ? ` (${activeAutoHeight}p)`
                                    : ""}
                                </span>
                                {selectedQuality === -1 && (
                                  <Check className="h-4 w-4 text-amber-600 dark:text-[#FACC15]" />
                                )}
                              </button>

                              {qualityLevels.map((lvl) => {
                                const isSelected =
                                  selectedQuality === lvl.index;
                                return (
                                  <button
                                    key={lvl.index}
                                    type="button"
                                    onClick={() =>
                                      handleSelectQuality(lvl.index)
                                    }
                                    className={`w-full min-h-[46px] px-3.5 rounded-2xl flex items-center justify-between text-[13.5px] transition-all cursor-pointer touch-manipulation ${
                                      isSelected
                                        ? "bg-white/80 dark:bg-amber-400/15 border border-amber-400/45 text-[#171B2A] dark:text-[#FEF08A] font-semibold shadow-[0_4px_14px_-4px_rgba(245,158,11,0.22)]"
                                        : "border border-transparent text-slate-700 dark:text-slate-200 active:bg-white/55 dark:active:bg-white/10"
                                    }`}
                                  >
                                    <span>{lvl.height}p</span>
                                    {isSelected && (
                                      <Check className="h-4 w-4 text-amber-600 dark:text-[#FACC15]" />
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          </motion.div>
                        ) : (
                          <motion.div
                            key="view-speed"
                            initial={{ x: 24, opacity: 0 }}
                            animate={{ x: 0, opacity: 1 }}
                            exit={{ x: 24, opacity: 0 }}
                            transition={{ duration: 0.16, ease: "easeOut" }}
                          >
                            <button
                              type="button"
                              onClick={() => setMobileSettingsView("main")}
                              className="w-full min-h-[42px] px-3.5 border-b border-slate-900/[0.07] dark:border-white/[0.09] flex items-center gap-2 text-xs font-bold text-[#171B2A] dark:text-slate-100 active:bg-white/50 dark:active:bg-white/10 transition-colors cursor-pointer touch-manipulation"
                            >
                              <ChevronLeft className="h-4 w-4 text-slate-600 dark:text-slate-300" />
                              <span>Playback Speed</span>
                            </button>
                            <div className="max-h-[46vh] overflow-y-auto px-2 py-1.5 space-y-0.5">
                              {PLAYBACK_SPEEDS.map((rate) => {
                                const isSelected = playbackRate === rate;
                                return (
                                  <button
                                    key={rate}
                                    type="button"
                                    onClick={() => {
                                      setPlaybackRate(rate);
                                      closeMobileSettings();
                                    }}
                                    className={`w-full min-h-[46px] px-3.5 rounded-2xl flex items-center justify-between text-[13.5px] transition-all cursor-pointer touch-manipulation ${
                                      isSelected
                                        ? "bg-white/80 dark:bg-amber-400/15 border border-amber-400/45 text-[#171B2A] dark:text-[#FEF08A] font-semibold shadow-[0_4px_14px_-4px_rgba(245,158,11,0.22)]"
                                        : "border border-transparent text-slate-700 dark:text-slate-200 active:bg-white/55 dark:active:bg-white/10"
                                    }`}
                                  >
                                    <span>
                                      {rate === 1 ? "1x (Normal)" : `${rate}x`}
                                    </span>
                                    {isSelected && (
                                      <Check className="h-4 w-4 text-amber-600 dark:text-[#FACC15]" />
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </motion.div>
                  </motion.div>
                )}
              </AnimatePresence>
            </>
          ) : (
            /* ============================================================== */
            /* DESKTOP / TABLET (>= 768px) INLINE & FULLSCREEN CONTROLS       */
            /* ============================================================== */
            <>
              {/* Quick -5s / +5s Visual Skip Feedback Pill */}
              {skipFeedback && (
                <div
                  key={skipFeedback.seq}
                  className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-10 flex items-center gap-1.5 rounded-full bg-black/65 border border-[#FACC15]/40 px-3.5 py-2 text-xs font-bold text-[#FEF08A] backdrop-blur-md shadow-lg ${
                    skipFeedback.direction === "back"
                      ? "left-8 sm:left-14"
                      : "right-8 sm:right-14"
                  }`}
                >
                  <span>
                    {skipFeedback.direction === "back"
                      ? `-${SKIP_SECONDS}s`
                      : `+${SKIP_SECONDS}s`}
                  </span>
                </div>
              )}

              {/* Top Minimal Gradient Bar */}
              <div
                data-player-controls="true"
                className={`pointer-events-none absolute inset-x-0 top-0 z-30 bg-gradient-to-b from-black/65 via-black/20 to-transparent px-4 sm:px-5 pt-3.5 pb-8 flex items-center justify-between gap-3 transition-opacity duration-200 ${
                  showChrome ? "opacity-100" : "opacity-0"
                }`}
              >
                <div
                  className={`flex items-center gap-2 min-w-0 text-white/95 transition-opacity duration-250 ${
                    isPlaying ? "opacity-100" : "opacity-0"
                  }`}
                >
                  <PlayCircle className="h-4 w-4 text-[#FACC15] shrink-0" />
                  <span className="text-xs sm:text-[13px] font-semibold tracking-tight truncate drop-shadow-xs">
                    {lecture.topicNumber} · {lecture.title}
                  </span>
                </div>

                {lecture.nextLecture && (
                  <Link
                    href={lecture.nextLecture.href}
                    title={`Next lecture: ${lecture.nextLecture.title}`}
                    onClick={(e) => e.stopPropagation()}
                    className={`inline-flex items-center gap-1.5 rounded-full bg-black/55 hover:bg-[#FACC15] border border-white/20 hover:border-[#FACC15] px-3 py-1.5 text-[11px] font-semibold text-white/95 hover:text-slate-950 backdrop-blur-md shadow-sm transition-all shrink-0 ${
                      showChrome ? "pointer-events-auto" : "pointer-events-none"
                    }`}
                  >
                    <span>Next Lecture</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                )}
              </div>

              {/* Paused Bottom Dark Vignette Scrim */}
              <div
                aria-hidden="true"
                style={{
                  background:
                    "linear-gradient(to top, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.72) 36%, rgba(0,0,0,0.32) 68%, rgba(0,0,0,0) 100%)",
                }}
                className={`pointer-events-none absolute inset-x-0 bottom-0 h-[62%] z-20 transition-opacity duration-350 ease-out ${
                  showPauseOverlay ? "opacity-100" : "opacity-0"
                }`}
              />

              {/* Bottom Cinematic Controls */}
              <div
                data-player-controls="true"
                onClick={(e) => e.stopPropagation()}
                className={`absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black/85 via-black/45 to-transparent pt-10 pb-3 sm:pb-4 px-3.5 sm:px-5 transition-all duration-200 ${
                  showChrome
                    ? "opacity-100 translate-y-0 pointer-events-auto"
                    : "opacity-0 translate-y-1.5 pointer-events-none"
                }`}
              >
                {/* Paused Title Overlay */}
                <div
                  aria-hidden={!showPauseOverlay}
                  className={`pointer-events-none mb-2.5 sm:mb-3 px-0.5 max-w-2xl transform-gpu transition-all ${
                    showPauseOverlay
                      ? "opacity-100 translate-y-0 duration-320 ease-[cubic-bezier(0.16,1,0.3,1)]"
                      : "opacity-0 translate-y-4 duration-220 ease-in"
                  }`}
                >
                  <h2
                    style={{
                      backgroundImage:
                        "linear-gradient(90deg, rgba(255,255,255,1) 0%, rgba(255,255,255,0.92) 32%, rgba(255,255,255,0.45) 72%, rgba(255,255,255,0.12) 100%)",
                      WebkitBackgroundClip: "text",
                      backgroundClip: "text",
                      color: "transparent",
                    }}
                    className="inline-block max-w-full text-lg sm:text-xl md:text-2xl font-bold tracking-tight leading-snug truncate"
                  >
                    {lecture.title}
                  </h2>
                </div>

                {/* Row 1: Elapsed Time — Golden Scrub Bar — Duration */}
                <div className="flex items-center gap-3 mb-2.5 sm:mb-3">
                  <span className="text-[11px] sm:text-xs font-semibold text-white/95 tabular-nums min-w-[38px] sm:min-w-[44px] text-left">
                    {formatVideoTime(currentTime)}
                  </span>

                  <div
                    ref={scrubTrackRef}
                    role="slider"
                    tabIndex={0}
                    aria-label="Seek video timeline"
                    aria-valuemin={0}
                    aria-valuemax={Math.floor(duration)}
                    aria-valuenow={Math.floor(currentTime)}
                    onPointerDown={handleScrubPointerDown}
                    onPointerMove={handleScrubPointerMove}
                    onPointerUp={handleScrubPointerUp}
                    onPointerLeave={() => {
                      if (!isScrubbing) setHoverPercent(null);
                    }}
                    className="group/scrub relative flex-1 h-5 flex items-center cursor-pointer touch-none"
                  >
                    {hoverPreviewTime !== null && hoverPercent !== null && (
                      <div
                        style={{ left: `${hoverPercent}%` }}
                        className="pointer-events-none absolute -top-7 -translate-x-1/2 rounded-md bg-black/85 border border-white/15 px-2 py-0.5 text-[10px] font-semibold text-[#FEF08A] tabular-nums shadow-md"
                      >
                        {formatVideoTime(hoverPreviewTime)}
                      </div>
                    )}

                    <div className="relative w-full h-[4px] group-hover/scrub:h-[6px] rounded-full bg-white/25 overflow-hidden transition-[height] duration-150">
                      <div
                        style={{ width: `${bufferedPercent}%` }}
                        className="absolute inset-y-0 left-0 bg-white/35 rounded-full"
                      />
                      <div
                        style={{
                          width: `${playedPercent}%`,
                          background:
                            "linear-gradient(90deg, #D97706 0%, #F59E0B 35%, #FACC15 75%, #FEF08A 100%)",
                        }}
                        className="absolute inset-y-0 left-0 rounded-full shadow-[0_0_10px_rgba(250,204,21,0.55)]"
                      />
                      {duration > 0 &&
                        lecture.chapters &&
                        lecture.chapters.map((chapter, idx) => {
                          const pct = Math.min(
                            100,
                            Math.max(
                              0,
                              (chapter.time_seconds / duration) * 100
                            )
                          );
                          return (
                            <span
                              key={`${chapter.time_seconds}-${idx}`}
                              style={{ left: `${pct}%` }}
                              className="pointer-events-none absolute top-0 bottom-0 w-[2px] bg-black/55"
                            />
                          );
                        })}
                    </div>

                    <span
                      style={{ left: `${playedPercent}%` }}
                      className={`pointer-events-none absolute -translate-x-1/2 h-3.5 w-3.5 rounded-full bg-[#FEF08A] ring-2 ring-[#F59E0B] shadow-[0_0_12px_rgba(250,204,21,0.85)] transition-transform duration-150 ${
                        isScrubbing
                          ? "scale-115"
                          : "scale-85 group-hover/scrub:scale-110"
                      }`}
                    />
                  </div>

                  <span className="text-[11px] sm:text-xs font-medium text-white/75 tabular-nums min-w-[38px] sm:min-w-[44px] text-right">
                    {formatVideoTime(duration)}
                  </span>
                </div>

                {/* Row 2: 3-Zone Balanced Control Strip */}
                <div className="grid grid-cols-3 items-center gap-2">
                  {/* Left: Volume */}
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={toggleMute}
                      aria-label={isMuted || volume === 0 ? "Unmute" : "Mute"}
                      title={
                        isMuted || volume === 0 ? "Unmute (M)" : "Mute (M)"
                      }
                      className="h-8 w-8 rounded-full flex items-center justify-center text-white/90 hover:text-[#FACC15] hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                    >
                      {effectiveVolume === 0 ? (
                        <VolumeX className="h-[18px] w-[18px]" />
                      ) : effectiveVolume < 0.5 ? (
                        <Volume1 className="h-[18px] w-[18px]" />
                      ) : (
                        <Volume2 className="h-[18px] w-[18px]" />
                      )}
                    </button>

                    <div className="hidden sm:flex items-center w-20 md:w-24 relative h-5">
                      <div className="relative w-full h-[3.5px] rounded-full bg-white/25 overflow-hidden">
                        <div
                          style={{
                            width: `${Math.round(effectiveVolume * 100)}%`,
                            background:
                              "linear-gradient(90deg, #F59E0B 0%, #FACC15 70%, #FEF08A 100%)",
                          }}
                          className="h-full rounded-full"
                        />
                      </div>
                      <input
                        type="range"
                        aria-label="Volume"
                        min={0}
                        max={1}
                        step={0.02}
                        value={effectiveVolume}
                        onChange={(e) =>
                          handleVolumeChange(Number(e.target.value))
                        }
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      />
                    </div>
                  </div>

                  {/* Center: -5s | Play/Pause | +5s */}
                  <div className="flex items-center justify-center gap-3 sm:gap-5">
                    <button
                      type="button"
                      onClick={() => skipBy(-SKIP_SECONDS)}
                      aria-label={`Rewind ${SKIP_SECONDS} seconds`}
                      title={`Rewind ${SKIP_SECONDS}s (Left Arrow)`}
                      className="h-9 w-9 sm:h-10 sm:w-10 rounded-full flex items-center justify-center text-white/90 hover:text-[#FACC15] hover:bg-white/10 active:scale-95 transition-all cursor-pointer"
                    >
                      <SkipBack5Icon className="h-7 w-7 sm:h-8 sm:w-8" />
                    </button>

                    <button
                      type="button"
                      onClick={togglePlayPause}
                      aria-label={isPlaying ? "Pause lecture" : "Play lecture"}
                      title={isPlaying ? "Pause (Space)" : "Play (Space)"}
                      className="h-11 w-11 sm:h-12 sm:w-12 rounded-full border-2 border-white/90 hover:border-[#FACC15] bg-black/35 hover:bg-[#FACC15]/15 text-white hover:text-[#FEF08A] flex items-center justify-center shadow-[0_0_20px_rgba(0,0,0,0.4)] active:scale-95 transition-all cursor-pointer"
                    >
                      {isPlaying ? (
                        <Pause className="h-5 w-5 fill-current" />
                      ) : (
                        <Play className="h-5 w-5 fill-current translate-x-[1.5px]" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => skipBy(SKIP_SECONDS)}
                      aria-label={`Forward ${SKIP_SECONDS} seconds`}
                      title={`Forward ${SKIP_SECONDS}s (Right Arrow)`}
                      className="h-9 w-9 sm:h-10 sm:w-10 rounded-full flex items-center justify-center text-white/90 hover:text-[#FACC15] hover:bg-white/10 active:scale-95 transition-all cursor-pointer"
                    >
                      <SkipForward5Icon className="h-7 w-7 sm:h-8 sm:w-8" />
                    </button>
                  </div>

                  {/* Right: Speed | HD | PiP | Theater | Fullscreen */}
                  <div className="flex items-center justify-end gap-1 sm:gap-2">
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setSpeedMenuOpen((prev) => !prev)}
                        aria-label="Playback speed"
                        aria-expanded={speedMenuOpen}
                        title="Playback speed"
                        className={`h-8 px-2 rounded-lg inline-flex items-center gap-1 text-[11px] sm:text-xs font-bold tabular-nums transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FACC15]/70 ${
                          playbackRate !== 1 || speedMenuOpen
                            ? "bg-[#FACC15]/20 text-[#FEF08A] border border-[#FACC15]/45"
                            : "text-white/90 hover:text-[#FACC15] hover:bg-white/10 border border-transparent"
                        }`}
                      >
                        <Gauge className="h-3.5 w-3.5 hidden sm:block" />
                        <span>{playbackRate}x</span>
                      </button>

                      <AnimatePresence>
                        {speedMenuOpen && (
                          <motion.div
                            key="desktop-speed-menu"
                            role="menu"
                            aria-label="Select playback speed"
                            initial={{ y: 18, opacity: 0, scale: 0.94 }}
                            animate={{ y: 0, opacity: 1, scale: 1 }}
                            exit={{ y: 14, opacity: 0, scale: 0.94 }}
                            transition={{
                              type: "spring",
                              stiffness: 420,
                              damping: 30,
                              mass: 0.75,
                            }}
                            className="qoncepto-liquid-glass absolute right-0 bottom-11 w-36 overflow-hidden rounded-[20px] p-1.5 text-[#171B2A] dark:text-slate-100 z-40 origin-bottom-right"
                          >
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-x-5 top-0 h-px bg-gradient-to-r from-transparent via-white dark:via-white/25 to-transparent"
                            />
                            <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-900/[0.08] dark:border-white/[0.09] mb-1">
                              Speed
                            </div>
                            <div className="space-y-0.5">
                              {PLAYBACK_SPEEDS.map((rate) => {
                                const isSelected = playbackRate === rate;
                                return (
                                  <button
                                    key={rate}
                                    type="button"
                                    role="menuitemradio"
                                    aria-checked={isSelected}
                                    onClick={() => {
                                      setPlaybackRate(rate);
                                      setSpeedMenuOpen(false);
                                      revealControls();
                                    }}
                                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs transition-all cursor-pointer ${
                                      isSelected
                                        ? "bg-white/85 dark:bg-amber-400/15 border border-amber-400/45 text-[#171B2A] dark:text-[#FEF08A] font-semibold shadow-[0_4px_14px_-4px_rgba(245,158,11,0.22)]"
                                        : "border border-transparent font-medium text-slate-700 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-white/10 hover:text-[#171B2A] dark:hover:text-white"
                                    }`}
                                  >
                                    <span>
                                      {rate === 1 ? "Normal (1x)" : `${rate}x`}
                                    </span>
                                    {isSelected && (
                                      <Check className="h-3.5 w-3.5 text-amber-600 dark:text-[#FACC15]" />
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>

                    <button
                      type="button"
                      disabled
                      aria-label="Adaptive quality disabled"
                      title="Adaptive bitrate quality — coming soon"
                      className="hidden sm:inline-flex h-6 px-1.5 rounded border border-white/25 bg-white/5 text-[9.5px] font-extrabold tracking-wider text-white/35 items-center justify-center cursor-not-allowed"
                    >
                      HD
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleEnterPip()}
                      aria-label="Picture-in-Picture mode"
                      title="Picture-in-Picture (glide to corner)"
                      className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-white/90 hover:text-[#FACC15] hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <PictureInPicture2 className="h-[18px] w-[18px]" />
                    </button>

                    {activeDock?.onToggleTheaterMode && !isFullscreen && (
                      <button
                        type="button"
                        onClick={() => {
                          activeDock.onToggleTheaterMode?.();
                          revealControls();
                        }}
                        aria-label={
                          isTheaterMode
                            ? "Exit wide theater view"
                            : "Wide theater view"
                        }
                        title={
                          isTheaterMode ? "Default size" : "Wide theater size"
                        }
                        className={`hidden md:inline-flex h-8 w-8 rounded-lg items-center justify-center transition-colors cursor-pointer ${
                          isTheaterMode
                            ? "text-[#FACC15] bg-[#FACC15]/15"
                            : "text-white/85 hover:text-[#FACC15] hover:bg-white/10"
                        }`}
                      >
                        <RectangleHorizontal className="h-[18px] w-[18px]" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void toggleFullscreen()}
                      aria-label={
                        isFullscreen ? "Exit fullscreen" : "Enter fullscreen"
                      }
                      title={
                        isFullscreen ? "Exit Fullscreen (F)" : "Fullscreen (F)"
                      }
                      className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-white/90 hover:text-[#FACC15] hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      {isFullscreen ? (
                        <Minimize2 className="h-[18px] w-[18px]" />
                      ) : (
                        <Maximize2 className="h-[18px] w-[18px]" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
