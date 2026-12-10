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
  pending?: boolean; // a racer's submission waiting for an admin
  mine?: boolean; // the current racer submitted it
  createdAt: string;
};

const mb = (n: number | null) => (n ? `${(n / 1024 / 1024).toFixed(1)} MB` : "");

/** Upload and list a model/year's reference files (private Vercel Blob), each with an optional link — or a link alone. */
/**
 * mode "manage": the model's editors (admins on shared chassis) — change anything, approve submissions.
 * mode "submit": any racer on a shared chassis — adds go to an admin for review; they can change only their own pending ones.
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

  async function approve(id: string) {
    setError(null);
    const res = await fetch(`/api/files/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ approve: true }),
    });
    if (!res.ok) return setError((await res.json().catch(() => ({}))).error ?? "Couldn't approve it");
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
            const canChange = !readOnly && (mode === "manage" || (f.pending && f.mine));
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
              {f.pending && (
                <span className="rounded bg-warn/15 px-1.5 py-0.5 text-[10px] text-warn" title="An admin reviews it before everyone sees it">
                  {f.mine ? "Waiting for review" : "Pending review"}
                </span>
              )}
              <span className="font-mono text-[11px] text-ink-muted">{mb(f.size)}</span>
              {f.hasFile !== false && f.url && (
                <a href={f.url} target="_blank" rel="noreferrer" className="text-xs text-accent" title={f.url}>
                  Link ↗
                </a>
              )}
              {f.hasFile !== false && <a href={`/api/files/${f.id}?download=1`} className="text-xs text-accent">Download</a>}
              {f.pending && mode === "manage" && !readOnly && (
                <button onClick={() => approve(f.id)} className="text-xs font-medium text-accent hover:underline">
                  Approve
                </button>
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
                    {f.pending && mode === "manage" && !f.mine ? "Reject" : "Remove"}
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
          Add the manual, parts list, setup sheet or a link. An admin reviews it before everyone sees it; until then only you
          see it.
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
              : mode === "submit"
                ? "Submit for review"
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
