/** "7.945" or "1:02.310" → seconds (NaN if not a time). */
export function lapSeconds(t: string | null | undefined): number {
  if (!t) return NaN;
  const m = t.trim().match(/^(?:(\d+):)?(\d+(?:\.\d+)?)$/);
  return m ? Number(m[1] ?? 0) * 60 + Number(m[2]) : NaN;
}
