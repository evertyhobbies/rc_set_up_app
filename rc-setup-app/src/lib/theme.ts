// Display preferences: background (dark / light) and accent colour. Shared by server and client.

export type ThemeMode = "dark" | "light";
export type DisplayPrefs = { theme: ThemeMode; accent: string }; // accent: a palette key or "#rrggbb"

/** Each accent has a bright shade for dark backgrounds and a deeper one that stays readable on light ones. */
export const PALETTE: { key: string; name: string; dark: string; light: string }[] = [
  { key: "teal", name: "Teal", dark: "#58D6C4", light: "#0E8A7A" },
  { key: "blue", name: "Blue", dark: "#5AA9FF", light: "#1E6FD0" },
  { key: "indigo", name: "Indigo", dark: "#8F8FFF", light: "#4646CF" },
  { key: "purple", name: "Purple", dark: "#C08CFF", light: "#7A3BCB" },
  { key: "pink", name: "Pink", dark: "#FF7AC6", light: "#C02D7E" },
  { key: "red", name: "Red", dark: "#FF6B6B", light: "#C62F2F" },
  { key: "orange", name: "Orange", dark: "#FF9F43", light: "#BF5F07" },
  { key: "yellow", name: "Yellow", dark: "#F5C542", light: "#957400" },
  { key: "lime", name: "Lime", dark: "#A8E05F", light: "#4C860F" },
  { key: "green", name: "Green", dark: "#5BD68A", light: "#1D8748" },
  { key: "slate", name: "Slate", dark: "#A7B4C6", light: "#4A5568" },
];

export const DEFAULT_PREFS: DisplayPrefs = { theme: "dark", accent: "teal" };

const HEX = /^#[0-9a-f]{6}$/i;

export function normalizePrefs(v: unknown): DisplayPrefs {
  const o = (v ?? {}) as Record<string, unknown>;
  const theme: ThemeMode = o.theme === "light" ? "light" : "dark";
  const a = typeof o.accent === "string" ? o.accent : "";
  const accent = PALETTE.some((p) => p.key === a) || HEX.test(a) ? a.toLowerCase() : DEFAULT_PREFS.accent;
  return { theme, accent };
}

const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const hexOf = (r: number, g: number, b: number) => `#${[r, g, b].map((n) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, "0")).join("")}`;
const luminance = ([r, g, b]: number[]) => {
  const c = [r, g, b].map((x) => {
    const s = x / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};

/** A custom colour adjusted so it reads on the chosen background (lighter on dark, deeper on light). */
function adjust(hex: string, mode: ThemeMode) {
  let [r, g, b] = rgbOf(hex);
  for (let i = 0; i < 20; i++) {
    const L = luminance([r, g, b]);
    if (mode === "light" ? L <= 0.2 : L >= 0.35) break;
    const f = mode === "light" ? 0.9 : 1.1;
    [r, g, b] = mode === "light" ? [r * f, g * f, b * f] : [r + (255 - r) * 0.12, g + (255 - g) * 0.12, b + (255 - b) * 0.12];
  }
  return hexOf(r, g, b);
}

/** The accent hex to use on this background. */
export function accentHex(p: DisplayPrefs) {
  const pal = PALETTE.find((x) => x.key === p.accent);
  if (pal) return p.theme === "light" ? pal.light : pal.dark;
  return adjust(HEX.test(p.accent) ? p.accent : PALETTE[0].dark, p.theme);
}

const channels = (hex: string) => rgbOf(hex).join(" ");

/** CSS variables for the accent and the text that sits on it (black or white, whichever reads better). */
export function accentVars(p: DisplayPrefs): Record<string, string> {
  const hex = accentHex(p);
  return {
    "--accent": channels(hex),
    "--on-accent": luminance(rgbOf(hex)) > 0.3 ? "11 13 10" : "255 255 255",
  };
}
