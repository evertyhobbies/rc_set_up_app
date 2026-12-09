"use client";

import { useEffect, useRef, useState } from "react";
import type { ResizedImage } from "@/lib/resizeImage";

/**
 * Fit a photo to the card's window: drag to move, zoom with the slider (or wheel / pinch). The frame has the
 * card's shape, so what's inside it is exactly what the card shows.
 */
export function PhotoCropper({
  src,
  aspect = 4 / 5,
  outWidth = 800,
  hint = "Drag the photo to place the car; zoom to fill the window.",
  onDone,
  onCancel,
}: {
  src: string;
  aspect?: number; // width ÷ height of the window
  outWidth?: number;
  hint?: string;
  onDone: (img: ResizedImage) => void;
  onCancel: () => void;
}) {
  const frameW = 240;
  const frameH = Math.round(frameW / aspect);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  // zoom: 1 = the photo just covers the frame; x/y: photo's top-left in frame pixels
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(
    null,
  );
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; zoom: number } | null>(null);

  useEffect(() => {
    const i = new Image();
    i.onload = () => setImg(i);
    i.onerror = () => setError("Couldn't open the photo");
    i.src = src;
  }, [src]);

  const cover = img
    ? Math.max(frameW / img.naturalWidth, frameH / img.naturalHeight)
    : 1;
  const scale = cover * zoom;
  const w = img ? img.naturalWidth * scale : 0;
  const h = img ? img.naturalHeight * scale : 0;
  // Keep the frame covered
  const clamp = (p: { x: number; y: number }, ww = w, hh = h) => ({
    x: Math.min(0, Math.max(frameW - ww, p.x)),
    y: Math.min(0, Math.max(frameH - hh, p.y)),
  });

  // Start centred
  useEffect(() => {
    if (!img) return;
    const s = Math.max(frameW / img.naturalWidth, frameH / img.naturalHeight);
    setZoom(1);
    setPos({
      x: (frameW - img.naturalWidth * s) / 2,
      y: (frameH - img.naturalHeight * s) / 2,
    });
  }, [img, frameH]);

  /** Zoom keeping the frame's centre still. */
  const zoomTo = (z: number) => {
    if (!img) return;
    const nz = Math.min(5, Math.max(1, z));
    const ns = cover * nz;
    const cx = (frameW / 2 - pos.x) / scale;
    const cy = (frameH / 2 - pos.y) / scale;
    const nw = img.naturalWidth * ns,
      nh = img.naturalHeight * ns;
    setZoom(nz);
    setPos(clamp({ x: frameW / 2 - cx * ns, y: frameH / 2 - cy * ns }, nw, nh));
  };

  const done = () => {
    if (!img) return;
    const outH = Math.round(outWidth / aspect);
    const c = document.createElement("canvas");
    c.width = outWidth;
    c.height = outH;
    // The frame's area in the photo's own pixels
    const sx = -pos.x / scale,
      sy = -pos.y / scale,
      sw = frameW / scale,
      sh = frameH / scale;
    c.getContext("2d")!.drawImage(img, sx, sy, sw, sh, 0, 0, outWidth, outH);
    let dataUrl = c.toDataURL("image/webp", 0.85);
    if (!dataUrl.startsWith("data:image/webp"))
      dataUrl = c.toDataURL("image/jpeg", 0.85);
    onDone({ dataUrl, width: outWidth, height: outH });
  };

  return (
    <div className="space-y-2 rounded-md border border-accent/40 bg-surface-2 p-3">
      <div className="text-xs text-ink-secondary">
        {hint}
      </div>
      {error ? (
        <p className="text-sm text-red-300">{error}</p>
      ) : (
        <div
          className="relative mx-auto touch-none select-none overflow-hidden rounded-lg border-2 border-accent bg-surface-0"
          style={{
            width: frameW,
            height: frameH,
            cursor: drag.current ? "grabbing" : "grab",
          }}
          onPointerDown={(e) => {
            (e.target as HTMLElement).setPointerCapture(e.pointerId);
            pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (pointers.current.size === 2) {
              const [a, b] = [...pointers.current.values()];
              pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), zoom };
              drag.current = null;
            } else
              drag.current = {
                x: e.clientX,
                y: e.clientY,
                px: pos.x,
                py: pos.y,
              };
          }}
          onPointerMove={(e) => {
            if (!pointers.current.has(e.pointerId)) return;
            pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (pinch.current && pointers.current.size === 2) {
              const [a, b] = [...pointers.current.values()];
              zoomTo(
                (pinch.current.zoom * Math.hypot(a.x - b.x, a.y - b.y)) /
                  pinch.current.d,
              );
            } else if (drag.current) {
              const d = drag.current;
              setPos(
                clamp({ x: d.px + e.clientX - d.x, y: d.py + e.clientY - d.y }),
              );
            }
          }}
          onPointerUp={(e) => {
            pointers.current.delete(e.pointerId);
            if (pointers.current.size < 2) pinch.current = null;
            drag.current = null;
          }}
          onPointerCancel={(e) => {
            pointers.current.delete(e.pointerId);
            pinch.current = null;
            drag.current = null;
          }}
          onWheel={(e) => zoomTo(zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08))}
          aria-label="Photo crop window"
        >
          {img && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={src}
              alt=""
              draggable={false}
              className="pointer-events-none absolute left-0 top-0 max-w-none"
              style={{
                width: w,
                height: h,
                transform: `translate(${pos.x}px, ${pos.y}px)`,
              }}
            />
          )}
        </div>
      )}
      <label className="mx-auto flex max-w-[240px] items-center gap-2 text-xs text-ink-muted">
        Zoom
        <input
          type="range"
          min={1}
          max={5}
          step={0.01}
          value={zoom}
          onChange={(e) => zoomTo(Number(e.target.value))}
          className="flex-1 accent-[rgb(var(--accent))]"
          aria-label="Zoom"
        />
      </label>
      <div className="flex justify-center gap-2">
        <button
          type="button"
          className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-on-accent disabled:opacity-40"
          disabled={!img}
          onClick={done}
        >
          Use this crop
        </button>
        <button
          type="button"
          className="rounded-md border border-line px-3 py-1.5 text-sm text-ink-secondary"
          onClick={onCancel}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
