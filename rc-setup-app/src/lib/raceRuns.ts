// How a race of yours becomes a "run" that setup / prep / feedback and the logbook attach to.
// Shared by the race dashboard and the server so both name races the same way.

export const shortRound = (r: string) => r.replace(/Qualifier Round\s*/i, "Q").replace(/Main Events/i, "Mains");

/** Heat sheet id → rank by LiveRC id (later rounds get higher ids), so running order stays stable as rounds are added. */
export function sheetRanks(heatSheets: { id: string }[]) {
  return new Map(
    heatSheets
      .map((h) => h.id)
      .sort((a, b) => Number(a) - Number(b))
      .map((id, i) => [id, i] as const),
  );
}

/** Run id ("r<event>-<heat sheet>-<race>-<transponder>"), running order and label for one of your races. */
export function raceRun(eventId: string, ranks: Map<string, number>, r: { key: string; tx: string; round: string; raceNo: number }) {
  const [hs, rn] = r.key.split(":");
  return {
    id: `r${eventId}-${hs}-${rn}-${r.tx}`,
    seq: (ranks.get(hs) ?? 0) * 100 + r.raceNo,
    label: `${shortRound(r.round)} · R${r.raceNo}`,
  };
}
