// Display preferences: background (dark / light), accent colour and section colour. Shared by server and client.

export type ThemeMode = "dark" | "light";
/** accent: a palette key or "#rrggbb"; section: a SECTIONS key or "#rrggbb" (the tint of the page and its cards) */
export type DisplayPrefs = {
  theme: ThemeMode;
  accent: string;
  section: string;
};

/** Each accent has a bright shade for dark backgrounds and a deeper one that stays readable on light ones. */
export const PALETTE: {
  key: string;
  name: string;
  dark: string;
  light: string;
}[] = [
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

/** Section colours: the tint of the page, cards, fields and borders. Kept low in saturation so text stays readable. */
export const SECTIONS: { key: string; name: string; h: number; s: number }[] = [
  { key: "olive", name: "Olive (default)", h: 84, s: 16 },
  { key: "graphite", name: "Graphite", h: 0, s: 0 },
  { key: "slate", name: "Slate", h: 215, s: 18 },
  { key: "navy", name: "Navy", h: 222, s: 34 },
  { key: "teal", name: "Teal", h: 182, s: 24 },
  { key: "forest", name: "Forest", h: 140, s: 22 },
  { key: "plum", name: "Plum", h: 280, s: 20 },
  { key: "wine", name: "Wine", h: 345, s: 26 },
  { key: "mocha", name: "Mocha", h: 28, s: 24 },
];

export const DEFAULT_PREFS: DisplayPrefs = {
  theme: "dark",
  accent: "teal",
  section: "olive",
};

const HEX = /^#[0-9a-f]{6}$/i;

export function normalizePrefs(v: unknown): DisplayPrefs {
  const o = (v ?? {}) as Record<string, unknown>;
  const theme: ThemeMode = o.theme === "light" ? "light" : "dark";
  const a = typeof o.accent === "string" ? o.accent : "";
  const accent =
    PALETTE.some((p) => p.key === a) || HEX.test(a)
      ? a.toLowerCase()
      : DEFAULT_PREFS.accent;
  const sc = typeof o.section === "string" ? o.section : "";
  const section =
    SECTIONS.some((p) => p.key === sc) || HEX.test(sc)
      ? sc.toLowerCase()
      : DEFAULT_PREFS.section;
  return { theme, accent, section };
}

const rgbOf = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ];
const hexOf = (r: number, g: number, b: number) =>
  `#${[r, g, b]
    .map((n) =>
      Math.round(Math.max(0, Math.min(255, n)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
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
    [r, g, b] =
      mode === "light"
        ? [r * f, g * f, b * f]
        : [r + (255 - r) * 0.12, g + (255 - g) * 0.12, b + (255 - b) * 0.12];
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

/** Hue and (capped) saturation of a section choice. */
function sectionTint(section: string) {
  const preset = SECTIONS.find((x) => x.key === section);
  if (preset) return preset;
  const [r, g, b] = rgbOf(HEX.test(section) ? section : "#707a5c").map(
    (v) => v / 255,
  );
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    d = max - min;
  const l = (max + min) / 2;
  let h = 0;
  if (d)
    h =
      max === r
        ? ((g - b) / d) % 6
        : max === g
          ? (b - r) / d + 2
          : (r - g) / d + 4;
  const sat = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  return {
    h: Math.round((h * 60 + 360) % 360),
    s: Math.min(40, Math.round(sat * 100)),
  };
}

const hsl = (h: number, s: number, l: number) => {
  const S = s / 100,
    L = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = S * Math.min(L, 1 - L);
  const f = (n: number) =>
    L - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0), f(8), f(4)].map((v) => Math.round(v * 255)) as [
    number,
    number,
    number,
  ];
};

/** Lightness of each surface for each background, so contrast stays the same whatever the tint. */
const LEVELS = {
  dark: {
    "--surface-0": 4.2,
    "--surface-1": 9.7,
    "--surface-2": 14.2,
    "--line": 23,
  },
  light: {
    "--surface-0": 95,
    "--surface-1": 99.6,
    "--surface-2": 91.5,
    "--line": 84,
    "--field": 88,
  },
} as const;

/** The surface colours for a section choice, as hex (for swatches) by variable. */
export function sectionColours(p: DisplayPrefs): Record<string, string> {
  const { h, s } = sectionTint(p.section);
  // White cards in light mode take only a whisper of the tint
  return Object.fromEntries(
    Object.entries(LEVELS[p.theme]).map(([k, l]) => [
      k,
      hexOf(
        ...hsl(h, k === "--surface-1" && p.theme === "light" ? s * 0.6 : s, l),
      ),
    ]),
  );
}

/** CSS variables for the section colour (the default olive keeps the stylesheet's own values). */
export function sectionVars(p: DisplayPrefs): Record<string, string> {
  if (p.section === DEFAULT_PREFS.section) return {};
  return Object.fromEntries(
    Object.entries(sectionColours(p)).map(([k, v]) => [k, channels(v)]),
  );
}

/** Every theme variable set on <html>. */
export function themeVars(p: DisplayPrefs): Record<string, string> {
  return { ...accentVars(p), ...sectionVars(p) };
}
