// Client-safe types shared with lib/practicePins (server-only).
export type SetupRef = { id: string; versionNo: number; name: string; carModelId: string | null };
export type SessionSetup = { setupId: string | null; pinned: boolean; changed: boolean };
export type SetupChange = { label: string; from: string; to: string };
