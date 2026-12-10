"use client";

import { useRef, useState } from "react";

/**
 * LiveRC's live pages don't update when shown inside another site (they sit on "Waiting for event to
 * start…"), so live timing opens in a small window of its own, beside the dashboard.
 */
export function LivePopout({ url, what = "Live timing" }: { url: string; what?: string }) {
  const win = useRef<Window | null>(null);
  const [opened, setOpened] = useState(false);
  const open = () => {
    if (win.current && !win.current.closed) {
      win.current.location.href = url;
      win.current.focus();
      return;
    }
    const w = Math.min(980, window.screen.availWidth - 40);
    const h = Math.min(760, window.screen.availHeight - 80);
    win.current = window.open(url, "liverc-live", `popup,width=${w},height=${h},left=${window.screen.availWidth - w - 20},top=40`);
    // Popups blocked: fall back to a new tab
    if (!win.current) window.open(url, "_blank", "noopener");
    setOpened(true);
  };
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
      <p className="text-sm font-medium text-ink-primary">{what} opens in its own window</p>
      <p className="max-w-sm text-xs text-ink-secondary">
        LiveRC doesn&apos;t update its live pages inside the app, so they open beside the dashboard instead. Keep the window
        next to this one; it updates on its own.
      </p>
      <button
        onClick={open}
        className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-on-accent hover:brightness-110"
      >
        {opened ? `Bring ${what.toLowerCase()} to front` : `Pop out ${what.toLowerCase()}`} ↗
      </button>
      <a href={url} target="_blank" rel="noreferrer" className="text-xs text-ink-muted hover:text-accent">
        Or open it in a new tab
      </a>
    </div>
  );
}
