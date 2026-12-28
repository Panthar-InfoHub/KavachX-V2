"use client";

// A picture from a saved clip: the video paused on the moment that matters.
// Loads only when it comes near the screen. "hover" plays it under the mouse; "loop" plays by itself, silently.
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { VideoOff } from "lucide-react";
import type { FootageSource } from "@/lib/footage";

export function Footage(props: {
  footage: FootageSource | null;
  /** What the picture shows, for screen readers. */
  alt: string;
  play?: "hover" | "loop" | "none";
  empty?: string;
  /** Beside a taller text column: fill its height (sides are cropped) instead of leaving a gap below. */
  fill?: boolean;
  className?: string;
}) {
  const { footage, play = "hover" } = props;
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [near, setNear] = useState(false);
  const [failed, setFailed] = useState(false);
  const seek = footage?.seek ?? 0;
  // The watermark cover only fits the uncropped picture.
  const fill = props.fill && !footage?.cover;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        setNear(true);
        io.disconnect();
      },
      { rootMargin: "300px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const start = () => {
    if (!calm()) video.current?.play().catch(() => {});
  };
  const rest = () => {
    const el = video.current;
    if (!el) return;
    el.pause();
    el.currentTime = seek;
  };

  return (
    <div
      ref={box}
      role="img"
      aria-label={props.alt}
      onMouseEnter={play === "hover" ? start : undefined}
      onMouseLeave={play === "hover" ? rest : undefined}
      className={`relative aspect-[704/576] w-full overflow-hidden bg-rail ${fill ? "md:aspect-auto md:h-full md:min-h-72" : ""} ${props.className ?? ""}`}
    >
      {footage && !failed ? (
        <>
          {near && (
            <video
              ref={video}
              src={`${footage.src}#t=${seek}`}
              preload="metadata"
              muted
              playsInline
              loop
              disablePictureInPicture
              tabIndex={-1}
              onLoadedMetadata={play === "loop" ? start : undefined}
              onError={() => setFailed(true)}
              className={`absolute inset-0 h-full w-full object-cover ${footage.cover ? "" : "transition-transform duration-500 ease-out hover:scale-[1.03]"}`}
            />
          )}
          {/* Same place as on the clip page: covers the classic engine's watermark. */}
          {footage.cover && (
            <span
              className="absolute flex items-center justify-center bg-video"
              style={{ left: "63.8%", top: "83.3%", width: "32.7%", height: "12.5%" }}
            >
              <Image src="/kairos-logo.png" alt="" width={702} height={76} className="h-auto w-[80%]" />
            </span>
          )}
        </>
      ) : (
        <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-rail px-4 text-center text-xs text-rail-muted">
          <VideoOff size={20} aria-hidden />
          {failed ? "This picture could not be loaded" : (props.empty ?? "No footage saved")}
        </span>
      )}
    </div>
  );
}
