"use client";

import { useState, useTransition } from "react";
import { saveDisplayPrefs } from "@/app/settings/actions";
import {
  PALETTE,
  SECTIONS,
  accentHex,
  normalizePrefs,
  sectionColours,
  themeVars,
  type DisplayPrefs,
  type ThemeMode,
} from "@/lib/theme";

const SURFACE_VARS = [
  "--surface-0",
  "--surface-1",
  "--surface-2",
  "--line",
  "--field",
];

/** Settings → Display: dark or light background, accent colour and section colour. Changes show at once and save. */
export function DisplaySettings({ initial }: { initial: DisplayPrefs }) {
  const [prefs, setPrefs] = useState<DisplayPrefs>(initial);
  const [pending, start] = useTransition();
  const [saved, setSaved] = useState(false);
  const custom = !PALETTE.some((p) => p.key === prefs.accent);
  const customSection = !SECTIONS.some((p) => p.key === prefs.section);

  const apply = (next: DisplayPrefs) => {
    const p = normalizePrefs(next);
    setPrefs(p);
    setSaved(false);
    // Preview right away
    const root = document.documentElement;
    root.dataset.theme = p.theme;
    for (const k of SURFACE_VARS) root.style.removeProperty(k);
    for (const [k, v] of Object.entries(themeVars(p)))
      root.style.setProperty(k, v);
    start(async () => {
      await saveDisplayPrefs(p);
      setSaved(true);
    });
  };

  return (
    <div className="space-y-5">
      <div>
        <div className="mb-2 text-sm text-ink-primary">Background</div>
        <div
          className="inline-grid grid-cols-2 gap-2"
          role="radiogroup"
          aria-label="Background"
        >
          {(["dark", "light"] as ThemeMode[]).map((t) => (
            <button
              key={t}
              role="radio"
              aria-checked={prefs.theme === t}
              onClick={() => apply({ ...prefs, theme: t })}
              className={`flex w-36 items-center gap-3 rounded-lg border p-2 text-left text-sm transition-colors ${
                prefs.theme === t
                  ? "border-accent ring-1 ring-accent"
                  : "border-line hover:border-ink-muted"
              }`}
            >
              {/* little preview of the background */}
              <span
                className="flex h-9 w-12 shrink-0 flex-col justify-end gap-1 rounded border p-1"
                style={{
                  background: sectionColours({ ...prefs, theme: t })[
                    "--surface-1"
                  ],
                  borderColor: sectionColours({ ...prefs, theme: t })["--line"],
                }}
              >
                <span
                  className="h-1.5 w-7 rounded-sm"
                  style={{ background: t === "dark" ? "#EDEFE6" : "#16180F" }}
                />
                <span
                  className="h-1.5 w-4 rounded-sm"
                  style={{ background: accentHex({ ...prefs, theme: t }) }}
                />
              </span>
              <span className="text-ink-primary">
                {t === "dark" ? "Dark" : "Light"}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-2 text-sm text-ink-primary">Accent colour</div>
        <div
          className="flex flex-wrap items-center gap-2"
          role="radiogroup"
          aria-label="Accent colour"
        >
          {PALETTE.map((p) => {
            const on = prefs.accent === p.key;
            return (
              <button
                key={p.key}
                role="radio"
                aria-checked={on}
                aria-label={p.name}
                title={p.name}
                onClick={() => apply({ ...prefs, accent: p.key })}
                className={`h-9 w-9 rounded-full transition-transform hover:scale-110 ${on ? "ring-2 ring-ink-primary ring-offset-2 ring-offset-surface-1" : ""}`}
                style={{
                  background: prefs.theme === "light" ? p.light : p.dark,
                }}
              />
            );
          })}
          <label
            title="Pick any colour"
            className={`relative flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-dashed border-line px-3 text-xs text-ink-secondary hover:border-ink-muted ${
              custom
                ? "ring-2 ring-ink-primary ring-offset-2 ring-offset-surface-1"
                : ""
            }`}
          >
            <span
              className="h-4 w-4 rounded-full"
              style={{
                background: custom
                  ? accentHex(prefs)
                  : "conic-gradient(red, yellow, lime, aqua, blue, magenta, red)",
              }}
            />
            Custom
            <input
              type="color"
              aria-label="Custom accent colour"
              className="absolute inset-0 cursor-pointer opacity-0"
              value={custom ? prefs.accent : accentHex(prefs)}
              onChange={(e) => apply({ ...prefs, accent: e.target.value })}
            />
          </label>
        </div>
        <p className="mt-2 text-xs text-ink-muted">
          Each colour is adjusted a little for the background so text stays
          readable.
          {pending ? " Saving…" : saved ? " Saved." : ""}
        </p>
      </div>

      <div>
        <div className="mb-2 text-sm text-ink-primary">Section colour</div>
        <div
          className="flex flex-wrap items-start gap-2"
          role="radiogroup"
          aria-label="Section colour"
        >
          {SECTIONS.map((x) => {
            const on = prefs.section === x.key;
            const c = sectionColours({ ...prefs, section: x.key });
            return (
              <button
                key={x.key}
                role="radio"
                aria-checked={on}
                aria-label={x.name}
                title={x.name}
                onClick={() => apply({ ...prefs, section: x.key })}
                className={`flex w-16 flex-col items-center gap-1 rounded-lg p-1 text-[11px] transition-colors ${
                  on
                    ? "text-ink-primary ring-2 ring-accent"
                    : "text-ink-muted hover:text-ink-secondary"
                }`}
              >
                {/* a page with a card and a field on it */}
                <span
                  className="flex h-10 w-14 items-end rounded-md border p-1"
                  style={{
                    background: c["--surface-0"],
                    borderColor: c["--line"],
                  }}
                >
                  <span
                    className="flex h-6 w-full items-end rounded border p-0.5"
                    style={{
                      background: c["--surface-1"],
                      borderColor: c["--line"],
                    }}
                  >
                    <span
                      className="h-2 w-6 rounded-sm"
                      style={{ background: c["--surface-2"] }}
                    />
                  </span>
                </span>
                {x.name.replace(" (default)", "")}
              </button>
            );
          })}
          <label
            title="Pick any colour; it is toned down so text stays readable"
            className={`relative flex w-16 cursor-pointer flex-col items-center gap-1 rounded-lg p-1 text-[11px] ${
              customSection
                ? "text-ink-primary ring-2 ring-accent"
                : "text-ink-muted hover:text-ink-secondary"
            }`}
          >
            <span
              className="h-10 w-14 rounded-md border border-dashed border-line"
              style={{
                background: customSection
                  ? sectionColours(prefs)["--surface-1"]
                  : "conic-gradient(from 90deg, #6b4a4a, #6b6a4a, #4a6b52, #4a5f6b, #5d4a6b, #6b4a4a)",
              }}
            />
            Custom
            <input
              type="color"
              aria-label="Custom section colour"
              className="absolute inset-0 cursor-pointer opacity-0"
              value={customSection ? prefs.section : "#5a6b8c"}
              onChange={(e) => apply({ ...prefs, section: e.target.value })}
            />
          </label>
        </div>
        <p className="mt-2 text-xs text-ink-muted">
          The tint of the page, sections, fields and borders. Text colours stay
          the same.
        </p>
      </div>

      {/* Preview */}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-surface-0 p-3">
        <button className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-on-accent">
          Button
        </button>
        <span className="text-sm text-accent">Accent text</span>
        <span className="rounded border border-accent/60 px-1.5 py-0.5 font-mono text-[11px] text-accent">
          v3
        </span>
        <span className="rounded bg-warn/80 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-on-color">
          prep
        </span>
        <span className="rounded bg-field px-2 py-0.5 font-mono text-sm text-field-ink">
          5.5
        </span>
        <span className="text-sm text-ink-secondary">Secondary text</span>
      </div>
    </div>
  );
}
