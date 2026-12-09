"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import Hls from "hls.js";
import {
  GripHorizontal,
  Loader2,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { issueTopicDrmTicket } from "@/app/app/subjects/[subjectId]/notes/actions";
import { useVideoPip } from "./VideoPipContext";

const EDGE_MARGIN = 16;
const TOP_SAFE_MARGIN = 72;
const MIN_PIP_WIDTH = 260;
const MAX_PIP_WIDTH = 720;
const SKIP_SECONDS = 5;

type ResizeEdge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

interface PipRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function getDefaultWidth(viewportW: number): number {
  const ideal = viewportW < 640 ? Math.min(312, viewportW - 24) : 400;
  return Math.max(
    MIN_PIP_WIDTH,
    Math.min(ideal, viewportW - EDGE_MARGIN * 2)
  );
}

function clampWidthForViewport(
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
  const width = Math.round(Math.min(maxAllowed, Math.max(MIN_PIP_WIDTH, rawWidth)));
  const height = Math.round((width * 9) / 16);
  return { width, height };
}

/**
 * Projects any coordinate strictly onto the nearest viewport border or corner
 * (left, right, top, or bottom) so the floating window never sits in the center.
 */
function snapRectToNearestBorder(
  rect: PipRect,
  viewportW: number,
  viewportH: number
): PipRect {
  const { width, height } = clampWidthForViewport(
    rect.width,
    viewportW,
    viewportH
  );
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
    let y = clampedY;
    if (distTop <= cornerMagnet) y = minY;
    else if (distBottom <= cornerMagnet) y = maxY;
    return { x: minX, y, width, height };
  }
  if (minDist === distRight) {
    let y = clampedY;
    if (distTop <= cornerMagnet) y = minY;
    else if (distBottom <= cornerMagnet) y = maxY;
    return { x: maxX, y, width, height };
  }
  if (minDist === distTop) {
    let x = clampedX;
    if (distLeft <= cornerMagnet) x = minX;
    else if (distRight <= cornerMagnet) x = maxX;
    return { x, y: minY, width, height };
  }

  let x = clampedX;
  if (distLeft <= cornerMagnet) x = minX;
  else if (distRight <= cornerMagnet) x = maxX;
  return { x, y: maxY, width, height };
}

