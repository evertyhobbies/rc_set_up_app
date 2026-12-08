"use client";

import { useId } from "react";
import { GLUE_MM, LANES } from "@/lib/prep";

const X = 20, W = 80, Y = 12, H = 176, R = 14; // the tire, seen from above

function TireBase({ clip, children }: { clip: string; children: React.ReactNode }) {
  return (
    <>
      <defs>
        <clipPath id={clip}>
          <rect x={X} y={Y} width={W} height={H} rx={R} />
        </clipPath>
      </defs>
      <rect x={X} y={Y} width={W} height={H} rx={R} className="fill-surface-2" />
      <g clipPath={`url(#${clip})`}>
        {/* tread texture */}
        {[...Array(15)].map((_, i) => (
          <line key={i} x1={X} x2={X + W} y1={Y + 6 + i * 12} y2={Y + 6 + i * 12} className="stroke-line" strokeWidth={1} />
        ))}
        {children}
      </g>
      <rect x={X} y={Y} width={W} height={H} rx={R} fill="none" className="stroke-ink-muted" strokeWidth={1.5} />
    </>
  );
}

/** Overhead tire split into 5 lanes (inside → outside); tap a lane to mark it sauced. */
export function SauceLanes({ value, onChange, label }: { value: boolean[]; onChange: (v: boolean[]) => void; label: string }) {
  const clip = useId().replace(/:/g, "");
  const lw = W / LANES;
  return (
    <svg viewBox="0 0 120 214" className="h-auto w-full max-w-[150px] select-none" role="group" aria-label={`${label} sauce lanes`}>
      <TireBase clip={clip}>
        {value.map((on, i) => (
          <rect
            key={i}
            role="checkbox"
            aria-checked={on}
            aria-label={`${label} sauce lane ${i + 1} of ${LANES}`}
            tabIndex={0}
            x={X + i * lw}
            y={Y}
            width={lw}
            height={H}
            className={`cursor-pointer outline-none transition-colors ${on ? "fill-accent/70" : "fill-transparent hover:fill-accent/15"}`}
            onClick={() => onChange(value.map((v, j) => (j === i ? !v : v)))}
            onKeyDown={(e) => (e.key === " " || e.key === "Enter") && (e.preventDefault(), onChange(value.map((v, j) => (j === i ? !v : v))))}
          />
        ))}
        {[...Array(LANES - 1)].map((_, i) => (
          <line key={i} x1={X + (i + 1) * lw} x2={X + (i + 1) * lw} y1={Y} y2={Y + H} className="stroke-ink-muted" strokeWidth={0.75} strokeDasharray="3 3" />
        ))}
      </TireBase>
      <text x={X} y={206} className="fill-ink-muted text-[10px]">Inside</text>
      <text x={X + W} y={206} textAnchor="end" className="fill-ink-muted text-[10px]">Outside</text>
    </svg>
  );
}

/** Overhead tire with 1 mm bands along the outside edge (1 mm = outermost); tap a band to mark sidewall glue. */
export function GlueBands({ value, onChange, label }: { value: boolean[]; onChange: (v: boolean[]) => void; label: string }) {
  const clip = useId().replace(/:/g, "");
  const bw = 9; // drawn width of 1 mm
  return (
    <svg viewBox="0 0 120 214" className="h-auto w-full max-w-[150px] select-none" role="group" aria-label={`${label} sidewall glue`}>
      <TireBase clip={clip}>
        <rect x={X} y={Y} width={W - GLUE_MM * bw} height={H} className="fill-surface-0/40" />
        {value.map((on, i) => (
          <rect
            key={i}
            role="checkbox"
            aria-checked={on}
            aria-label={`${label} glue ${i + 1} mm from the outside`}
            tabIndex={0}
            x={X + W - (i + 1) * bw}
            y={Y}
            width={bw}
            height={H}
            className={`cursor-pointer outline-none transition-colors ${on ? "fill-warn/80" : "fill-transparent hover:fill-warn/20"}`}
            onClick={() => onChange(value.map((v, j) => (j === i ? !v : v)))}
            onKeyDown={(e) => (e.key === " " || e.key === "Enter") && (e.preventDefault(), onChange(value.map((v, j) => (j === i ? !v : v))))}
          />
        ))}
        {[...Array(GLUE_MM)].map((_, i) => (
          <line key={i} x1={X + W - (i + 1) * bw} x2={X + W - (i + 1) * bw} y1={Y} y2={Y + H} className="stroke-ink-muted" strokeWidth={0.6} />
        ))}
      </TireBase>
      {[...Array(GLUE_MM)].map((_, i) => (
        <text key={i} x={X + W - (i + 0.5) * bw} y={206} textAnchor="middle" className="fill-ink-muted text-[8px]">
          {i + 1}
        </text>

      ))}
      <text x={X} y={206} className="fill-ink-muted text-[10px]">Inside</text>
    </svg>
  );
}
