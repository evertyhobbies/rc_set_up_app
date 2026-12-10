"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";

type Days = {
  days: string[] | null; // null while loading
  eventDays: string[];
  raceDays: string[];
  setDays: (days: string[]) => void;
};
const Ctx = createContext<Days>({ days: null, eventDays: [], raceDays: [], setDays: () => {} });

/** The Racer Dashboard's one set of days: the day bar sets it; the insights panel and practice list follow it. */
export function useDashboardDays() {
  return useContext(Ctx);
}

export function DashboardDays({ children }: { children: React.ReactNode }) {
  const [days, set] = useState<string[] | null>(null);
  const [eventDays, setEventDays] = useState<string[]>([]);
  const [raceDays, setRaceDays] = useState<string[]>([]);

  useEffect(() => {
    fetch("/api/racer/days", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d.error) return set([]);
        set(d.selected);
        setEventDays(d.eventDays);
        setRaceDays(d.raceDays);
      })
      .catch(() => set([]));
  }, []);

  const setDays = useCallback(
    (next: string[]) => {
      const sorted = [...new Set(next)].sort();
      set(sorted);
      // Saved for next time; the event's own days are the default, so store nothing for them
      const isEvent = sorted.join(",") === eventDays.join(",");
      fetch("/api/racer/insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ days: isEvent ? [] : sorted }),
      }).catch(() => {});
    },
    [eventDays],
  );

  return <Ctx.Provider value={{ days, eventDays, raceDays, setDays }}>{children}</Ctx.Provider>;
}
