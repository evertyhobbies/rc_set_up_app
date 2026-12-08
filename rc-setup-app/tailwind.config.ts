import type { Config } from "tailwindcss";

const v = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      // Colours come from CSS variables (globals.css) so the Display setting can switch dark/light and the accent
      colors: {
        surface: {
          0: v("surface-0"), // page background
          1: v("surface-1"), // card
          2: v("surface-2"), // raised card / active field
        },
        line: v("line"),
        accent: v("accent"), // primary readouts (your chosen accent)
        "on-accent": v("on-accent"), // text on an accent background
        warn: v("warn"), // amber — computed/highlighted values
        "on-color": v("on-color"), // text on amber / red / green chips
        field: v("field"), // value boxes
        "field-ink": v("field-ink"),
        ink: {
          primary: v("ink-primary"),
          secondary: v("ink-secondary"),
          muted: v("ink-muted"),
        },
      },
      fontFamily: {
        sans: ["var(--font-sans)"],
        mono: ["var(--font-mono)"],
      },
    },
  },
  plugins: [],
} satisfies Config;
