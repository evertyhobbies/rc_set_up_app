// Client-safe types shared with lib/practicePins (server-only).
export type SetupRef = { id: string; versionNo: number; name: string; carId: string | null }; // carId: the garage car
export type SessionSetup = { setupId: string | null; pinned: boolean; changed: boolean };
export type SetupChange = { label: string; from: string; to: string };

/** A run the dashboards send with setup/prep/feedback saves: a practice session, or a race (id "r…") with its event and running order. */
export type RunSession = import("./liverc").PracticeSession & { eventId?: string; seq?: number; label?: string };
