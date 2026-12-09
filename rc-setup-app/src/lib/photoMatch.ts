// Match photo files to catalog parts by file name: the part number first ("…__zr-0015-07.jpg", "PRM158015.png"),
// then brand + name ("zoo-racing__wolverine-max-0-7mm"). Shared by server and client; no browser APIs.

type PartLike = {
  id: string;
  brand: string;
  name: string;
  details: Record<string, string>;
  notes?: string | null;
};

/** Lowercase letters and digits only, accents dropped: "Nardò 0.7mm" → "nardo07mm". */
export const norm = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/** A part's numbers: its Part # field, plus any "Part # X" written in its notes. */
export function partNumbers(p: PartLike): string[] {
  const out = new Set<string>();
  if (p.details?.partNo) out.add(norm(p.details.partNo));
  for (const m of String(p.notes ?? "").matchAll(
    /part\s*(?:#|no\.?|number)\s*:?\s*([a-z0-9][\w.\-/]*[a-z0-9])/gi,
  ))
    out.add(norm(m[1]));
  out.delete("");
  return [...out];
}

export type PhotoMatch<P> = {
  file: string;
  part: P | null;
  by: "part #" | "name" | null;
  problem?: string;
};

/** Which part each file is a photo of. A part claimed by two files keeps the first. */
export function matchPhotos<P extends PartLike>(
  files: string[],
  parts: P[],
): PhotoMatch<P>[] {
  const byNo = new Map<string, P[]>();
  for (const p of parts)
    for (const n of partNumbers(p)) byNo.set(n, [...(byNo.get(n) ?? []), p]);
  const byName = new Map<string, P[]>();
  for (const p of parts)
    for (const k of [norm(p.name), norm(`${p.brand} ${p.name}`)])
      if (k) byName.set(k, [...(byName.get(k) ?? []), p]);

  const taken = new Set<string>();
  return files.map((file) => {
    const stem = file.replace(/^.*[\\/]/, "").replace(/\.[a-z0-9]+$/i, "");
    // "018__bittydesign__eptron__bdtc-190etr": drop a leading sort number
    const segs = stem.split("__").filter((s) => !/^\d+$/.test(s));
    let found: P[] = [];
    let by: PhotoMatch<P>["by"] = null;
    for (const k of [segs[segs.length - 1], stem].map(norm))
      if (!found.length && byNo.get(k)) {
        found = byNo.get(k)!;
        by = "part #";
      }
    if (!found.length) {
      const keys = [
        segs.slice(-2, -1)[0], // name before the part #
        segs.slice(-1)[0], // name with no part #
        segs.slice(0, -1).join(" "), // brand + name
        segs.join(" "),
      ];
      for (const k of keys.filter(Boolean).map((s) => norm(s!)))
        if (!found.length && byName.get(k)) {
          found = byName.get(k)!;
          by = "name";
        }
    }
    // Several parts share the number or name: prefer the one whose brand is in the file name
    if (found.length > 1) {
      const f = norm(stem);
      const narrowed = found.filter(
        (p) => p.brand && f.includes(norm(p.brand)),
      );
      if (narrowed.length === 1) found = narrowed;
    }
    if (found.length !== 1)
      return {
        file,
        part: null,
        by: null,
        problem: found.length ? "Matches more than one part" : "No match",
      };
    const part = found[0];
    if (taken.has(part.id))
      return {
        file,
        part,
        by,
        problem: "Another file already matched this part",
      };
    taken.add(part.id);
    return { file, part, by };
  });
}
