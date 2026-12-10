"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { TimingSettings } from "./TimingSettings";
import { TimerSettings } from "./TimerSettings";

type Props = React.ComponentProps<typeof TimingSettings> & {
  label?: string;
  timer: React.ComponentProps<typeof TimerSettings>["initial"];
};

/**
 * "Change event" on the Racer Dashboard: the Timing settings (track, event, transponders) in a pop-up,
 * so the event can be switched without leaving the dashboard. Each choice saves as it's made.
 */
export function EventDialog({ label = "Change event", timer, ...timing }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const close = () => {
    setOpen(false);
    router.refresh();
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="ml-2 inline-flex items-center rounded-md border border-line bg-surface-1 px-2 py-0.5 align-middle text-xs font-medium text-ink-primary hover:border-accent/40 hover:text-accent"
      >
        {label}
      </button>
      <dialog
        ref={ref}
        onClose={() => open && close()}
        onClick={(e) => e.target === ref.current && close()}
        aria-label="Track, event and transponders"
        className="w-[min(44rem,calc(100vw-1.5rem))] max-w-none rounded-xl border border-line bg-surface-0 p-0 text-ink-primary backdrop:bg-black/60"
      >
        {open && (
          <div className="max-h-[85vh] overflow-y-auto p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-medium">Track, event and timer</h2>
                <p className="text-xs text-ink-muted">
                  Pick the LiveRC track and race, then tick the transponders you&apos;re running. Changes save as you go.
                </p>
              </div>
              <button
                type="button"
                onClick={close}
                className="rounded-md bg-accent px-3.5 py-1.5 text-sm font-medium text-on-accent hover:brightness-110"
              >
                Done
              </button>
            </div>
            <TimingSettings {...timing} />
            <h3 className="mb-2 mt-5 text-sm font-medium">Race timer</h3>
            <TimerSettings initial={timer} />
          </div>
        )}
      </dialog>
    </>
  );
}
