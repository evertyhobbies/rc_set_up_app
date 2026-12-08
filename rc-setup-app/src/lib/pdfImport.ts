// Browser-only: turns an editable setup-sheet PDF into
//   1) one clean background image per page (form fields not drawn), and
//   2) a list of form-field widgets with positions as 0..1 fractions of the page,
//   3) any values already filled in the PDF.

export type ParsedWidget = {
  page_index: number;
  field_name: string;
  kind: "text" | "checkbox" | "radio" | "choice";
  export_value: string | null;
  options: { value: string; label: string }[] | null;
  x: number;
  y: number;
  w: number;
  h: number;
  font_size: number | null;
  multiline: boolean;
  align: number;
  /** The printed label next to the box on the sheet (left on the same line, beside a checkbox, or above), if any */
  label_hint: string | null;
};

export type ParsedSheet = {
  pages: { width: number; height: number; image: Blob }[];
  widgets: ParsedWidget[];
  values: Record<string, string>;
  fieldCount: number;
};

const TARGET_WIDTH_PX = 2000; // sharp on iPad, still small enough to store
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function parseSetupPdf(file: File, onProgress?: (msg: string) => void): Promise<ParsedSheet> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages: ParsedSheet["pages"] = [];
  const widgets: ParsedWidget[] = [];
  const values: Record<string, string> = {};

  for (let i = 1; i <= doc.numPages; i++) {
    onProgress?.(`Reading page ${i} of ${doc.numPages}…`);
    const page = await doc.getPage(i);
    const base = page.getViewport({ scale: 1 }); // PDF points, rotation applied
    const scale = Math.min(TARGET_WIDTH_PX / base.width, 4);
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({
      canvas,
      canvasContext: ctx,
      viewport,
      annotationMode: pdfjs.AnnotationMode.DISABLE, // background only; fields become live inputs
    } as any).promise;
    pages.push({ width: base.width, height: base.height, image: await toJpeg(canvas) });

    const annots: any[] = await page.getAnnotations();
    for (const a of annots) {
      if (a.subtype !== "Widget" || !a.fieldName || a.hidden || a.pushButton) continue;
      const kind =
        a.fieldType === "Tx" ? "text"
        : a.fieldType === "Ch" ? "choice"
        : a.fieldType === "Btn" ? (a.radioButton ? "radio" : "checkbox")
        : null;
      if (!kind) continue;

      const [x1, y1] = base.convertToViewportPoint(a.rect[0], a.rect[1]);
      const [x2, y2] = base.convertToViewportPoint(a.rect[2], a.rect[3]);
      const left = Math.min(x1, x2), top = Math.min(y1, y2);
      const w = Math.abs(x2 - x1), h = Math.abs(y2 - y1);
      if (w < 1 || h < 1) continue;

      const export_value = kind === "checkbox" ? a.exportValue ?? "Yes" : kind === "radio" ? a.buttonValue ?? null : null;
      widgets.push({
        page_index: i - 1,
        field_name: a.fieldName,
        kind,
        export_value,
        options:
          kind === "choice"
            ? (a.options ?? []).map((o: any) => ({ value: String(o.exportValue ?? o.displayValue), label: String(o.displayValue ?? o.exportValue) }))
            : null,
        x: left / base.width,
        y: top / base.height,
        w: w / base.width,
        h: h / base.height,
        font_size: a.defaultAppearanceData?.fontSize || null,
        multiline: !!a.multiLine,
        align: a.textAlignment ?? 0,
        label_hint: null,
      });

      // Pick up anything already filled in
      const fv = Array.isArray(a.fieldValue) ? a.fieldValue[0] : a.fieldValue;
      if (fv == null || fv === "" || fv === "Off") continue;
      if (kind === "text" || kind === "choice") values[a.fieldName] = String(fv);
      else if (String(fv) === String(export_value)) values[a.fieldName] = String(export_value);
    }

    // Printed labels for this page's boxes
    const mine = widgets.filter((w) => w.page_index === i - 1);
    const pts = mine.map((w) => ({ kind: w.kind, x0: w.x * base.width, x1: (w.x + w.w) * base.width, y0: w.y * base.height, y1: (w.y + w.h) * base.height }));
    try {
      const labels = labelBoxes(pts, await pagePhrases(page, base, pts));
      mine.forEach((w, k) => (w.label_hint = labels[k]));
    } catch {
      /* labels are a nice-to-have */
    }
  }

  return { pages, widgets, values, fieldCount: new Set(widgets.map((w) => w.field_name)).size };
}

