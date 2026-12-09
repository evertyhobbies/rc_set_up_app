/** A web link people can open: http(s) only, trimmed; "www.x.com/…" gets https://. null if it isn't one. */
export function cleanLink(raw: unknown): string | null {
  let s = String(raw ?? "").trim();
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (!u.hostname.includes(".")) return null;
    return u.toString().slice(0, 2000);
  } catch {
    return null;
  }
}