function formatMiniTime(totalSeconds: number): string {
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

export function FloatingPipPlayer() {
  const pip = useVideoPip();
  const router = useRouter();
  const pathname = usePathname();
  const session = pip?.session ?? null;

  const [rect, setRect] = useState<PipRect>(() => {
    if (typeof window === "undefined") {
      return { x: EDGE_MARGIN, y: TOP_SAFE_MARGIN, width: 400, height: 225 };
    }
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = getDefaultWidth(vw);
    const height = Math.round((width * 9) / 16);
    return {
      x: Math.max(EDGE_MARGIN, vw - width - EDGE_MARGIN),
      y: Math.max(TOP_SAFE_MARGIN, vh - height - EDGE_MARGIN),
      width,
      height,
    };
  });
  const [videoMounted, setVideoMounted] = useState(false);
  const [resolvedStream, setResolvedStream] = useState<{
    sessionId: number;
    url: string;
    isHls: boolean;
  } | null>(null);
  const [interactionMode, setInteractionMode] = useState<
    "idle" | "dragging" | "resizing"
  >("idle");
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [watermarkPos, setWatermarkPos] = useState({ top: 14, left: 52 });

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const handleVideoRef = useCallback((node: HTMLVideoElement | null) => {
    videoRef.current = node;
    setVideoMounted(Boolean(node));
  }, []);
  const hlsRef = useRef<Hls | null>(null);
  const rectRef = useRef<PipRect>(rect);
  const sessionRef = useRef(session);
  const pipRef = useRef(pip);
  const refreshedTokenForSessionRef = useRef<number | null>(null);
  const dragStateRef = useRef<{
    pointerX: number;
    pointerY: number;
    startRect: PipRect;
    moved: boolean;
  } | null>(null);
  const resizeStateRef = useRef<{
    edge: ResizeEdge;
    pointerX: number;
    pointerY: number;
    startRect: PipRect;
  } | null>(null);

  useEffect(() => {
    rectRef.current = rect;
  }, [rect]);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    pipRef.current = pip;
  }, [pip]);

  const activeSessionId = session?.sessionId ?? null;
  const activeStreamUrl =
    resolvedStream && resolvedStream.sessionId === activeSessionId
      ? resolvedStream.url
      : (session?.streamUrl ?? null);
  const activeIsHls =
    resolvedStream && resolvedStream.sessionId === activeSessionId
      ? resolvedStream.isHls
      : Boolean(session?.isHls);

  // Re-snap cleanly on viewport resize
  useEffect(() => {
    if (!activeSessionId || typeof window === "undefined") return;

    const handleResize = () => {
      setRect((prev) =>
        snapRectToNearestBorder(prev, window.innerWidth, window.innerHeight)
      );
    };

    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [activeSessionId]);

  // Attach HLS / MP4 stream strictly once the <video> element is mounted for this sessionId.
  // Never re-runs on time updates, mouse movement, drag, resize, or play/pause.
  useEffect(() => {
    const videoEl = videoRef.current;
    const snap = sessionRef.current;
    if (!videoMounted || !videoEl || !activeSessionId || !activeStreamUrl || !snap) return;

    let appliedInitialSeek = false;
    const startTime =
      pipRef.current?.getLivePlayback().currentTime || snap.initialTime || 0;
    const shouldAutoPlay = snap.initialPlaying;

    queueMicrotask(() => {
      setIsMuted(snap.initialMuted);
      setCurrentTime(startTime);
      setIsPlaying(shouldAutoPlay);
      setIsBuffering(true);
    });

    const applyInitialPlayback = () => {
      if (appliedInitialSeek) return;
      appliedInitialSeek = true;
      videoEl.volume = snap.initialVolume;
      videoEl.muted = snap.initialMuted;
      videoEl.playbackRate = snap.initialPlaybackRate;
      if (startTime > 0 && Number.isFinite(startTime)) {
        try {
          videoEl.currentTime = startTime;
        } catch {
          // Ignore seek before metadata
        }
      }
      if (shouldAutoPlay) {
        void videoEl.play().catch(() => {
          setIsPlaying(false);
          setIsBuffering(false);
        });
      } else {
        setIsBuffering(false);
      }
    };

    videoEl.addEventListener("loadedmetadata", applyInitialPlayback, {
      once: true,
    });

    if (!activeIsHls) {
      videoEl.src = activeStreamUrl;
      return () => {
        videoEl.removeEventListener("loadedmetadata", applyInitialPlayback);
        videoEl.pause();
        videoEl.removeAttribute("src");
        videoEl.load();
      };
    }

    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        startPosition: startTime > 0 ? startTime : -1,
        xhrSetup: (xhr) => {
          xhr.withCredentials = true;
        },
      });
      hlsRef.current = hls;

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        applyInitialPlayback();
      });

      // Auto-mint a fresh DRM ticket once if the original 120s signed playlist URL expired
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (
          data.fatal &&
          data.type === Hls.ErrorTypes.NETWORK_ERROR &&
          refreshedTokenForSessionRef.current !== activeSessionId
        ) {
          refreshedTokenForSessionRef.current = activeSessionId;
          void issueTopicDrmTicket(snap.topicId, "video", {
            subjectId: snap.subjectId,
            unitId: snap.unitId,
          }).then((res) => {
            if (res.ok && res.url) {
              setResolvedStream({
                sessionId: activeSessionId,
                url: res.url,
                isHls: Boolean(res.isHls),
              });
            }
          });
        }
      });

      hls.loadSource(activeStreamUrl);
      hls.attachMedia(videoEl);

      return () => {
        videoEl.removeEventListener("loadedmetadata", applyInitialPlayback);
        hlsRef.current = null;
        hls.destroy();
      };
    }

    if (videoEl.canPlayType("application/vnd.apple.mpegurl")) {
      videoEl.src = activeStreamUrl;
    }

    return () => {
      videoEl.removeEventListener("loadedmetadata", applyInitialPlayback);
    };
  }, [videoMounted, activeSessionId, activeStreamUrl, activeIsHls]);

  // Moving forensic watermark inside PiP
  useEffect(() => {
    if (!activeSessionId) return;
    const move = () => {
      setWatermarkPos({
        top: Math.floor(14 + Math.random() * 52),
        left: Math.floor(10 + Math.random() * 44),
      });
    };
    move();
    const timer = window.setInterval(move, 17000);
    return () => window.clearInterval(timer);
  }, [activeSessionId]);

  // Watch-hour telemetry heartbeat while playing in PiP
  const pipTopicId = session?.topicId ?? null;
  const pipStudentId = session?.studentId ?? null;
  useEffect(() => {
    if (!activeSessionId || !pipTopicId || !pipStudentId) return;
    const supabase = createBrowserSupabaseClient();
    const timer = window.setInterval(() => {
      const videoEl = videoRef.current;
      if (!videoEl || videoEl.paused || videoEl.ended || document.hidden) {
        return;
      }
      void supabase
        .rpc("log_watch_heartbeat", { p_video_id: pipTopicId })
        .then(
          () => {},
          () => {}
        );
    }, 30000);
    return () => window.clearInterval(timer);
  }, [activeSessionId, pipTopicId, pipStudentId]);

  const handleTogglePlay = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused || el.ended) {
      void el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, []);

  const handleSkip = useCallback(
    (delta: number) => {
      const el = videoRef.current;
      if (!el) return;
      const maxT =
        Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
      const next = Math.min(
        Math.max(0, el.currentTime + delta),
        maxT > 0 ? maxT : Math.max(0, el.currentTime + delta)
      );
      el.currentTime = next;
      setCurrentTime(next);
      pip?.reportLivePlayback({ currentTime: next });
    },
    [duration, pip]
  );

  const handleToggleMute = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    const nextMuted = !el.muted;
    el.muted = nextMuted;
    setIsMuted(nextMuted);
  }, []);

  const handleRestoreToWatchPage = useCallback(() => {
    const active = sessionRef.current;
    if (!active || !pip) return;
    const el = videoRef.current;
    pip.saveRestoreSnapshot(active.topicId, {
      currentTime: el ? el.currentTime : currentTime,
      isPlaying: el ? !el.paused && !el.ended : isPlaying,
      playbackRate: el ? el.playbackRate : active.initialPlaybackRate,
    });
    const targetUrl = active.watchHref;
    pip.closePip();
    if (pathname !== targetUrl) {
      router.push(targetUrl);
    }
  }, [pip, currentTime, isPlaying, pathname, router]);

  // ---------------------------------------------------------------------------
  // Dragging (Body -> Smooth Glide, Snaps Strictly to Nearest Viewport Border)
  // ---------------------------------------------------------------------------
  const handleDragPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (
      (e.target as HTMLElement).closest("[data-pip-action='true']") ||
      (e.target as HTMLElement).closest("[data-pip-resize='true']")
    ) {
      return;
    }
    const current = rectRef.current;
    if (!current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      startRect: current,
      moved: false,
    };
    setInteractionMode("dragging");
  };

  const handleDragPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.pointerX;
    const dy = e.clientY - drag.pointerY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
      drag.moved = true;
    }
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
    setRect((prev) => ({ ...prev, x, y }));
  };

  const handleDragPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragStateRef.current = null;
    setInteractionMode("idle");

    if (!drag.moved) return;
    const current = rectRef.current;
    if (!current) return;
    setRect(
      snapRectToNearestBorder(current, window.innerWidth, window.innerHeight)
    );
  };

  // ---------------------------------------------------------------------------
  // Edge & Corner Resizing (Preserves exact 16:9 ratio, anchors opposite edge)
  // ---------------------------------------------------------------------------
  const handleResizePointerDown =
    (edge: ResizeEdge) => (e: ReactPointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      const current = rectRef.current;
      if (!current) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      resizeStateRef.current = {
        edge,
        pointerX: e.clientX,
        pointerY: e.clientY,
        startRect: current,
      };
      setInteractionMode("resizing");
    };

  const handleResizePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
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

    const { width, height } = clampWidthForViewport(desiredWidth, vw, vh);

    // Anchor opposite edge so dragging feels rock-solid and native
    let x = startRect.x;
    let y = startRect.y;

    if (edge.includes("w")) {
      x = startRect.x + (startRect.width - width);
    }
    if (edge.includes("n")) {
      y = startRect.y + (startRect.height - height);
    }

    const minX = EDGE_MARGIN;
    const maxX = Math.max(minX, vw - width - EDGE_MARGIN);
    const minY = Math.min(
      TOP_SAFE_MARGIN,
      Math.max(EDGE_MARGIN, vh - height - EDGE_MARGIN)
    );
    const maxY = Math.max(minY, vh - height - EDGE_MARGIN);

    setRect({
      x: Math.min(maxX, Math.max(minX, x)),
      y: Math.min(maxY, Math.max(minY, y)),
      width,
      height,
    });
  };

  const handleResizePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!resizeStateRef.current) return;
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    resizeStateRef.current = null;
    setInteractionMode("idle");

    const current = rectRef.current;
    if (!current) return;
    setRect(
      snapRectToNearestBorder(current, window.innerWidth, window.innerHeight)
    );
  };

  if (!session) return null;

  const progressPct =
    duration > 0
      ? Math.min(100, Math.max(0, (currentTime / duration) * 100))
      : 0;

  return (
    <div
      role="dialog"
      aria-label={`Picture in picture: ${session.title}`}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={handleDragPointerDown}
      onPointerMove={handleDragPointerMove}
      onPointerUp={handleDragPointerUp}
      style={{
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        left: `${rect.x}px`,
        top: `${rect.y}px`,
      }}
      className={`group/pip fixed z-[80] rounded-2xl overflow-hidden bg-black shadow-[0_24px_60px_-10px_rgba(15,23,42,0.55)] ring-1 ring-white/20 select-none touch-none ${
        interactionMode === "dragging"
          ? "cursor-grabbing shadow-[0_30px_70px_-8px_rgba(15,23,42,0.7)]"
          : interactionMode === "resizing"
            ? ""
            : "cursor-grab transition-[left,top,width,height] duration-220 ease-[cubic-bezier(0.22,1,0.36,1)]"
      }`}
    >
      {/* 4 Edge + 4 Corner Dynamic Resize Handles */}
      {(
        [
          {
            edge: "n" as ResizeEdge,
            cls: "top-0 inset-x-3 h-2 cursor-ns-resize",
          },
          {
            edge: "s" as ResizeEdge,
            cls: "bottom-0 inset-x-3 h-2 cursor-ns-resize",
          },
          {
            edge: "w" as ResizeEdge,
            cls: "left-0 inset-y-3 w-2 cursor-ew-resize",
          },
          {
            edge: "e" as ResizeEdge,
            cls: "right-0 inset-y-3 w-2 cursor-ew-resize",
          },
          {
            edge: "nw" as ResizeEdge,
            cls: "top-0 left-0 w-3.5 h-3.5 cursor-nwse-resize",
          },
          {
            edge: "ne" as ResizeEdge,
            cls: "top-0 right-0 w-3.5 h-3.5 cursor-nesw-resize",
          },
          {
            edge: "sw" as ResizeEdge,
            cls: "bottom-0 left-0 w-3.5 h-3.5 cursor-nesw-resize",
          },
          {
            edge: "se" as ResizeEdge,
            cls: "bottom-0 right-0 w-3.5 h-3.5 cursor-nwse-resize",
          },
        ] as const
      ).map(({ edge, cls }) => (
        <div
          key={edge}
          data-pip-resize="true"
          onPointerDown={handleResizePointerDown(edge)}
          onPointerMove={handleResizePointerMove}
          onPointerUp={handleResizePointerUp}
          className={`absolute z-40 ${cls}`}
        />
      ))}

      {/* Video Media Element (Never reloaded on mouse movement or time updates) */}
      <video
        ref={handleVideoRef}
        playsInline
        poster={session.posterUrl || undefined}
        crossOrigin="use-credentials"
        controlsList="nodownload noremoteplayback"
        disablePictureInPicture
        onContextMenu={(e) => e.preventDefault()}
        onDurationChange={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => {
          const t = e.currentTarget.currentTime;
          setCurrentTime(t);
          pip?.reportLivePlayback({ currentTime: t });
        }}
        onSeeked={(e) => {
          const t = e.currentTarget.currentTime;
          setCurrentTime(t);
          pip?.reportLivePlayback({ currentTime: t });
        }}
        onPlay={() => {
          setIsPlaying(true);
          setIsBuffering(false);
          pip?.reportLivePlayback({ isPlaying: true });
        }}
        onPause={() => {
          setIsPlaying(false);
          pip?.reportLivePlayback({ isPlaying: false });
        }}
        onEnded={() => {
          setIsPlaying(false);
          pip?.reportLivePlayback({ isPlaying: false });
        }}
        onWaiting={() => setIsBuffering(true)}
        onPlaying={() => setIsBuffering(false)}
        onCanPlay={() => setIsBuffering(false)}
        className="w-full h-full object-contain bg-black pointer-events-none"
      />

      {/* Compact Forensic Watermark */}
      <div
        style={{
          top: `${watermarkPos.top}%`,
          left: `${watermarkPos.left}%`,
        }}
        className="pointer-events-none absolute z-10 px-1.5 py-0.5 rounded bg-black/35 text-white/35 text-[9px] font-mono select-none transition-all duration-700"
      >
        {session.studentEmail || session.studentName || "Qoncepto"}
      </div>

      {/* Buffering Indicator */}
      {isBuffering && isPlaying && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-[#FACC15]" />
        </div>
      )}

      {/* Top Drag & Action Bar */}
      <div className="absolute inset-x-0 top-0 z-30 bg-gradient-to-b from-black/80 via-black/35 to-transparent px-3 pt-2.5 pb-6 flex items-center justify-between gap-2 opacity-0 group-hover/pip:opacity-100 focus-within:opacity-100 transition-opacity duration-150">
        <div className="flex items-center gap-1.5 min-w-0 text-white/90">
          <GripHorizontal className="h-3.5 w-3.5 text-white/55 shrink-0" />
          <span className="text-[11px] font-semibold truncate">
            {session.topicNumber} · {session.title}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-pip-action="true"
            onClick={handleRestoreToWatchPage}
            title="Return to full player"
            aria-label="Return to full player"
            className="h-7 w-7 rounded-full bg-black/45 hover:bg-[#FACC15] text-white hover:text-slate-950 flex items-center justify-center transition-colors cursor-pointer"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            data-pip-action="true"
            onClick={() => pip?.closePip()}
            title="Close Picture-in-Picture"
            aria-label="Close Picture-in-Picture"
            className="h-7 w-7 rounded-full bg-black/45 hover:bg-rose-500 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Bottom Mini Controls + Golden-Yellow Progress Bar */}
      <div className="absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black/90 via-black/55 to-transparent pt-7 pb-2.5 px-3 opacity-0 group-hover/pip:opacity-100 focus-within:opacity-100 transition-opacity duration-150">
        {/* Progress Scrubber */}
        <div
          data-pip-action="true"
          onClick={(e) => {
            const el = videoRef.current;
            if (!el || duration <= 0) return;
            const rectBox = e.currentTarget.getBoundingClientRect();
            const ratio = Math.min(
              1,
              Math.max(0, (e.clientX - rectBox.left) / rectBox.width)
            );
            el.currentTime = ratio * duration;
            setCurrentTime(ratio * duration);
            pip?.reportLivePlayback({ currentTime: ratio * duration });
          }}
          className="w-full h-3 flex items-center cursor-pointer mb-1.5"
        >
          <div className="w-full h-[3.5px] rounded-full bg-white/25 overflow-hidden">
            <div
              style={{
                width: `${progressPct}%`,
                background:
                  "linear-gradient(90deg, #D97706 0%, #F59E0B 40%, #FACC15 80%, #FEF08A 100%)",
              }}
              className="h-full rounded-full"
            />
          </div>
        </div>

        {/* Mini Control Row */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              data-pip-action="true"
              onClick={handleToggleMute}
              aria-label={isMuted ? "Unmute" : "Mute"}
              className="h-7 w-7 rounded-full flex items-center justify-center text-white/90 hover:text-[#FACC15] hover:bg-white/10 transition-colors cursor-pointer"
            >
              {isMuted ? (
                <VolumeX className="h-3.5 w-3.5" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}
            </button>
            <span className="font-mono text-[10px] text-white/80 tabular-nums">
              {formatMiniTime(currentTime)} / {formatMiniTime(duration)}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-pip-action="true"
              onClick={() => handleSkip(-SKIP_SECONDS)}
              aria-label="Rewind 5 seconds"
              className="h-7 w-7 rounded-full flex items-center justify-center text-white/85 hover:text-[#FACC15] hover:bg-white/10 transition-colors cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              data-pip-action="true"
              onClick={handleTogglePlay}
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
              onClick={() => handleSkip(SKIP_SECONDS)}
              aria-label="Forward 5 seconds"
              className="h-7 w-7 rounded-full flex items-center justify-center text-white/85 hover:text-[#FACC15] hover:bg-white/10 transition-colors cursor-pointer"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Ultra-slim always-visible bottom yellow progress hairline when not hovering */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] bg-white/15 group-hover/pip:opacity-0 transition-opacity duration-150">
        <div
          style={{
            width: `${progressPct}%`,
            background: "linear-gradient(90deg, #F59E0B 0%, #FACC15 100%)",
          }}
          className="h-full"
        />
      </div>
    </div>
  );
}
