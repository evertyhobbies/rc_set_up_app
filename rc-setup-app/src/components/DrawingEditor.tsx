"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { useRouter } from "next/navigation";
import type { Drawing } from "@/lib/drawing";
import { ModelDrawing } from "./ModelDrawing";
import { btnGhost, btnPrimary } from "./PageHeader";

type Style = "line" | "original";
type Rect = { x: number; y: number; w: number; h: number }; // 0–1 of the source image
type Processed = { url: string; width: number; height: number };

const FULL: Rect = { x: 0, y: 0, w: 1, h: 1 };
const MAX_SIDE = 1400;
const clamp = (n: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));

/**
 * Turns a picture of the chassis into a clean drawing: crop it, take the paper background out
 * (all in the browser), then mark where the axles are so Summary values line up with the wheels.
 */
function processImage(img: HTMLImageElement, crop: Rect, style: Style, cutoff: number, strength: number): Processed | null {
  const sx = Math.round(crop.x * img.naturalWidth), sy = Math.round(crop.y * img.naturalHeight);
  const sw = Math.max(1, Math.round(crop.w * img.naturalWidth)), sh = Math.max(1, Math.round(crop.h * img.naturalHeight));
  const scale = Math.min(1, MAX_SIDE / Math.max(sw, sh));
  const w = Math.max(1, Math.round(sw * scale)), h = Math.max(1, Math.round(sh * scale));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h);
  const px = data.data;

  // Paper colour = average of the outer edge, which is background in a cropped drawing
  let br = 0, bg = 0, bb = 0, n = 0;
  const sample = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    br += px[i]; bg += px[i + 1]; bb += px[i + 2]; n++;
  };
  for (let x = 0; x < w; x++) { sample(x, 0); sample(x, h - 1); }
  for (let y = 0; y < h; y++) { sample(0, y); sample(w - 1, y); }
  br /= n; bg /= n; bb /= n;
  const bgLum = Math.max(1, 0.299 * br + 0.587 * bg + 0.114 * bb);

  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const r = px[i], g = px[i + 1], b = px[i + 2];
      let a: number;
      if (style === "line") {
        // How much darker than the paper → how solid the ink is
        const d = Math.max(0, (bgLum - (0.299 * r + 0.587 * g + 0.114 * b)) / bgLum);
        a = d < cutoff ? 0 : clamp(d * strength);
        px[i] = px[i + 1] = px[i + 2] = 0;
      } else {
        const diff = Math.max(Math.abs(r - br), Math.abs(g - bg), Math.abs(b - bb)) / 255;
        a = clamp((diff - cutoff) / 0.06);
      }
      px[i + 3] = Math.round(a * 255);
      if (px[i + 3] > 10) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  ctx.putImageData(data, 0, 0);

  // Trim the empty margin left after the background is gone
  const pad = 4;
  const tx = Math.max(0, minX - pad), ty = Math.max(0, minY - pad);
  const tw = Math.min(w, maxX + pad + 1) - tx, th = Math.min(h, maxY + pad + 1) - ty;
  const out = document.createElement("canvas");
  out.width = tw;
  out.height = th;
  out.getContext("2d")!.drawImage(c, tx, ty, tw, th, 0, 0, tw, th);
  let url = out.toDataURL("image/webp", 0.92);
  if (!url.startsWith("data:image/webp")) url = out.toDataURL("image/png");
  return { url, width: tw, height: th };
}

/**
 * One drawing in the Summary drawing library (App Setup → Summary drawings): upload or replace it, clean it up and
 * mark the axles. With no `drawing` it adds a new one, asking for a name.
 */
