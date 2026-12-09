"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import Link from "next/link";
import Hls from "hls.js";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Gauge,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  PictureInPicture2,
  Play,
  PlayCircle,
  RectangleHorizontal,
  RefreshCw,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { NoteUnit, Topic } from "@/components/notes/UnitSection";
import { issueTopicDrmTicket } from "@/app/app/subjects/[subjectId]/notes/actions";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { useVideoPip } from "./VideoPipContext";

type SecureVideoPlayerProps = {
  subjectId: string;
  studentId?: string;
  studentName?: string;
  studentEmail?: string;
  unit: NoteUnit;
  topic: Topic | null;
  previousLecture?: { href: string; title: string } | null;
  nextLecture?: { href: string; title: string } | null;
  isTheaterMode?: boolean;
  onToggleTheaterMode?: () => void;
  seekRequest?: { timeSeconds: number; seq: number } | null;
};

const SKIP_SECONDS = 5;
const PLAYBACK_SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;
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

/**
 * Clean circular skip-backward 5s icon matching the minimalist cinema player style.
 */
function SkipBack5Icon({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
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

/**
 * Clean circular skip-forward 5s icon matching the minimalist cinema player style.
 */
function SkipForward5Icon({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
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

export function SecureVideoPlayer({
  subjectId,
  studentId,
  studentName = "Student",
  studentEmail = "",
  unit,
  topic,
  previousLecture = null,
  nextLecture = null,
  isTheaterMode = false,
  onToggleTheaterMode,
  seekRequest,
}: SecureVideoPlayerProps) {
  const pip = useVideoPip();
  const isThisTopicInPip = Boolean(
    topic?.id && pip?.session?.topicId === topic.id
  );
  // Stream & DRM states
  const [videoStreamUrl, setVideoStreamUrl] = useState<string | null>(null);
  const [isVideoHls, setIsVideoHls] = useState(false);
  const [isVideoLoading, setIsVideoLoading] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Playback states
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Interactive chrome states
  const [controlsVisible, setControlsVisible] = useState(true);
  const [speedMenuOpen, setSpeedMenuOpen] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [hoverPercent, setHoverPercent] = useState<number | null>(null);
  const [skipFeedback, setSkipFeedback] = useState<{
    direction: "back" | "forward";
    seq: number;
  } | null>(null);

  // Forensic moving watermark
  const [watermarkPos, setWatermarkPos] = useState({ top: 14, left: 58 });
  const [watermarkTime, setWatermarkTime] = useState("");

  // Refs
  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const fsStageRef = useRef<HTMLDivElement | null>(null);
  const videoElementRef = useRef<HTMLVideoElement | null>(null);
  const scrubTrackRef = useRef<HTMLDivElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hideControlsTimerRef = useRef<number | null>(null);
  const skipFeedbackTimerRef = useRef<number | null>(null);
  const lastNonZeroVolumeRef = useRef<number>(1);
  const autoPlayAttemptedForUrlRef = useRef<string | null>(null);
  const pipRef = useRef(pip);
  const preFullscreenRectRef = useRef<DOMRect | null>(null);
  const prevFullscreenRef = useRef(false);
  const fsAnimationRef = useRef<Animation | null>(null);
  const fsEnterRafRef = useRef<number | null>(null);
  const pendingRestoreRef = useRef<{
    currentTime: number;
    isPlaying: boolean;
    playbackRate: number;
  } | null>(null);

  const topicHasVideo = Boolean(topic?.has_video);
  const topicId = topic?.id ?? null;

  useEffect(() => {
    pipRef.current = pip;
  }, [pip]);

  const attemptAutoPlay = useCallback(
    (el: HTMLVideoElement, streamUrl: string) => {
      if (autoPlayAttemptedForUrlRef.current === streamUrl) return;
      autoPlayAttemptedForUrlRef.current = streamUrl;

      // Close any other topic's floating PiP session so audio never overlaps
      const currentPip = pipRef.current;
      if (currentPip?.session && currentPip.session.topicId !== topicId) {
        currentPip.closePip();
      }

      setIsBuffering(true);
      const playPromise = el.play();
      if (playPromise !== undefined) {
        playPromise.catch((err: unknown) => {
          const errName =
            err && typeof err === "object" && "name" in err
              ? String((err as { name?: unknown }).name)
              : "";
          // If the browser blocks unmuted autoplay (e.g. direct URL load without prior click),
          // fall back to muted autoplay so the lecture still starts immediately.
          if (errName === "NotAllowedError" && !el.muted) {
            el.muted = true;
            setIsMuted(true);
            void el.play().catch(() => {
              setIsBuffering(false);
            });
            return;
          }
          setIsBuffering(false);
        });
      }
    },
    [topicId]
  );

  // Pick up playback snapshot when returning from Picture-in-Picture back to this topic
  useEffect(() => {
    if (!topicId || !pip || isThisTopicInPip) return;
    const snap = pip.consumeRestoreSnapshot(topicId);
    if (!snap) return;
    pendingRestoreRef.current = snap;
    queueMicrotask(() => {
      setPlaybackRate(snap.playbackRate);
      setCurrentTime(snap.currentTime);
    });
    const el = videoElementRef.current;
    if (el && el.readyState >= 1) {
      el.playbackRate = snap.playbackRate;
      el.currentTime = snap.currentTime;
      if (snap.isPlaying) {
        void el.play().catch(() => {});
      }
      pendingRestoreRef.current = null;
    }
  }, [topicId, pip, isThisTopicInPip]);

  const handleEnterPip = useCallback(async () => {
    if (!topic || !videoStreamUrl || !pip) return;
    const el = videoElementRef.current;
    const resumeTime = el ? el.currentTime : currentTime;
    const wasPlaying = el ? !el.paused && !el.ended : isPlaying;

    // Exit native fullscreen first if active so the floating PiP sits cleanly on the workspace
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
    }

    if (el && !el.paused) {
      el.pause();
    }

    setSpeedMenuOpen(false);
    pip.openPip({
      subjectId,
      unitId: unit.id,
      unitNumber: unit.unit_number,
      unitTitle: unit.title,
      topicId: topic.id,
      topicNumber: topic.topic_number,
      title: topic.video_title || topic.title,
      watchHref: `/app/subjects/${subjectId}/videos/${unit.unit_number}/${topic.id}`,
      streamUrl: videoStreamUrl,
      isHls: isVideoHls,
      posterUrl: topic.video_thumbnail_url,
      initialTime: resumeTime,
      initialPlaying: wasPlaying,
      initialVolume: volume,
      initialMuted: isMuted,
      initialPlaybackRate: playbackRate,
      studentId,
      studentName,
      studentEmail,
    });
  }, [
    topic,
    videoStreamUrl,
    pip,
    currentTime,
    isPlaying,
    subjectId,
    unit.id,
    unit.unit_number,
    unit.title,
    isVideoHls,
    volume,
    isMuted,
    playbackRate,
    studentId,
    studentName,
    studentEmail,
  ]);

  // Issue a subject- and unit-scoped DRM video ticket for the active topic
  useEffect(() => {
    if (!topicId || !topicHasVideo) {
      autoPlayAttemptedForUrlRef.current = null;
      queueMicrotask(() => {
        setVideoStreamUrl(null);
        setIsVideoHls(false);
        setVideoError(null);
        setIsVideoLoading(false);
        setIsPlaying(false);
        setIsBuffering(false);
        setCurrentTime(0);
        setDuration(0);
        setBufferedEnd(0);
      });
      return;
    }

    let cancelled = false;
    autoPlayAttemptedForUrlRef.current = null;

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

      issueTopicDrmTicket(topicId, "video", {
        subjectId,
        unitId: unit.id,
      })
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
  }, [topicId, topicHasVideo, subjectId, unit.id, reloadNonce]);

  // Attach HLS.js adaptive stream (automatic ABR under the hood) or native Safari HLS / MP4
  useEffect(() => {
    const videoEl = videoElementRef.current;
    if (!videoEl || !videoStreamUrl || isVideoLoading || isThisTopicInPip) {
      return;
    }

    if (!isVideoHls) {
      videoEl.src = videoStreamUrl;
      return;
    }

    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        xhrSetup: (xhr) => {
          xhr.withCredentials = true;
        },
      });
      hlsRef.current = hls;

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (!pendingRestoreRef.current) {
          attemptAutoPlay(videoEl, videoStreamUrl);
        }
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          setVideoError(
            "Stream interrupted or unavailable. Click Retry to refresh your protected session."
          );
        }
      });

      hls.loadSource(videoStreamUrl);
      hls.attachMedia(videoEl);

      return () => {
        hlsRef.current = null;
        hls.destroy();
      };
    }

    if (videoEl.canPlayType("application/vnd.apple.mpegurl")) {
      videoEl.src = videoStreamUrl;
    }
  }, [
    videoStreamUrl,
    isVideoHls,
    isVideoLoading,
    isThisTopicInPip,
    attemptAutoPlay,
  ]);

  // Sync playback rate & volume onto `<video>` element
  useEffect(() => {
    const videoEl = videoElementRef.current;
    if (!videoEl) return;
    videoEl.playbackRate = playbackRate;
  }, [playbackRate, videoStreamUrl]);

  useEffect(() => {
    const videoEl = videoElementRef.current;
    if (!videoEl) return;
    videoEl.volume = volume;
    videoEl.muted = isMuted;
  }, [volume, isMuted, videoStreamUrl]);

  // Listen to native fullscreen state changes
  useEffect(() => {
    const onFullscreenChange = () => {
      const fsElement = document.fullscreenElement;
      setIsFullscreen(Boolean(fsElement && fsElement === playerContainerRef.current));
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
    };
  }, []);

  // Smooth GPU-composited FLIP animation when entering or exiting fullscreen (including Esc key)
  useIsomorphicLayoutEffect(() => {
    if (prevFullscreenRef.current === isFullscreen) return;
    prevFullscreenRef.current = isFullscreen;

    const container = playerContainerRef.current;
    const stage = fsStageRef.current;
    if (!container || !stage || typeof stage.animate !== "function") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    if (fsEnterRafRef.current !== null) {
      window.cancelAnimationFrame(fsEnterRafRef.current);
      fsEnterRafRef.current = null;
    }
    if (fsAnimationRef.current) {
      fsAnimationRef.current.cancel();
      fsAnimationRef.current = null;
    }
    stage.style.opacity = "";

    if (isFullscreen) {
      // Entering fullscreen: animate the INNER `stage` wrapper, NOT the `:fullscreen` host.
      // Chromium/W3C UA stylesheet enforces `:fullscreen { transform: none !important; }` on the
      // fullscreen root element itself, whereas a child wrapper animates freely on the GPU.
      const first = preFullscreenRectRef.current;
      preFullscreenRectRef.current = null;

      const runEnterAnimation = (targetRect: DOMRect) => {
        if (targetRect.width <= 0 || targetRect.height <= 0) {
          stage.style.opacity = "";
          return;
        }

        let dx = 0;
        let dy = 0;
        let scale = 0.88;

        if (
          first &&
          first.width > 0 &&
          first.height > 0 &&
          targetRect.width > first.width * 1.02
        ) {
          dx =
            first.left +
            first.width / 2 -
            (targetRect.left + targetRect.width / 2);
          dy =
            first.top +
            first.height / 2 -
            (targetRect.top + targetRect.height / 2);
          const rawScale = Math.min(
            first.width / targetRect.width,
            first.height / targetRect.height
          );
          scale = Math.min(0.92, Math.max(0.45, rawScale));
        }

        stage.style.opacity = "";
        stage.style.willChange = "transform, opacity, border-radius";

        // `delay: 40` + `fill: "backwards"` holds the inline FLIP start frame cleanly across
        // the OS fullscreen window switch so the full expansion glide is visibly painted.
        const anim = stage.animate(
          [
            {
              transform: `translate3d(${dx}px, ${dy}px, 0) scale(${scale})`,
              borderRadius: "16px",
              opacity: 0.78,
            },
            {
              transform: "translate3d(0, 0, 0) scale(1)",
              borderRadius: "0px",
              opacity: 1,
            },
          ],
          {
            delay: 40,
            duration: 340,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
            fill: "backwards",
          }
        );

        fsAnimationRef.current = anim;
        const cleanup = () => {
          if (fsAnimationRef.current === anim) {
            fsAnimationRef.current = null;
          }
          stage.style.willChange = "";
        };
        anim.onfinish = cleanup;
        anim.oncancel = cleanup;
      };

      const initialRect = stage.getBoundingClientRect();
      // On Windows Chrome, fullscreenchange can fire 1 frame before the OS window finishes expanding.
      if (first && initialRect.width <= first.width * 1.02) {
        stage.style.opacity = "0";
        fsEnterRafRef.current = window.requestAnimationFrame(() => {
          fsEnterRafRef.current = null;
          runEnterAnimation(stage.getBoundingClientRect());
        });
      } else {
        runEnterAnimation(initialRect);
      }
    } else {
      // Exiting fullscreen: `container` is no longer `:fullscreen`, so it glides freely above the page
      const lastRect = container.getBoundingClientRect();
      if (lastRect.width <= 0 || lastRect.height <= 0) return;

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const dx = vw / 2 - (lastRect.left + lastRect.width / 2);
      const dy = vh / 2 - (lastRect.top + lastRect.height / 2);
      const rawScale = Math.min(vw / lastRect.width, vh / lastRect.height);
      const scale = Math.min(2.15, Math.max(1.06, rawScale));

      container.style.zIndex = "50";
      container.style.willChange = "transform, border-radius";

      const anim = container.animate(
        [
          {
            transform: `translate3d(${dx}px, ${dy}px, 0) scale(${scale})`,
            borderRadius: "0px",
            boxShadow: "0 28px 80px rgba(0, 0, 0, 0.45)",
          },
          {
            transform: "translate3d(0, 0, 0) scale(1)",
            borderRadius: "16px",
            boxShadow: "0 18px 48px -14px rgba(15, 23, 42, 0.35)",
          },
        ],
        {
          duration: 300,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          fill: "none",
        }
      );

      fsAnimationRef.current = anim;
      const cleanup = () => {
        if (fsAnimationRef.current === anim) {
          fsAnimationRef.current = null;
        }
        container.style.zIndex = "";
        container.style.willChange = "";
      };
      anim.onfinish = cleanup;
      anim.oncancel = cleanup;
    }
  }, [isFullscreen]);

  // Auto-hide controls cleanly during active playback
  const scheduleHideControls = useCallback(() => {
    if (hideControlsTimerRef.current !== null) {
      window.clearTimeout(hideControlsTimerRef.current);
      hideControlsTimerRef.current = null;
    }
    if (!isPlaying || speedMenuOpen || isScrubbing) return;
    hideControlsTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
    }, 2600);
  }, [isPlaying, speedMenuOpen, isScrubbing]);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    scheduleHideControls();
  }, [scheduleHideControls]);

  useEffect(() => {
    if (!isPlaying || speedMenuOpen || isScrubbing) {
      if (hideControlsTimerRef.current !== null) {
        window.clearTimeout(hideControlsTimerRef.current);
        hideControlsTimerRef.current = null;
      }
      queueMicrotask(() => setControlsVisible(true));
      return;
    }
    scheduleHideControls();
  }, [isPlaying, speedMenuOpen, isScrubbing, scheduleHideControls]);

  useEffect(() => {
    return () => {
      if (hideControlsTimerRef.current !== null) {
        window.clearTimeout(hideControlsTimerRef.current);
      }
      if (skipFeedbackTimerRef.current !== null) {
        window.clearTimeout(skipFeedbackTimerRef.current);
      }
      if (fsEnterRafRef.current !== null) {
        window.cancelAnimationFrame(fsEnterRafRef.current);
        fsEnterRafRef.current = null;
      }
      if (fsAnimationRef.current) {
        fsAnimationRef.current.cancel();
        fsAnimationRef.current = null;
      }
    };
  }, []);

  // Dynamic moving forensic student watermark
  useEffect(() => {
    if (!videoStreamUrl) return;

    const updateWatermark = () => {
      setWatermarkPos({
        top: Math.floor(10 + Math.random() * 62),
        left: Math.floor(8 + Math.random() * 54),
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

  // Watch-hour telemetry heartbeat for video lectures
  useEffect(() => {
    if (!videoStreamUrl || !topicId || !studentId) return;

    const supabase = createBrowserSupabaseClient();

    const timer = window.setInterval(() => {
      const videoEl = videoElementRef.current;
      if (!videoEl || videoEl.paused || videoEl.ended || document.hidden) {
        return;
      }

      void supabase
        .rpc("log_watch_heartbeat", { p_video_id: topicId })
        .then(
          () => {},
          () => {}
        );
    }, 30000);

    return () => window.clearInterval(timer);
  }, [videoStreamUrl, topicId, studentId]);

  // Transport actions
  const togglePlayPause = useCallback(() => {
    const videoEl = videoElementRef.current;
    if (!videoEl) return;
    setSpeedMenuOpen(false);
    if (videoEl.paused || videoEl.ended) {
      // If another lecture was playing in PiP, close it before starting this inline lecture
      if (pip?.session && pip.session.topicId !== topicId) {
        pip.closePip();
      }
      void videoEl.play().catch(() => {});
    } else {
      videoEl.pause();
    }
    revealControls();
  }, [revealControls, pip, topicId]);

  const skipBy = useCallback(
    (deltaSeconds: number) => {
      const videoEl = videoElementRef.current;
      if (!videoEl) return;
      const maxTime =
        Number.isFinite(videoEl.duration) && videoEl.duration > 0
          ? videoEl.duration
          : duration;
      const nextTime = Math.min(
        Math.max(0, videoEl.currentTime + deltaSeconds),
        maxTime > 0 ? maxTime : Math.max(0, videoEl.currentTime + deltaSeconds)
      );
      videoEl.currentTime = nextTime;
      setCurrentTime(nextTime);
      setSkipFeedback((prev) => ({
        direction: deltaSeconds < 0 ? "back" : "forward",
        seq: (prev?.seq ?? 0) + 1,
      }));
      if (skipFeedbackTimerRef.current !== null) {
        window.clearTimeout(skipFeedbackTimerRef.current);
      }
      skipFeedbackTimerRef.current = window.setTimeout(() => {
        setSkipFeedback(null);
      }, 520);
      revealControls();
    },
    [duration, revealControls]
  );

  const toggleMute = useCallback(() => {
    if (isMuted || volume === 0) {
      const restored = lastNonZeroVolumeRef.current > 0 ? lastNonZeroVolumeRef.current : 0.8;
      setVolume(restored);
      setIsMuted(false);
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
    const container = playerContainerRef.current;
    if (!container) return;
    setSpeedMenuOpen(false);
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (container.requestFullscreen) {
        // Capture exact inline viewport bounds right before promoting to top-layer fullscreen
        preFullscreenRectRef.current = container.getBoundingClientRect();
        await container.requestFullscreen();
      }
    } catch {
      preFullscreenRectRef.current = null;
    }
    revealControls();
  }, [revealControls]);

  const handleChapterJump = useCallback(
    (timeSeconds: number) => {
      const videoEl = videoElementRef.current;
      if (!videoEl) return;
      videoEl.currentTime = Math.max(0, timeSeconds);
      setCurrentTime(Math.max(0, timeSeconds));
      void videoEl.play().catch(() => {});
      revealControls();
    },
    [revealControls]
  );

  // Respond to chapter timestamp seek requests from the right-hand editorial panel
  useEffect(() => {
    if (!seekRequest) return;
    queueMicrotask(() => {
      handleChapterJump(seekRequest.timeSeconds);
    });
  }, [seekRequest, handleChapterJump]);

  // Keyboard shortcuts when user is not typing inside an input
  useEffect(() => {
    if (!videoStreamUrl) return;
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

      if (e.code === "Space" || e.key.toLowerCase() === "k") {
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

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    videoStreamUrl,
    togglePlayPause,
    skipBy,
    toggleMute,
    toggleFullscreen,
    handleVolumeChange,
    isMuted,
    volume,
  ]);

  // Scrubbing logic (click + smooth pointer drag)
  const seekFromClientX = useCallback(
    (clientX: number) => {
      const track = scrubTrackRef.current;
      const videoEl = videoElementRef.current;
      if (!track || !videoEl) return;
      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      const total =
        Number.isFinite(videoEl.duration) && videoEl.duration > 0
          ? videoEl.duration
          : duration;
      if (total <= 0) return;
      const targetTime = ratio * total;
      videoEl.currentTime = targetTime;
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
        const pct = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
        setHoverPercent(pct * 100);
      }
    }
    if (isScrubbing) {
      seekFromClientX(e.clientX);
    }
  };

  const handleScrubPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isScrubbing) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setIsScrubbing(false);
    scheduleHideControls();
  };

  const handleSurfaceClick = (e: ReactMouseEvent<HTMLDivElement>) => {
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

  const effectiveVolume = isMuted ? 0 : volume;
  const hoverPreviewTime =
    hoverPercent !== null && duration > 0 ? (hoverPercent / 100) * duration : null;

  if (!topic) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
        <p className="text-sm font-semibold text-slate-600">
          Select a topic from the chapter outline to start watching.
        </p>
      </div>
    );
  }

  if (!topicHasVideo) {
    return (
      <div className="relative w-full aspect-video min-h-[280px] rounded-xl bg-[#F4F5F7] border border-slate-200/85 flex flex-col items-center justify-center px-6 py-8 text-center">
        <div className="max-w-sm flex flex-col items-center">
          <div className="flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-wider text-slate-400">
            <span>Unit {String(unit.unit_number).padStart(2, "0")}</span>
            <span className="text-slate-300">/</span>
            <span>Topic {topic.topic_number}</span>
          </div>

          <h2 className="mt-2.5 text-base sm:text-lg font-semibold tracking-tight text-slate-900">
            Video lecture not published yet
          </h2>

          <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500">
            This session hasn&apos;t been uploaded yet. You can study the
            chapter notes in the meantime.
          </p>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <Link
              href={`/app/subjects/${subjectId}/notes/${unit.unit_number}?topic=${encodeURIComponent(
                topic.id
              )}`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 px-3.5 py-2 text-xs font-medium text-white transition-colors"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>Open Notes</span>
            </Link>

            {previousLecture ? (
              <Link
                href={previousLecture.href}
                title={previousLecture.title}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:border-slate-300 hover:text-slate-950 px-3.5 py-2 text-xs font-medium text-slate-600 transition-colors"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Previous Lecture</span>
              </Link>
            ) : (
              <Link
                href={`/app/subjects/${subjectId}/videos/${unit.unit_number}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:border-slate-300 hover:text-slate-950 px-3.5 py-2 text-xs font-medium text-slate-600 transition-colors"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>All Lectures</span>
              </Link>
            )}

            {nextLecture && (
              <Link
                href={nextLecture.href}
                title={nextLecture.title}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:border-slate-300 hover:text-slate-950 px-3.5 py-2 text-xs font-medium text-slate-600 transition-colors"
              >
                <span>Next Topic</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  const showChrome = controlsVisible || !isPlaying || speedMenuOpen || isScrubbing;
  const showPauseOverlay = !isPlaying && !isBuffering;

  return (
    <div className="w-full">
      {/* Main Cinema Player Frame */}
      <div
        ref={playerContainerRef}
        onContextMenu={(e) => e.preventDefault()}
        onMouseMove={revealControls}
        onMouseLeave={() => {
          setHoverPercent(null);
          if (isPlaying && !speedMenuOpen && !isScrubbing) {
            setControlsVisible(false);
          }
        }}
        onClick={handleSurfaceClick}
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement).closest("[data-player-controls='true']")) {
            return;
          }
          void toggleFullscreen();
        }}
        className={`qoncepto-player-frame group/player relative w-full bg-black overflow-hidden select-none ring-1 ring-slate-900/15 shadow-[0_18px_48px_-14px_rgba(15,23,42,0.35)] ${
          isFullscreen
            ? "h-screen w-screen rounded-none"
            : "aspect-video rounded-2xl"
        } ${!showChrome && isPlaying ? "cursor-none" : "cursor-pointer"}`}
      >
        {/* Inner Animated Cinema Stage (keeps GPU FLIP transforms unaffected by `:fullscreen { transform: none !important }`) */}
        <div
          ref={fsStageRef}
          className="relative w-full h-full bg-black overflow-hidden"
        >
        {/* Video Media Element (Native browser controls completely replaced) */}
        {isVideoLoading ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#090B10] text-slate-300 text-xs">
            <Loader2 className="h-7 w-7 animate-spin text-[#FACC15]" />
            <span className="font-medium tracking-wide text-slate-300">
              Authorizing protected stream...
            </span>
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
        ) : isThisTopicInPip ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#090B10] px-6 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FACC15]/15 border border-[#FACC15]/30 text-[#FACC15]">
              <PictureInPicture2 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-white">
                Playing in Picture-in-Picture
              </p>
              <p className="mt-1 text-xs text-slate-400 max-w-xs">
                Drag the floating window to any screen edge while you browse
                notes or other pages.
              </p>
            </div>
            <button
              type="button"
              data-player-controls="true"
              onClick={(e) => {
                e.stopPropagation();
                if (!pip?.session) return;
                const live = pip.getLivePlayback();
                pip.saveRestoreSnapshot(topic.id, live);
                pip.closePip();
              }}
              className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-white hover:bg-[#FEF08A] px-4 py-2 text-xs font-bold text-slate-950 transition-colors cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              <span>Restore Here</span>
            </button>
          </div>
        ) : videoStreamUrl ? (
          <>
            <video
              ref={videoElementRef}
              playsInline
              poster={topic.video_thumbnail_url || undefined}
              crossOrigin="use-credentials"
              controlsList="nodownload noremoteplayback"
              disablePictureInPicture
              onContextMenu={(e) => e.preventDefault()}
              onLoadedMetadata={(e) => {
                const el = e.currentTarget;
                if (Number.isFinite(el.duration) && el.duration > 0) {
                  setDuration(el.duration);
                }
                const restore = pendingRestoreRef.current;
                if (restore) {
                  pendingRestoreRef.current = null;
                  if (videoStreamUrl) {
                    autoPlayAttemptedForUrlRef.current = videoStreamUrl;
                  }
                  el.playbackRate = restore.playbackRate;
                  el.currentTime = restore.currentTime;
                  el.volume = volume;
                  el.muted = isMuted;
                  if (restore.isPlaying) {
                    void el.play().catch(() => {});
                  }
                } else {
                  el.playbackRate = playbackRate;
                  el.volume = volume;
                  el.muted = isMuted;
                  if (videoStreamUrl) {
                    attemptAutoPlay(el, videoStreamUrl);
                  }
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
              }}
              onPause={() => {
                setIsPlaying(false);
              }}
              onEnded={() => {
                setIsPlaying(false);
                setControlsVisible(true);
              }}
              onWaiting={() => setIsBuffering(true)}
              onPlaying={() => setIsBuffering(false)}
              onCanPlay={() => setIsBuffering(false)}
              className="w-full h-full object-contain bg-black"
            />

            {/* Dynamic Moving Forensic Watermark (Preserved in Normal & Fullscreen) */}
            <div
              style={{
                top: `${watermarkPos.top}%`,
                left: `${watermarkPos.left}%`,
              }}
              className="pointer-events-none absolute z-10 px-2.5 py-0.5 rounded bg-black/35 text-white/40 text-[10px] font-mono select-none transition-all duration-700"
            >
              {studentEmail || studentName}
              {watermarkTime ? ` · ${watermarkTime}` : ""}
            </div>

            {/* Subtle Buffering Spinner */}
            {isBuffering && isPlaying && (
              <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
                <div className="rounded-full bg-black/55 p-3.5 backdrop-blur-xs">
                  <Loader2 className="h-7 w-7 animate-spin text-[#FACC15]" />
                </div>
              </div>
            )}

            {/* Quick -5s / +5s Visual Skip Feedback Pill */}
            {skipFeedback && (
              <div
                key={skipFeedback.seq}
                className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-20 flex items-center gap-1.5 rounded-full bg-black/65 border border-[#FACC15]/40 px-3.5 py-2 text-xs font-bold text-[#FEF08A] backdrop-blur-md shadow-lg ${
                  skipFeedback.direction === "back" ? "left-8 sm:left-14" : "right-8 sm:right-14"
                }`}
              >
                <span>
                  {skipFeedback.direction === "back"
                    ? `-${SKIP_SECONDS}s`
                    : `+${SKIP_SECONDS}s`}
                </span>
              </div>
            )}

            {/* Top Minimal Gradient Bar (Playing Title Left + Next Lecture CTA Right) */}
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
                  {topic.topic_number} · {topic.video_title || topic.title}
                </span>
              </div>

              {nextLecture && (
                <Link
                  href={nextLecture.href}
                  title={`Next lecture: ${nextLecture.title}`}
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

            {/* Paused Bottom Dark Vignette Scrim (Softly deepens the lower frame while paused) */}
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

            {/* Bottom Cinematic Controls + Pause Title/Description Overlay */}
            <div
              data-player-controls="true"
              onClick={(e) => e.stopPropagation()}
              className={`absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black/85 via-black/45 to-transparent pt-10 pb-3 sm:pb-4 px-3.5 sm:px-5 transition-all duration-200 ${
                showChrome
                  ? "opacity-100 translate-y-0 pointer-events-auto"
                  : "opacity-0 translate-y-1.5 pointer-events-none"
              }`}
            >
              {/* Paused Title Only — Rises from bottom on pause, fades down on play, with ~90% left-to-right text fade */}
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
                  {topic.video_title || topic.title}
                </h2>
              </div>
              {/* Row 1: Elapsed Time — Golden-Yellow Scrub Bar — Total Duration */}
              <div className="flex items-center gap-3 mb-2.5 sm:mb-3">
                <span className="text-[11px] sm:text-xs font-semibold text-white/95 tabular-nums min-w-[38px] sm:min-w-[44px] text-left">
                  {formatVideoTime(currentTime)}
                </span>

                {/* Interactive Scrub Track */}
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
                  {/* Hover Timestamp Tooltip */}
                  {hoverPreviewTime !== null && hoverPercent !== null && (
                    <div
                      style={{ left: `${hoverPercent}%` }}
                      className="pointer-events-none absolute -top-7 -translate-x-1/2 rounded-md bg-black/85 border border-white/15 px-2 py-0.5 text-[10px] font-semibold text-[#FEF08A] tabular-nums shadow-md"
                    >
                      {formatVideoTime(hoverPreviewTime)}
                    </div>
                  )}

                  {/* Track Background */}
                  <div className="relative w-full h-[4px] group-hover/scrub:h-[6px] rounded-full bg-white/25 overflow-hidden transition-[height] duration-150">
                    {/* Buffered Progress */}
                    <div
                      style={{ width: `${bufferedPercent}%` }}
                      className="absolute inset-y-0 left-0 bg-white/35 rounded-full"
                    />

                    {/* Warm Golden-Yellow Played Progress Bar */}
                    <div
                      style={{
                        width: `${playedPercent}%`,
                        background:
                          "linear-gradient(90deg, #D97706 0%, #F59E0B 35%, #FACC15 75%, #FEF08A 100%)",
                      }}
                      className="absolute inset-y-0 left-0 rounded-full shadow-[0_0_10px_rgba(250,204,21,0.55)]"
                    />

                    {/* Optional Chapter Tick Marks */}
                    {duration > 0 &&
                      topic.video_chapters &&
                      topic.video_chapters.map((chapter, idx) => {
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

                  {/* Crisp Playhead Pill / Dot */}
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
                {/* Left Zone: Volume Mute + Minimalist Horizontal Slider */}
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={isMuted || volume === 0 ? "Unmute" : "Mute"}
                    title={isMuted || volume === 0 ? "Unmute (M)" : "Mute (M)"}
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

                  {/* Custom Minimal Volume Bar */}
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
                      onChange={(e) => handleVolumeChange(Number(e.target.value))}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                  </div>
                </div>

                {/* Center Zone: -5s Skip | Circular Play/Pause | +5s Skip */}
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

                {/* Right Zone: Playback Speed | Disabled HD & CC | Screen Sizing & Fullscreen */}
                <div className="flex items-center justify-end gap-1 sm:gap-2">
                  {/* Playback Speed Popover */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setSpeedMenuOpen((prev) => !prev)}
                      aria-label="Playback speed"
                      aria-expanded={speedMenuOpen}
                      title="Playback speed"
                      className={`h-8 px-2 rounded-lg inline-flex items-center gap-1 text-[11px] sm:text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                        playbackRate !== 1 || speedMenuOpen
                          ? "bg-[#FACC15]/20 text-[#FEF08A] border border-[#FACC15]/45"
                          : "text-white/90 hover:text-[#FACC15] hover:bg-white/10 border border-transparent"
                      }`}
                    >
                      <Gauge className="h-3.5 w-3.5 hidden sm:block" />
                      <span>{playbackRate}x</span>
                    </button>

                    {speedMenuOpen && (
                      <div
                        role="menu"
                        aria-label="Select playback speed"
                        className="absolute right-0 bottom-11 w-32 rounded-xl bg-[#0F1219]/95 border border-white/15 p-1.5 shadow-2xl backdrop-blur-xl z-40"
                      >
                        <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-white/45 border-b border-white/10 mb-1">
                          Speed
                        </div>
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
                              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                                isSelected
                                  ? "bg-[#FACC15]/20 text-[#FEF08A]"
                                  : "text-white/80 hover:bg-white/10 hover:text-white"
                              }`}
                            >
                              <span>{rate === 1 ? "Normal (1x)" : `${rate}x`}</span>
                              {isSelected && (
                                <span className="h-1.5 w-1.5 rounded-full bg-[#FACC15]" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Adaptive Bitrate Badge (Disabled while Qoncepto Studio ABR is under construction) */}
                  <button
                    type="button"
                    disabled
                    aria-label="Adaptive quality disabled"
                    title="Adaptive bitrate quality — coming soon"
                    className="hidden sm:inline-flex h-6 px-1.5 rounded border border-white/25 bg-white/5 text-[9.5px] font-extrabold tracking-wider text-white/35 items-center justify-center cursor-not-allowed"
                  >
                    HD
                  </button>

                  {/* Floating Edge-Snapping Picture-in-Picture Toggle */}
                  {pip && (
                    <button
                      type="button"
                      onClick={() => void handleEnterPip()}
                      aria-label="Picture-in-Picture mode"
                      title="Picture-in-Picture (float on screen border)"
                      className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-white/90 hover:text-[#FACC15] hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <PictureInPicture2 className="h-[18px] w-[18px]" />
                    </button>
                  )}

                  {/* Theater / Wide Screen Sizing Toggle (Desktop) */}
                  {onToggleTheaterMode && !isFullscreen && (
                    <button
                      type="button"
                      onClick={() => {
                        onToggleTheaterMode();
                        revealControls();
                      }}
                      aria-label={
                        isTheaterMode ? "Exit wide theater view" : "Wide theater view"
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

                  {/* Fullscreen Toggle */}
                  <button
                    type="button"
                    onClick={() => void toggleFullscreen()}
                    aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
                    title={isFullscreen ? "Exit Fullscreen (F)" : "Fullscreen (F)"}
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
        ) : (
          <div className="absolute inset-0 flex items-center justify-center bg-[#090B10]">
            <p className="text-xs text-slate-400">Video stream unavailable.</p>
          </div>
        )}
        </div>
      </div>
    </div>
  );
}
