"use client";

import { useEffect, useState, useTransition } from "react";
import { saveTimers } from "@/app/racer/actions";
import { askNotifyPermission, chime, notify } from "@/lib/alerts";
import { btnGhost, btnPrimary } from "../PageHeader";

type Timers = { turnaroundSec: number; alertMin: number; tireSauceMin: number | null };

const card = "rounded-md border border-line bg-surface-1 p-4";
const hint = "text-xs text-ink-muted";

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

function Stepper({
  value,
  onChange,
  step,
  min,
  max,
  format,
  label,
  disabled,
}: {
  value: number;
  onChange: (n: number) => void;
  step: number;
  min: number;
  max: number;
  format: (n: number) => string;
  label: string;
  disabled?: boolean;
}) {
  const b = "h-9 w-9 rounded-md border border-line bg-surface-2 text-lg leading-none text-ink-primary hover:border-accent/40 disabled:opacity-30";
  return (
    <div className={`flex items-center gap-2 ${disabled ? "opacity-40" : ""}`}>
      <button type="button" className={b} disabled={disabled || value <= min} onClick={() => onChange(Math.max(min, value - step))} aria-label={`Less ${label}`}>
        −
      </button>
      <span className="w-20 text-center font-mono text-xl text-accent" aria-label={label}>
        {format(value)}
      </span>
      <button type="button" className={b} disabled={disabled || value >= max} onClick={() => onChange(Math.min(max, value + step))} aria-label={`More ${label}`}>
        +
      </button>
    </div>
  );
}

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? "bg-accent" : "bg-surface-2 ring-1 ring-line"}`}
    >
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-ink-primary transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}

export function TimerSettings({ initial }: { initial: Timers }) {
  const [turn, setTurn] = useState(initial.turnaroundSec);
  const [alertOn, setAlertOn] = useState(initial.alertMin > 0);
  const [alertMin, setAlertMin] = useState(initial.alertMin > 0 ? initial.alertMin : 10);
  const [sauceOn, setSauceOn] = useState(initial.tireSauceMin != null);
  const [sauceMin, setSauceMin] = useState(initial.tireSauceMin ?? 20);
  const [saved, setSaved] = useState(initial);
  const [msg, setMsg] = useState<string | null>(null);
  const [perm, setPerm] = useState<string>("default");
  const [pending, start] = useTransition();

  useEffect(() => {
    setPerm(typeof Notification === "undefined" ? "unsupported" : Notification.permission);
  }, []);

  const current: Timers = { turnaroundSec: turn, alertMin: alertOn ? alertMin : 0, tireSauceMin: sauceOn ? sauceMin : null };
  const dirty = JSON.stringify(current) !== JSON.stringify(saved);

  // Timeline preview: the last 30 minutes (or more if a timer reaches further back) before your race
  const span = Math.max(30, sauceOn ? sauceMin + 5 : 0, alertOn ? alertMin + 5 : 0);
  const pos = (min: number) => `${100 - (min / span) * 100}%`;

  return (
    <div className="space-y-4">
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-medium text-ink-primary">Turnaround between races</h2>
            <p className={hint}>
              Time from one race ending to the next starting. LiveRC doesn&apos;t publish start times, so your countdown adds this to each
              race&apos;s length to estimate when you&apos;re up.
            </p>
          </div>
          <Stepper value={turn} onChange={setTurn} step={15} min={0} max={600} format={mmss} label="turnaround" />
        </div>
      </section>

      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <Toggle on={alertOn} onChange={setAlertOn} label="Race alert" />
            <div className="min-w-0">
              <h2 className="text-sm font-medium text-ink-primary">Race alert</h2>
              <p className={hint}>Chime and notify me this long before my race.</p>
            </div>
          </div>
          <Stepper value={alertMin} onChange={setAlertMin} step={1} min={1} max={60} format={(n) => `${n} min`} label="race alert minutes" disabled={!alertOn} />
        </div>
      </section>

      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <Toggle on={sauceOn} onChange={setSauceOn} label="Tire sauce timer" />
            <div className="min-w-0">
              <h2 className="text-sm font-medium text-ink-primary">Tire sauce timer</h2>
              <p className={hint}>Tell me when to sauce my tires, this long before my heat.</p>
            </div>
          </div>
          <Stepper value={sauceMin} onChange={setSauceMin} step={1} min={1} max={120} format={(n) => `${n} min`} label="tire sauce minutes" disabled={!sauceOn} />
        </div>
      </section>

      {/* What the countdown will do */}
      <section className={card}>
        <div className="mb-3 text-xs font-medium uppercase tracking-wide text-ink-muted">Before each race</div>
        <div className="relative mx-2 mb-8 mt-6 h-1 rounded bg-surface-2">
          {sauceOn && (
            <div className="absolute -top-1 h-3 w-3 -translate-x-1/2 rounded-full bg-warn" style={{ left: pos(sauceMin) }}>
              <span className="absolute left-1/2 top-4 -translate-x-1/2 whitespace-nowrap text-[11px] text-warn">Sauce −{sauceMin}m</span>
            </div>
          )}
          {alertOn && (
            <div className="absolute -top-1 h-3 w-3 -translate-x-1/2 rounded-full bg-accent" style={{ left: pos(alertMin) }}>
              <span className="absolute bottom-4 left-1/2 -translate-x-1/2 whitespace-nowrap text-[11px] text-accent">Alert −{alertMin}m</span>
            </div>
          )}
          <div className="absolute -top-1.5 right-0 h-4 w-1 rounded bg-ink-primary">
            <span className="absolute right-0 top-5 whitespace-nowrap text-[11px] text-ink-primary">Your race</span>
          </div>
          <span className="absolute left-0 top-4 text-[11px] text-ink-muted">−{span}m</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
          <button
            type="button"
            className={btnGhost}
            onClick={async () => {
              chime("race");
              const p = await askNotifyPermission();
              setPerm(p);
              notify("Test alert", "This is how your race alert will look.");
            }}
          >
            Test alert
          </button>
          <span className={hint}>
            {perm === "granted"
              ? "Notifications are on for this device."
              : perm === "denied"
                ? "Notifications are blocked for this site in your browser settings; you'll still get the chime while the dashboard is open."
                : perm === "unsupported"
                  ? "This browser can't show notifications; you'll get the chime while the dashboard is open."
                  : "Tap Test alert to allow notifications on this device."}
          </span>
        </div>
      </section>

      <div className="flex items-center gap-3">
        <button
          className={btnPrimary}
          disabled={!dirty || pending}
          onClick={() =>
            start(async () => {
              setMsg(null);
              const r = await saveTimers(current);
              if (r.error) setMsg(r.error);
              else {
                setSaved(current);
                setMsg("Saved");
              }
            })
          }
        >
          {pending ? "Saving…" : "Save timers"}
        </button>
        {msg && <span className={`text-sm ${msg === "Saved" ? "text-accent" : "text-red-300"}`}>{msg}</span>}
      </div>
    </div>
  );
}