type Phrase = { text: string; x0: number; x1: number; y0: number; y1: number; h: number };

/** Printed text on a page as phrases (runs on one line joined), top-left PDF points; text inside boxes is skipped. */
async function pagePhrases(page: any, vp: any, boxes: { x0: number; x1: number; y0: number; y1: number }[]): Promise<Phrase[]> {
  const tc = await page.getTextContent();
  const runs: Phrase[] = [];
  for (const it of tc.items as any[]) {
    const text = String(it.str ?? "").replace(/\s+/g, " ").trim();
    if (!text) continue;
    const [a, b, c, d, e, f] = it.transform as number[];
    const size = Math.hypot(c, d) || Math.abs(it.height) || 8;
    if (Math.abs(b) > Math.abs(a) * 0.3) continue; // rotated text: not a label
    const width = it.width || size * 0.5 * text.length;
    const [px0, py0] = vp.convertToViewportPoint(e, f);
    const [px1, py1] = vp.convertToViewportPoint(e + width, f + size * 0.8);
    const r = { text, x0: Math.min(px0, px1), x1: Math.max(px0, px1), y0: Math.min(py0, py1), y1: Math.max(py0, py1), h: size };
    const cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
    if (boxes.some((bx) => cx >= bx.x0 && cx <= bx.x1 && cy >= bx.y0 && cy <= bx.y1)) continue; // a filled-in value
    runs.push(r);
  }
  // Join runs on the same line that sit close together ("Ride" + "Height")
  runs.sort((p, q) => (Math.abs(p.y0 - q.y0) < Math.min(p.h, q.h) * 0.5 ? p.x0 - q.x0 : p.y0 - q.y0));
  const out: Phrase[] = [];
  for (const r of runs) {
    const last = out[out.length - 1];
    if (last && Math.abs((last.y0 + last.y1) / 2 - (r.y0 + r.y1) / 2) < Math.min(last.h, r.h) * 0.5 && r.x0 - last.x1 < Math.max(last.h, r.h) * 0.9 && r.x0 >= last.x1 - 2) {
      last.text = `${last.text}${r.x0 - last.x1 > last.h * 0.15 ? " " : ""}${r.text}`;
      last.x1 = Math.max(last.x1, r.x1);
      last.y0 = Math.min(last.y0, r.y0);
      last.y1 = Math.max(last.y1, r.y1);
    } else out.push({ ...r });
  }
  return out;
}

const tidy = (t: string) =>
  t
    .replace(/[:：]+\s*$/, "")
    .replace(/^[\s.·•\-–]+|[\s.·•\-–]+$/g, "")
    .replace(/\s+/g, " ")
    .slice(0, 48);

/**
 * Give each box the printed label next to it: the words to its left on the same line (beside it for
 * a checkbox), else the words just above it. When several boxes share one row label (a Front/Rear
 * grid), the column heading above each box is added, e.g. "Ride Height · Front".
 */