export function DrawingEditor({ drawing, startOpen = false, onClose }: { drawing: Drawing | null; startOpen?: boolean; onClose?: () => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(startOpen);
  const [name, setName] = useState(drawing?.name ?? "");
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [crop, setCrop] = useState<Rect>(FULL);
  const [style, setStyle] = useState<Style>("line");
  const [cutoff, setCutoff] = useState(0.06);
  const [strength, setStrength] = useState(3);
  const [processed, setProcessed] = useState<Processed | null>(null);
  const [axles, setAxles] = useState({ front: drawing?.frontAxle ?? 0.23, rear: drawing?.rearAxle ?? 0.8 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // The photo picked, so the AI can redraw it (and you can go back to it)
  const [photo, setPhoto] = useState<File | null>(null);
  const [fromAi, setFromAi] = useState<string | false>(false); // who drew it: "Gemini" or "Claude"
  const [aiBusy, setAiBusy] = useState(false);
  const [notes, setNotes] = useState("");

  const reset = () => {
    setImg(null);
    setCrop(FULL);
    setProcessed(null);
    setStyle("line");
    setCutoff(0.06);
    setStrength(3);
    setError(null);
    setAxles({ front: drawing?.frontAxle ?? 0.23, rear: drawing?.rearAxle ?? 0.8 });
  };

  const load = useCallback((file: File | undefined | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return setError("Choose an image (JPG, PNG or WebP). For a PDF, screenshot the drawing first.");
    setError(null);
    setPhoto(file);
    setFromAi(false);
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      setImg(im);
      setCrop(FULL);
      setOpen(true);
    };
    im.onerror = () => setError("Couldn't read that image");
    im.src = url;
  }, []);

  // Paste a screenshot straight in while the editor is open
  useEffect(() => {
    if (!open) return;
    const onPaste = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/"));
      if (f) load(f);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [open, load]);

  useEffect(() => {
    if (!img) return;
    const t = setTimeout(() => {
      const p = processImage(img, crop, style, cutoff, strength);
      setProcessed(p);
      if (!p) setError("Nothing left after removing the background. Lower the background cutoff or change the crop.");
      else setError(null);
    }, 120);
    return () => clearTimeout(t);
  }, [img, crop, style, cutoff, strength]);

  /** Send the photo to the AI for a clean top-down line drawing (SVG), then use that as the picture. */
  const redraw = async () => {
    if (!photo) return;
    setAiBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/drawings/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: await shrinkPhoto(photo), notes }),
      });
      const out = (await res.json().catch(() => ({}))) as { svg?: string; image?: string; by?: string; error?: string };
      if (!res.ok || (!out.svg && !out.image)) throw new Error(out.error ?? "The AI drawing failed. Try again.");
      const im = out.image ? await dataUrlToImage(out.image) : await svgToImage(out.svg!);
      setImg(im);
      setCrop(FULL);
      setStyle("line");
      setCutoff(0.03);
      setFromAi(out.by ?? "AI");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setAiBusy(false);
    }
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const body = processed
        ? { name, image: processed.url, width: processed.width, height: processed.height, style, frontAxle: axles.front, rearAxle: axles.rear }
        : { name, style: drawing?.style ?? "line", frontAxle: axles.front, rearAxle: axles.rear };
      const res = await fetch(drawing ? `/api/drawings/${drawing.id}` : "/api/drawings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Couldn't save the drawing");
      setOpen(false);
      reset();
      onClose?.();
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!drawing) return;
    if (!confirm(`Delete "${drawing.name}" from the library? Chassis using it go back to their family's drawing or the standard chassis.`)) return;
    setBusy(true);
    await fetch(`/api/drawings/${drawing.id}`, { method: "DELETE" });
    setBusy(false);
    router.refresh();
  };

  const picker = (
    <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => (load(e.target.files?.[0]), (e.target.value = ""))} />
  );

  if (!open)
    return (
      <div className="flex flex-wrap items-center gap-4">
        {picker}
        <div className="flex h-28 w-16 items-center justify-center rounded border border-line bg-surface-0 p-1">
          {drawing ? (
            <div className="h-full w-full">
              <ModelDrawing url={drawing.url} style={drawing.style} />
            </div>
          ) : (
            <span className="text-center text-[10px] text-ink-muted">Standard chassis</span>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <p className="max-w-sm text-sm text-ink-secondary">
            {drawing
              ? drawing.name
              : "Upload a top-down drawing of a car (a screenshot of the setup sheet works). The background is removed for you."}
          </p>
          <div className="flex flex-wrap gap-2">
            {drawing ? (
              <>
                <button className={btnPrimary} onClick={() => (reset(), setOpen(true))}>
                  Edit
                </button>
                <button className={`${btnGhost} text-ink-muted`} onClick={remove} disabled={busy}>
                  Remove
                </button>
              </>
            ) : (
              <button className={btnPrimary} onClick={() => fileRef.current?.click()}>
                Upload drawing
              </button>
            )}
          </div>
          {error && <p className="text-sm text-red-300">{error}</p>}
        </div>
      </div>
    );

  const previewUrl = processed?.url ?? (img ? null : drawing?.url ?? null);
  const previewStyle: Style = processed ? style : drawing?.style ?? "line";
  const aspect = processed ? `${processed.width} / ${processed.height}` : drawing ? `${drawing.width} / ${drawing.height}` : "1 / 2";

  return (
    <div className="space-y-4">
      {picker}
      {photo && (
        <div className="space-y-2 rounded-md border border-accent/30 bg-accent/5 p-3">
          <div className="text-sm font-medium text-ink-primary">
            {fromAi ? "AI line drawing" : "Is this a photo? Turn it into a clean line drawing first"}
          </div>
          <p className="text-xs text-ink-muted">
            {fromAi
              ? `Drawn by ${fromAi} from your photo: a top-down technical line drawing. Crop and clean it up below, or try again.`
              : "AI redraws the photo as a crisp top-down technical drawing (front up), like a setup sheet's."}
          </p>
          <input
            className="w-full rounded-md border border-line bg-surface-0 px-3 py-1.5 text-sm text-ink-primary"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Notes for the AI (optional), e.g. it's an F1 car, front wing at the top"
            aria-label="Notes for the AI"
          />
          <div className="flex flex-wrap items-center gap-2">
            <button className={btnPrimary} onClick={redraw} disabled={aiBusy}>
              {aiBusy ? "Drawing…" : fromAi ? "Draw it again" : "Make a line drawing with AI"}
            </button>
            {fromAi && !aiBusy && (
              <button className={btnGhost} onClick={() => load(photo)}>
                Back to the photo
              </button>
            )}
            {aiBusy && <span className="text-xs text-ink-muted">This can take a minute or two.</span>}
          </div>
        </div>
      )}
      <div className={`grid gap-5 ${img ? "md:grid-cols-2" : ""}`}>
        {img && (
          <div>
            <Step n={1} title="Crop to the car" hint="Drag a box around the drawing. Leave out tables and text." />
            <CropBox img={img} crop={crop} onChange={setCrop} />
            <div className="mt-2 flex flex-wrap gap-2">
              <button className={btnGhost} onClick={() => setCrop(FULL)}>Use whole image</button>
              <button className={btnGhost} onClick={() => fileRef.current?.click()}>Choose another</button>
            </div>
            <Step n={2} title="Clean up" hint="" />
            <div className="space-y-3 text-sm">
              <div className="inline-flex rounded-md border border-line bg-surface-0 p-0.5">
                {(["line", "original"] as const).map((s) => (
                  <button
                    key={s}
                    onClick={() => setStyle(s)}
                    className={`rounded px-3 py-1.5 ${style === s ? "bg-surface-2 font-medium text-ink-primary" : "text-ink-muted"}`}
                  >
                    {s === "line" ? "Line drawing" : "Keep colours"}
                  </button>
                ))}
              </div>
              <Slider label="Background cutoff" hint="Raise it if paper smudges or JPEG specks show" value={cutoff} min={0.01} max={0.3} step={0.01} onChange={setCutoff} />
              {style === "line" && (
                <Slider label="Line strength" hint="Higher makes faint lines and shading bolder" value={strength} min={1} max={8} step={0.5} onChange={setStrength} />
              )}
            </div>
          </div>
        )}
        <div>
          <Step n={img ? 3 : 1} title="Mark the axles" hint="Drag the lines to the centre of the front and rear wheels." />
          <div className="mx-auto w-full max-w-[260px] rounded-md border border-line bg-surface-1 p-3">
            <AxleBox aspect={aspect} axles={axles} onChange={setAxles}>
              {previewUrl && <ModelDrawing url={previewUrl} style={previewStyle} />}
            </AxleBox>
          </div>
        </div>
      </div>
      <label className="block max-w-sm text-xs text-ink-secondary">
        Name
        <input
          className="mt-0.5 w-full rounded-md border border-line bg-surface-0 px-3 py-2 text-sm text-ink-primary"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Xray X4 touring car"
        />
      </label>
      {!img && (
        <div className="flex flex-wrap items-center gap-2">
          <button className={drawing ? btnGhost : btnPrimary} onClick={() => fileRef.current?.click()}>
            {drawing ? "Replace picture" : "Choose a picture"}
          </button>
          {drawing && (
            <span className="text-xs text-ink-muted">A new photo can be redrawn by AI as a clean line drawing.</span>
          )}
        </div>
      )}
      {error && <p className="text-sm text-red-300">{error}</p>}
      <div className="flex flex-wrap gap-2 border-t border-line pt-3">
        <button className={btnPrimary} onClick={save} disabled={busy || !name.trim() || (!drawing && !processed) || (!!img && !processed)}>
          {busy ? "Saving…" : "Save drawing"}
        </button>
        <button className={btnGhost} onClick={() => (setOpen(false), reset(), onClose?.())}>Cancel</button>
      </div>
    </div>
  );
}

function Step({ n, title, hint }: { n: number; title: string; hint: string }) {
  return (
    <div className="mb-2 mt-1">
      <div className="text-sm font-medium text-ink-primary">
        <span className="mr-1.5 font-mono text-accent">{n}</span>
        {title}
      </div>
      {hint && <div className="text-xs text-ink-muted">{hint}</div>}
    </div>
  );
}

function Slider(props: { label: string; hint: string; value: number; min: number; max: number; step: number; onChange: (n: number) => void }) {
  return (
    <label className="block">
      <span className="flex justify-between text-xs text-ink-secondary">
        <span>{props.label}</span>
        <span className="text-ink-muted">{props.hint}</span>
      </span>
      <input
        type="range"
        className="w-full accent-accent"
        aria-label={props.label}
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
    </label>
  );
}

/** The source image with a drag-to-select crop box. */
function CropBox({ img, crop, onChange }: { img: HTMLImageElement; crop: Rect; onChange: (r: Rect) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const [draft, setDraft] = useState<Rect | null>(null);
  const at = (e: RPointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) };
  };
  const rectFrom = (a: { x: number; y: number }, b: { x: number; y: number }): Rect => ({
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(a.x - b.x),
    h: Math.abs(a.y - b.y),
  });
  const shown = draft ?? crop;
  const full = shown.w >= 0.999 && shown.h >= 0.999;

  return (
    <div
      ref={box}
      data-testid="crop-box"
      className="relative mx-auto w-fit cursor-crosshair touch-none select-none overflow-hidden rounded border border-line"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = at(e);
        setDraft({ ...start.current, w: 0, h: 0 });
      }}
      onPointerMove={(e) => start.current && setDraft(rectFrom(start.current, at(e)))}
      onPointerUp={(e) => {
        if (!start.current) return;
        const r = rectFrom(start.current, at(e));
        start.current = null;
        setDraft(null);
        if (r.w > 0.03 && r.h > 0.03) onChange(r);
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={img.src} alt="" className="block max-h-[420px] w-auto max-w-full" draggable={false} />
      {!full && (
        <div
          className="pointer-events-none absolute border-2 border-accent"
          style={{
            left: `${shown.x * 100}%`,
            top: `${shown.y * 100}%`,
            width: `${shown.w * 100}%`,
            height: `${shown.h * 100}%`,
            boxShadow: "0 0 0 9999px rgba(0,0,0,0.55)",
          }}
        />
      )}
    </div>
  );
}

