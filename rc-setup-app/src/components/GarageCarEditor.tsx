"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveCarNickname, saveModelDetails } from "@/app/garage/actions";
import { btnGhost, btnPrimary, input } from "./PageHeader";

type Model = { id: string; manufacturer: string; model: string; year: number | null; type: string | null; scale: string | null; downloadsUrl: string | null };

/** Garage → Edit: your name and notes for the car, plus the catalog model's details when you can change them. */
export function GarageCarEditor({
  model,
  nickname,
  notes,
  canEditModel,
  types,
  scales,
  onClose,
}: {
  model: Model;
  nickname: string;
  notes: string;
  canEditModel: boolean;
  types: string[];
  scales: string[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [nick, setNick] = useState(nickname);
  const [note, setNote] = useState(notes);
  const [m, setM] = useState({
    model: model.model,
    year: model.year ? String(model.year) : "",
    type: model.type ?? types[0] ?? "",
    scale: model.scale ?? scales[0] ?? "",
    downloadsUrl: model.downloadsUrl ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const modelChanged =
    m.model !== model.model ||
    m.year !== (model.year ? String(model.year) : "") ||
    m.type !== (model.type ?? "") ||
    m.scale !== (model.scale ?? "") ||
    m.downloadsUrl !== (model.downloadsUrl ?? "");

  const save = () =>
    start(async () => {
      setError(null);
      if (canEditModel && modelChanged) {
        const b = await saveModelDetails(model.id, {
          model: m.model,
          type: m.type,
          scale: m.scale,
          year: m.year.trim() ? Number(m.year) : null,
          downloadsUrl: m.downloadsUrl,
        });
        if (b.error) return setError(b.error);
      }
      const a = await saveCarNickname(model.id, { nickname: nick, notes: note });
      if (a.error) return setError(a.error);
      router.refresh();
      onClose();
    });

  const label = "block text-xs text-ink-secondary";
  return (
    <div className="mt-4 space-y-4 border-t border-line pt-4">
      <div className="space-y-2">
        <div className="text-[10px] font-medium uppercase tracking-wider text-ink-muted">Your car</div>
        <label className={label}>
          Name
          <input
            className={`${input} mt-0.5`}
            value={nick}
            onChange={(e) => setNick(e.target.value)}
            placeholder={`e.g. "Nascar #24" (blank shows ${model.manufacturer} ${model.model})`}
            aria-label="Car name"
          />
        </label>
        <label className={label}>
          Notes
          <textarea
            className={`${input} mt-0.5 min-h-[64px] resize-y`}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Chassis number, build date, motor, anything to remember"
            aria-label="Car notes"
          />
        </label>
        <p className="text-[11px] text-ink-muted">Only you see these. The name shows on your Garage card; the catalog name stays the same.</p>
      </div>

      {canEditModel ? (
        <div className="space-y-2">
          <div className="text-[10px] font-medium uppercase tracking-wider text-ink-muted">Model ({model.manufacturer})</div>
          <div className="grid grid-cols-[1fr_6rem] gap-2">
            <label className={label}>
              Model name
              <input className={`${input} mt-0.5`} value={m.model} onChange={(e) => setM({ ...m, model: e.target.value })} aria-label="Model name" />
            </label>
            <label className={label}>
              Year
              <input
                className={`${input} mt-0.5 font-mono`}
                inputMode="numeric"
                value={m.year}
                onChange={(e) => setM({ ...m, year: e.target.value.replace(/\D/g, "").slice(0, 4) })}
                aria-label="Year"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className={label}>
              Type
              <select className={`${input} mt-0.5`} value={m.type} onChange={(e) => setM({ ...m, type: e.target.value })} aria-label="Type">
                {types.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label className={label}>
              Scale
              <select className={`${input} mt-0.5`} value={m.scale} onChange={(e) => setM({ ...m, scale: e.target.value })} aria-label="Scale">
                {scales.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
          </div>
          <label className={label}>
            Manufacturer downloads page
            <input
              className={`${input} mt-0.5`}
              value={m.downloadsUrl}
              onChange={(e) => setM({ ...m, downloadsUrl: e.target.value })}
              placeholder="https://…"
              aria-label="Downloads page"
            />
          </label>
          <p className="text-[11px] text-ink-muted">
            Model name, type and scale change every year of this model in the catalog, for everyone who runs it. The year and downloads page
            change just this one.
          </p>
        </div>
      ) : (
        <p className="text-[11px] text-ink-muted">This model is in the shared catalog; only an admin can change its details.</p>
      )}

      {error && <p className="text-sm text-red-300">{error}</p>}
      <div className="flex gap-2">
        <button className={btnPrimary} disabled={pending} onClick={save}>
          {pending ? "Saving…" : "Save"}
        </button>
        <button className={btnGhost} onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  );
}
