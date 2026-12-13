"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { upload } from "@vercel/blob/client";
import { btnPrimary, input } from "./PageHeader";
import { FILE_KINDS } from "@/lib/fileKinds";


type FileRow = {
  id: string;
  kind: string;
  title: string;
  filename: string | null;
  size: number | null;
  url?: string | null;
  hasFile?: boolean;
  status?: string; // approved | private (only the racer who added it) | pending (suggested for everyone)
  mine?: boolean; // the current racer added it
  note?: string | null; // the admin's note when they declined it
  createdAt: string;
};

const mb = (n: number | null) => (n ? `${(n / 1024 / 1024).toFixed(1)} MB` : "");

/** Upload and list a model/year's reference files (private Vercel Blob), each with an optional link — or a link alone. */
/**
 * mode "manage": the model's editors (admins on shared chassis) — change anything, approve submissions.
 * mode "submit": any racer on a shared chassis — what they add is theirs only until they suggest it for everyone;
 * an admin then approves or declines it. They can change their own until it's approved.
 */
export function FileManager({
  carModelId,
  files,
  readOnly = false,
  mode = "manage",
}: {
  carModelId: string;
  files: FileRow[];
  readOnly?: boolean;
  mode?: "manage" | "submit";
}) {
  const router = useRouter();
  const [kind, setKind] = useState("manual");
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [link, setLink] = useState("");
  const [editingLink, setEditingLink] = useState<string | null>(null);
  const [linkDraft, setLinkDraft] = useState("");
  const [declining, setDeclining] = useState<string | null>(null);
  const [note, setNote] = useState("");

  async function send() {
    if (!file && !link.trim()) return;
    setError(null);
    setProgress(0);
    try {
      if (!file) {
        // A link on its own
        const res = await fetch("/api/files", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ carModelId, kind, title: title.trim() || FILE_KINDS[kind], url: link.trim() }),
        });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Couldn't save the link");
        setLink("");
        setTitle("");
        setProgress(null);
        router.refresh();
        return;
      }
      const safe = file.name.replace(/[^\w.\-]+/g, "_");
      const blob = await upload(`models/${carModelId}/${safe}`, file, {
        access: "private",
        handleUploadUrl: "/api/files/upload",
        contentType: file.type || "application/pdf",
        multipart: file.size > 20 * 1024 * 1024,
        onUploadProgress: (p) => setProgress(Math.round(p.percentage)),
      });
      const res = await fetch("/api/files", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          carModelId,
          kind,
          title: title.trim() || FILE_KINDS[kind],
          filename: file.name,
          pathname: blob.pathname,
          contentType: blob.contentType,
          size: file.size,
          url: link.trim() || undefined,
        }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Couldn't save the file record");
      setFile(null);
      setTitle("");
      setLink("");
      setProgress(null);
      router.refresh();
    } catch (e) {
      const msg = (e as Error).message;
      setError(/token|BLOB_|store/i.test(msg) ? `File storage isn't connected yet (${msg}). Connect a Vercel Blob store to this project.` : msg);
      setProgress(null);
    }
  }

  async function saveLink(id: string) {
    setError(null);
    const res = await fetch(`/api/files/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: linkDraft.trim() }),
    });
    if (!res.ok) return setError((await res.json().catch(() => ({}))).error ?? "Couldn't save the link");
    setEditingLink(null);
    router.refresh();
  }

  /** suggest / withdraw (the racer who added it), approve / decline (admin) */
  async function review(id: string, body: Record<string, unknown>) {
    setError(null);
    const res = await fetch(`/api/files/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) return setError((await res.json().catch(() => ({}))).error ?? "That didn't save");
    setDeclining(null);
    setNote("");
    router.refresh();
  }

  async function remove(id: string) {
    setRemoving(id);
    await fetch(`/api/files/${id}`, { method: "DELETE" });
    setRemoving(null);
    router.refresh();
  }

  return (
    <div className="space-y-3">
      {files.length > 0 ? (
        <ul className="divide-y divide-line/60 rounded-md border border-line">
          {files.map((f) => {
            const pending = f.status === "pending";
            const own = f.status === "private";
            const canChange = !readOnly && (f.mine ? f.status !== "approved" : mode === "manage" && !own);
            const reviewer = pending && mode === "manage" && !f.mine && !readOnly;
            return (
            <li key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
              <span className="w-24 shrink-0 font-mono text-[10px] uppercase text-ink-muted">{FILE_KINDS[f.kind] ?? f.kind}</span>
              <a
                href={f.hasFile === false ? (f.url ?? "#") : `/api/files/${f.id}`}
                target="_blank"
                rel="noreferrer"
                className="min-w-0 flex-1 truncate text-sm text-ink-primary hover:text-accent"
              >
                {f.title}
                {f.hasFile === false && " ↗"}
              </a>
              {own && f.mine && (
                <span className="rounded border border-line px-1.5 py-0.5 text-[10px] text-ink-muted" title="Only you see it">
                  Only you
                </span>
              )}
              {pending && (
                <span className="rounded bg-warn/15 px-1.5 py-0.5 text-[10px] text-warn" title="An admin reviews it before everyone sees it">
                  {f.mine ? "Suggested · waiting for review" : "Suggested for everyone"}
                </span>
              )}
              <span className="font-mono text-[11px] text-ink-muted">{mb(f.size)}</span>
              {f.hasFile !== false && f.url && (
                <a href={f.url} target="_blank" rel="noreferrer" className="text-xs text-accent" title={f.url}>
                  Link ↗
                </a>
              )}
              {f.hasFile !== false && <a href={`/api/files/${f.id}?download=1`} className="text-xs text-accent">Download</a>}
              {own && f.mine && !readOnly && (
                <button onClick={() => review(f.id, { suggest: true })} className="text-xs font-medium text-accent hover:underline">
                  Suggest for everyone
                </button>
              )}
              {pending && f.mine && !readOnly && (
                <button onClick={() => review(f.id, { withdraw: true })} className="text-xs text-ink-muted hover:text-accent">
                  Withdraw
                </button>
              )}
              {reviewer && (
                <>
                  <button onClick={() => review(f.id, { approve: true })} className="text-xs font-medium text-accent hover:underline">
                    Approve for everyone
                  </button>
                  <button onClick={() => setDeclining(f.id)} className="text-xs text-ink-muted hover:text-red-300">
                    Decline…
                  </button>
                </>
              )}
              {declining === f.id && (
                <span className="flex w-full items-center gap-2 sm:pl-[108px]">
                  <input
                    className={`${input} flex-1 py-1 text-xs`}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && review(f.id, { decline: true, note })}
                    placeholder="Why (the racer sees this; it stays in their list)"
                    aria-label={`Why decline ${f.title}`}
                    autoFocus
                  />
                  <button onClick={() => review(f.id, { decline: true, note })} className="text-xs text-red-300">Decline</button>
                  <button onClick={() => setDeclining(null)} className="text-xs text-ink-muted">Cancel</button>
                </span>
              )}
              {own && f.mine && f.note && (
                <span className="w-full text-[11px] text-ink-muted sm:pl-[108px]">Not added to everyone&apos;s list: {f.note}</span>
              )}
              {canChange && editingLink !== f.id && (
                <button
                  onClick={() => {
                    setEditingLink(f.id);
                    setLinkDraft(f.url ?? "");
                  }}
                  className="text-xs text-ink-muted hover:text-accent"
                >
                  {f.url ? "Edit link" : "Add link"}
                </button>
              )}
              {canChange && editingLink === f.id && (
                <span className="flex w-full items-center gap-2 sm:pl-[108px]">
                  <input
                    className={`${input} flex-1 py-1 text-xs`}
                    value={linkDraft}
                    onChange={(e) => setLinkDraft(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && saveLink(f.id)}
                    placeholder="https://…"
                    aria-label={`Link for ${f.title}`}
                    autoFocus
                  />
                  <button onClick={() => saveLink(f.id)} className="text-xs text-accent">Save</button>
                  <button onClick={() => setEditingLink(null)} className="text-xs text-ink-muted">Cancel</button>
                </span>
              )}
              {canChange &&
                (removing === f.id ? (
                  <span className="text-xs text-ink-muted">Removing…</span>
                ) : (
                  <button onClick={() => remove(f.id)} className="text-xs text-ink-muted hover:text-red-300">
                    Remove
                  </button>
                ))}
            </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-ink-muted">Nothing here yet.</p>
      )}

      {!readOnly && mode === "submit" && (
        <p className="text-xs text-ink-muted">
          Add the manual, exploded view, blank setup sheet or a link. It&apos;s yours only; use Suggest for everyone on one to
          send it to the admin for everyone&apos;s list.
        </p>
      )}
      {!readOnly && (
        <div className="grid gap-2 rounded-md border border-dashed border-line p-3 sm:grid-cols-[150px_1fr_1fr_auto]">
          <select className={input} value={kind} onChange={(e) => setKind(e.target.value)} aria-label="File type">
            {Object.entries(FILE_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <input className={input} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={`Title (default: ${FILE_KINDS[kind]})`} />
          <input
            className={`${input} py-1.5 file:mr-2 file:rounded file:border-0 file:bg-surface-1 file:px-2 file:py-1 file:text-xs file:text-ink-primary`}
            type="file"
            accept="application/pdf,image/*"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <button onClick={send} disabled={(!file && !link.trim()) || progress !== null} className={btnPrimary}>
            {progress !== null
              ? file
                ? `${progress}%`
                : "Saving…"
              : file || !link.trim()
                  ? "Upload"
                  : "Save link"}
          </button>
          <input
            className={`${input} sm:col-span-4`}
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="Link (optional) — the maker's page or PDF. Add it with a file, or on its own."
            aria-label="Link"
            inputMode="url"
          />
          {error && <p className="text-sm text-red-300 sm:col-span-4">{error}</p>}
        </div>
      )}
    </div>
  );
}