export function labelBoxes(
  widgets: { kind: string; x0: number; x1: number; y0: number; y1: number }[],
  phrases: Phrase[],
): (string | null)[] {
  const cy = (r: { y0: number; y1: number }) => (r.y0 + r.y1) / 2;
  const sameRow = (p: Phrase, w: { y0: number; y1: number }) => Math.abs(cy(p) - cy(w)) <= Math.max(w.y1 - w.y0, p.h) * 0.6;
  // Is another box sitting between this phrase and the widget on the row? Then the phrase is a shared row label.
  const between = (p: Phrase, w: (typeof widgets)[number]) =>
    widgets.some((o) => o !== w && Math.abs(cy(o) - cy(w)) < (w.y1 - w.y0) * 0.6 && o.x0 >= p.x1 - 2 && o.x1 <= w.x0 + 2);
  // Row label: nearest words to the left on the same line (further away is fine across other boxes of the row)
  const left = (w: (typeof widgets)[number]) =>
    phrases
      .filter((p) => sameRow(p, w) && p.x1 <= w.x0 + 2 && (w.x0 - p.x1 < 140 || (w.x0 - p.x1 < 500 && between(p, w))))
      .sort((p, q) => w.x0 - p.x1 - (w.x0 - q.x1))[0];
  const right = (w: (typeof widgets)[number]) =>
    phrases.filter((p) => sameRow(p, w) && p.x0 >= w.x1 - 2 && p.x0 - w.x1 < 40).sort((p, q) => p.x0 - q.x0)[0];
  const above = (w: (typeof widgets)[number], reach: number) => {
    const mid = (w.x0 + w.x1) / 2;
    return phrases
      .filter((p) => p.y1 <= w.y0 + 2 && w.y0 - p.y1 < reach && ((p.x0 <= mid && p.x1 >= mid) || (p.x0 < w.x1 && p.x1 > w.x0)))
      .sort((p, q) => w.y0 - p.y1 - (w.y0 - q.y1))[0];
  };
  // Words above several boxes in a column ("Front", "Rear") are a heading, not one box's label
  // (boxes under it count only when no other words sit between them and it)
  const columnHeading = (p: Phrase) =>
    widgets.filter(
      (o) =>
        o.y0 >= p.y1 - 2 &&
        o.y0 - p.y1 < 220 &&
        o.x0 < p.x1 + 10 &&
        o.x1 > p.x0 - 10 &&
        !phrases.some((q) => q !== p && q.y0 >= p.y1 - 1 && q.y1 <= o.y0 + 1 && q.x0 < o.x1 && q.x1 > o.x0),
    ).length > 1;

  const base = widgets.map((w) => {
    const toggle = w.kind === "checkbox" || w.kind === "radio";
    const r = toggle ? right(w) : undefined;
    const l = left(w);
    const a = above(w, 30);
    if (r) return { text: tidy(r.text), shared: false, w };
    // A label right above just this box beats a row label far off to the left (but a column heading doesn't)
    if (a && (!l || w.x0 - l.x1 > 60) && !columnHeading(a)) return { text: tidy(a.text), shared: false, w };
    if (l) return { text: tidy(l.text), shared: between(l, w), w }; // the row label wins; a heading above is added if shared
    if (a) return { text: tidy(a.text), shared: false, w };
    return { text: "", shared: false, w };
  });
  // Shared row labels: add the column heading
  const counts = new Map<string, number>();
  base.forEach((b) => b.text && counts.set(b.text, (counts.get(b.text) ?? 0) + 1));
  const named = base.map((b) => {
    if (!b.text) return null;
    if (b.shared || (counts.get(b.text) ?? 0) > 1) {
      const h = above(b.w, 220);
      if (h && tidy(h.text) && tidy(h.text) !== b.text) return `${b.text} · ${tidy(h.text)}`.slice(0, 60);
    }
    return b.text;
  });
  // Still the same? Number them in reading order
  const seen = new Map<string, number>();
  const total = new Map<string, number>();
  named.forEach((n) => n && total.set(n, (total.get(n) ?? 0) + 1));
  return named.map((n) => {
    if (!n || (total.get(n) ?? 0) < 2) return n;
    const k = (seen.get(n) ?? 0) + 1;
    seen.set(n, k);
    return `${n} ${k}`;
  });
}

async function toJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  for (const q of [0.85, 0.75, 0.6, 0.45]) {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", q));
    if (blob && blob.size <= MAX_IMAGE_BYTES) return blob;
  }
  throw new Error("Page image is too large to store");
}
