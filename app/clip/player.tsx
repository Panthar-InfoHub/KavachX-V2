"use client";

// Plays a clip on our own page. Clips are HLS (.m3u8): Safari plays them natively,
// Chrome/Brave/Firefox need hls.js.
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2, Maximize, Minimize, Pause, Play } from "lucide-react";
import { button } from "../ui";

// Start downloading the player library as soon as this file loads in the browser,
// instead of after the page has finished drawing.
// (Only AI-service streams use it; saved MP4 clips don't.)
const hlsModule = typeof window !== "undefined" ? import("hls.js") : null;

export function ClipPlayer({ src, cover = true }: { src: string; cover?: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [isFull, setIsFull] = useState(false);

  // Track full screen (also when left with the Esc key) to show the right icon.
  useEffect(() => {
    const onChange = () => setIsFull(document.fullscreenElement === box.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    let destroy: (() => void) | undefined;
    let cancelled = false;

    // Saved clips (MP4 from clips.kavachx.io) play natively — no hls.js needed.
    if (!/\.m3u8(\?|$)/i.test(new URL(src, window.location.href).pathname)) {
      el.src = src;
      return () => {
        el.removeAttribute("src");
        el.load();
      };
    }

    (async () => {
      const { default: Hls } = await (hlsModule ?? import("hls.js"));
      if (cancelled) return;
      if (Hls.isSupported()) {
        // startFragPrefetch: fetch the first piece of video while the player is still setting up.
        const hls = new Hls({ startFragPrefetch: true });
        hls.on(Hls.Events.ERROR, (_e, data) => {
          if (data.fatal) setFailed(true);
        });
        hls.loadSource(src);
        hls.attachMedia(el);
        destroy = () => hls.destroy();
      } else if (el.canPlayType("application/vnd.apple.mpegurl")) {
        el.src = src;
      } else {
        setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
      destroy?.();
    };
  }, [src]);

  if (failed) {
    return <ClipMessage text="This clip could not be played. The recording may not be stored for this time." />;
  }

  const toggle = () => {
    const el = video.current;
    if (!el) return;
    if (el.paused) el.play().catch(() => {});
    else el.pause();
  };

  const fullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else box.current?.requestFullscreen().catch(() => {});
  };

  // No browser controls on the picture: they would sit under our logo, and their full screen /
  // picture-in-picture would show the video without it. Our own bar sits below the picture,
  // and our full screen takes the whole box (picture + logo + bar).
  return (
    <div
      ref={box}
      className="overflow-hidden rounded-card border border-line bg-video [&:fullscreen]:flex [&:fullscreen]:flex-col [&:fullscreen]:justify-center [&:fullscreen]:rounded-none [&:fullscreen]:border-0"
    >
      {/* The frame keeps the camera's 704×576 shape, so the logo's % position always matches the picture. */}
      <div className="relative mx-auto aspect-[704/576] w-full max-w-[calc((100vh-4rem)*704/576)]">
        <video
          ref={video}
          autoPlay
          muted
          playsInline
          disablePictureInPicture
          onClick={toggle}
          onPlay={() => setPlaying(true)}
          onPlaying={() => setStarted(true)}
          onLoadedData={() => setStarted(true)}
          onCanPlay={() => setStarted(true)}
          onPause={() => setPlaying(false)}
          onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
          onDurationChange={(e) => setDuration(e.currentTarget.duration)}
          onError={() => setFailed(true)}
          className="absolute inset-0 h-full w-full cursor-pointer bg-video"
        />
        {!started && (
          <div
            role="status"
            className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 text-sm text-on-video"
          >
            <Loader2 size={16} aria-hidden className="animate-spin" />
            Loading clip…
          </div>
        )}
        {/* Solid cover over the provider's watermark (measured at x 457–673, y 487–545 of 704×576), with a margin.
            Always black with the white logo: it sits on the video, whatever the theme.
            Watcher clips come from our own recording and have no watermark: no cover. */}
        {cover && (
          <div
            className="pointer-events-none absolute flex items-center justify-center rounded-button bg-video"
            style={{ left: "63.8%", top: "83.3%", width: "32.7%", height: "12.5%" }}
          >
            <Image
              src="/kairos-logo.png"
              alt="Kairos"
              width={702}
              height={76}
              className="h-auto max-h-[45%] w-[80%] object-contain"
            />
          </div>
        )}
      </div>

      <div className="flex h-16 items-center gap-3 border-t border-line bg-surface px-3 sm:gap-4 sm:px-4">
        {/* The screen's primary action. */}
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? "Pause" : "Play"}
          className={`${button.primary} h-10 w-10 pointer-coarse:h-11 pointer-coarse:w-11 shrink-0 px-0!`}
        >
          {playing ? <Pause size={16} aria-hidden /> : <Play size={16} aria-hidden />}
        </button>
        <span className="hidden w-24 shrink-0 text-xs text-muted tabular sm:block">
          {fmt(time)} / {fmt(duration)}
        </span>
        <input
          type="range"
          min={0}
          max={duration || 0}
          step={0.1}
          value={Math.min(time, duration || 0)}
          onChange={(e) => {
            const t = Number(e.target.value);
            if (video.current) video.current.currentTime = t;
            setTime(t);
          }}
          aria-label="Seek"
          aria-valuetext={`${fmt(time)} of ${fmt(duration)}`}
          className="min-w-0 flex-1 cursor-pointer accent-accent"
        />
        <button
          type="button"
          onClick={fullscreen}
          aria-label={isFull ? "Exit full screen" : "Full screen"}
          title={isFull ? "Exit full screen" : "Full screen"}
          className={`${button.small} h-10 w-10 pointer-coarse:h-11 pointer-coarse:w-11 shrink-0 px-0!`}
        >
          {isFull ? <Minimize size={16} aria-hidden /> : <Maximize size={16} aria-hidden />}
        </button>
      </div>
    </div>
  );
}

function fmt(s: number): string {
  if (!Number.isFinite(s) || s < 0) return "0:00";
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}

export function ClipMessage({ text }: { text: string }) {
  return (
    <div className="flex aspect-[704/576] w-full items-center justify-center rounded-card border border-dashed border-line-strong bg-sunken px-6">
      <p className="max-w-sm text-sm text-muted">{text}</p>
    </div>
  );
}

/** Back to the page the clip was opened from (Alerts or Search). */
export function BackButton({ fallback }: { fallback: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => (window.history.length > 1 ? router.back() : router.push(fallback))}
      className={button.small}
    >
      <ArrowLeft size={16} aria-hidden /> Back
    </button>
  );
}