/** Preview with two draggable axle lines. */
function AxleBox({
  aspect,
  axles,
  onChange,
  children,
}: {
  aspect: string;
  axles: { front: number; rear: number };
  onChange: (a: { front: number; rear: number }) => void;
  children: React.ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<"front" | "rear" | null>(null);
  const move = (e: RPointerEvent) => {
    if (!drag.current) return;
    const r = box.current!.getBoundingClientRect();
    const y = clamp((e.clientY - r.top) / r.height, 0.02, 0.98);
    onChange(drag.current === "front" ? { ...axles, front: Math.min(y, axles.rear - 0.05) } : { ...axles, rear: Math.max(y, axles.front + 0.05) });
  };
  const line = (which: "front" | "rear") => (
    <div
      role="slider"
      aria-label={which === "front" ? "Front axle" : "Rear axle"}
      aria-valuenow={Math.round(axles[which] * 100)}
      tabIndex={0}
      onKeyDown={(e) => {
        const d = e.key === "ArrowUp" ? -0.005 : e.key === "ArrowDown" ? 0.005 : 0;
        if (!d) return;
        e.preventDefault();
        const y = clamp(axles[which] + d, 0.02, 0.98);
        onChange(which === "front" ? { ...axles, front: Math.min(y, axles.rear - 0.05) } : { ...axles, rear: Math.max(y, axles.front + 0.05) });
      }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = which;
      }}
      onPointerMove={move}
      onPointerUp={() => (drag.current = null)}
      className="absolute inset-x-[-12px] flex h-6 -translate-y-1/2 cursor-ns-resize touch-none items-center"
      style={{ top: `${axles[which] * 100}%` }}
    >
      <div className="h-0 w-full border-t-2 border-dashed border-accent" />
      <span className="absolute right-full mr-1 whitespace-nowrap rounded bg-accent px-1 font-mono text-[9px] font-semibold text-on-accent">
        {which === "front" ? "F" : "R"}
      </span>
    </div>
  );
  return (
    <div ref={box} className="relative mx-3" style={{ aspectRatio: aspect }}>
      {children}
      {line("front")}
      {line("rear")}
    </div>
  );
}

