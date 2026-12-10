"use client";

import { useEffect, useRef, useState } from "react";
import { LivePopout } from "./LivePopout";

// LiveRC's /live/scoring/ page only updates when LiveRC's own /live/ page hosts it (that page runs the feed).
// So we load /live/ at a fixed desktop width and show just its timing box, scaled to fit.
const PAGE_W = 1000; // width the LiveRC page is laid out at
const BOX = { left: 266, top: 655, width: 719 }; // where /live/ puts the timing box at that width

/** LiveRC live timing in the dashboard: the timing box from LiveRC's Watch Live page, or the whole page. */
export function LiveScoring({ trackSlug }: { trackSlug: string }) {
  const url = `https://${trackSlug}.liverc.com/live/`;
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(720);
  const [view, setView] = useState<"timing" | "page" | "popout">("timing");

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [view]);

  const scale = Math.min(1.6, Math.max(0.4, w / BOX.width));
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center gap-1 border-b border-line px-2 py-1 text-xs">
        {(
          [
            ["timing", "Timing only"],
            ["page", "Full LiveRC page"],
            ["popout", "Pop out"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            onClick={() => setView(k)}
            className={`rounded px-2 py-0.5 ${view === k ? "bg-surface-2 text-ink-primary" : "text-ink-muted hover:text-ink-primary"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {view === "popout" ? (
        <LivePopout url={`https://${trackSlug}.liverc.com/live/scoring/`} />
      ) : view === "page" ? (
        <iframe title="LiveRC live" src={url} className="w-full flex-1 bg-white" allow="autoplay; fullscreen" />
      ) : (
        <div ref={box} className="relative flex-1 overflow-hidden bg-white">
          <iframe
            title="LiveRC live timing"
            src={url}
            scrolling="no"
            className="absolute left-0 top-0 border-0"
            style={{
              width: PAGE_W,
              height: 2400,
              transformOrigin: "0 0",
              transform: `scale(${scale}) translate(-${BOX.left}px, -${BOX.top}px)`,
            }}
          />
        </div>
      )}
    </div>
  );
}
