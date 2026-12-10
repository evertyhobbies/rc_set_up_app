"use client";

import { useState } from "react";

/** Start or stop previewing the app as the demo racer (admins only; the server checks). */
export function PreviewToggle({ on, className, children }: { on: boolean; className?: string; children: React.ReactNode }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      className={className}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await fetch("/api/preview", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ on }) });
        window.location.href = on ? "/" : "/admin";
      }}
    >
      {busy ? "Switching…" : children}
    </button>
  );
}