/** The photo as a JPEG data URL, at most 1568px on its longest side (what the AI reads best). */
async function shrinkPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const im = await new Promise<HTMLImageElement>((ok, bad) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => bad(new Error("Couldn't read that photo"));
      i.src = url;
    });
    const k = Math.min(1, 1568 / Math.max(im.naturalWidth, im.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(im.naturalWidth * k));
    c.height = Math.max(1, Math.round(im.naturalHeight * k));
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(im, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.9);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The AI's SVG as an image at 2× its 800×1100 viewBox on white, ready for the crop and clean-up steps. */
async function svgToImage(svg: string): Promise<HTMLImageElement> {
  const vb = svg.match(/viewBox\s*=\s*"[\d.\s-]*?([\d.]+)\s+([\d.]+)"/i);
  const w = Math.round(Number(vb?.[1] ?? 800) * 2), h = Math.round(Number(vb?.[2] ?? 1100) * 2);
  const sized = svg.replace(/<svg\b([^>]*)>/i, (_m, attrs: string) => {
    const a = attrs.replace(/\s(width|height)\s*=\s*("[^"]*"|'[^']*')/gi, "");
    return `<svg${a} width="${w}" height="${h}">`;
  });
  const withNs = /xmlns=/.test(sized) ? sized : sized.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  const url = URL.createObjectURL(new Blob([withNs], { type: "image/svg+xml" }));
  const vec = await new Promise<HTMLImageElement>((ok, bad) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => bad(new Error("The AI's drawing couldn't be shown. Try again."));
    i.src = url;
  });
  // Flatten onto white so the clean-up step sees paper and ink, like a scanned sheet
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(vec, 0, 0, w, h);
  URL.revokeObjectURL(url);
  return new Promise<HTMLImageElement>((ok, bad) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => bad(new Error("The AI's drawing couldn't be shown. Try again."));
    i.src = c.toDataURL("image/png");
  });
}

/** A picture the AI returned (data URL) as an image for the crop and clean-up steps. */
function dataUrlToImage(url: string): Promise<HTMLImageElement> {
  return new Promise((ok, bad) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => bad(new Error("The AI's drawing couldn't be shown. Try again."));
    i.src = url;
  });
}
