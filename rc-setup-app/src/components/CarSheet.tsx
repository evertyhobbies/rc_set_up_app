"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { chassisSheetFor, ownSheetFor, setCarSheet } from "@/app/garage/[id]/actions";
import { SheetImporter } from "./SheetImporter";
import { btnPrimary, input } from "./PageHeader";

export type SheetChoice = { id: string; label: string; group: string };
/** A setup sheet PDF uploaded to this chassis's files */
export type ChassisSheetFile = { id: string; title: string; filename: string };

/**
 * Which setup sheet a garage car uses: a sheet from App Setup, or the racer's own editable PDF
 * (a filled-in one puts its values into the master). Shown open when the car has no sheet yet.
 */
export function CarSheet({
  garageCarId,
  masterId,
  choices,
  current,
  usingOwn,
  myVersion,
  picked,
  chassisHasSheet,
  defaultName,
  chassisFiles = [],
  editsChassis = false,
  sharedChassis = false,
}: {
  chassisFiles?: ChassisSheetFile[];
  /** You edit the chassis: a sheet from its files becomes the chassis's own sheet, not just yours */
  editsChassis?: boolean;
  sharedChassis?: boolean;
  garageCarId: string;
  masterId: string;
  choices: SheetChoice[];
  current: string | null; // the sheet's name, or null when the car has none yet
  usingOwn: boolean;
  myVersion: boolean; // the racer's own version of the chassis layout
  picked: boolean; // a sheet other than the chassis's own
  chassisHasSheet: boolean;
  defaultName: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(!current);
  const [tab, setTab] = useState<"files" | "pick" | "upload">(
    chassisFiles.length ? "files" : choices.length ? "pick" : "upload",
  );
  const [fileId, setFileId] = useState(chassisFiles[0]?.id ?? "");
  const file = chassisFiles.find((f) => f.id === fileId);
  const [choice, setChoice] = useState(choices[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const use = (id: string | null) =>
    start(async () => {
      setError(null);
      const r = await setCarSheet(garageCarId, id);
      if ("error" in r) setError(r.error ?? "Couldn't change the sheet");
      else {
        setOpen(false);
        router.refresh();
      }
    });

  const groups = [...new Set(choices.map((c) => c.group))];
  const tabCls = (on: boolean) =>
    `rounded px-3 py-1.5 text-sm ${on ? "bg-accent/15 text-accent" : "text-ink-secondary hover:text-ink-primary"}`;

  if (!open)
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
        <span>
          Sheet: <span className="text-ink-secondary">{current}</span>
          {usingOwn ? " (your own)" : myVersion ? " (my version)" : picked ? " (from App Setup)" : ""}
        </span>
        <button onClick={() => setOpen(true)} className="font-medium text-accent">
          Change sheet
        </button>
        {picked && chassisHasSheet && (
          <button onClick={() => use(null)} disabled={pending} className="font-medium text-accent">
            Use this chassis&apos;s layout
          </button>
        )}
        {error && <span className="text-red-300">{error}</span>}
      </div>
    );

  return (
    <div className="space-y-3">
      {!current && (
        <p className="text-sm text-ink-secondary">
          This car needs a setup sheet.{" "}
          {chassisFiles.length
            ? "This chassis has a setup sheet in its files, so that's the default. Or use one from App Setup, or upload your own editable PDF."
            : "Use one that's been set up in App Setup, or upload your own editable PDF."}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-1">
        {chassisFiles.length > 0 && (
          <button onClick={() => setTab("files")} className={tabCls(tab === "files")}>
            This chassis&apos;s sheet
          </button>
        )}
        <button onClick={() => setTab("pick")} className={tabCls(tab === "pick")}>
          Sheet from App Setup
        </button>
        <button onClick={() => setTab("upload")} className={tabCls(tab === "upload")}>
          Upload my own sheet
        </button>
        {current && (
          <button onClick={() => setOpen(false)} className="ml-auto text-xs text-ink-muted hover:text-ink-primary">
            Cancel
          </button>
        )}
      </div>

      {tab === "files" && file && (
        <div className="space-y-2">
          {chassisFiles.length > 1 && (
            <select className={input} value={fileId} onChange={(e) => setFileId(e.target.value)} aria-label="Setup sheet file">
              {chassisFiles.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.title}
                </option>
              ))}
            </select>
          )}
          <p className="text-xs text-ink-muted">
            {editsChassis
              ? sharedChassis
                ? `From this chassis's files: "${file.title}". It becomes this chassis's setup sheet, so every car on it (everyone's) uses it.`
                : `From this chassis's files: "${file.title}". It becomes this chassis's setup sheet for all your cars on it.`
              : `From this chassis's files: "${file.title}". It becomes your own sheet for this car.`}{" "}
            Use the editable (fillable) version; values already filled in can go into this car&apos;s Master.
          </p>
          <SheetImporter
            key={file.id}
            source={{ url: `/api/files/${file.id}`, filename: file.filename }}
            prepare={() => (editsChassis ? chassisSheetFor(garageCarId) : ownSheetFor(garageCarId))}
            defaultName={defaultName}
            setups={[{ id: masterId, name: "Master" }]}
            doneHref={`/garage/${garageCarId}`}
          />
        </div>
      )}

      {tab === "pick" &&
        (choices.length ? (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <select className={`${input} min-w-0 flex-1`} value={choice} onChange={(e) => setChoice(e.target.value)} aria-label="Setup sheet">
                {groups.map((g) => (
                  <optgroup key={g} label={g}>
                    {choices
                      .filter((c) => c.group === g)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
              <button onClick={() => use(choice)} disabled={pending || !choice} className={btnPrimary}>
                {pending ? "Saving…" : "Use this sheet"}
              </button>
            </div>
            <p className="text-xs text-ink-muted">
              Sheets from the same car family usually match (an X4 &apos;24 sheet works for an X4 &apos;22). Anything
              already entered moves over to boxes with the same name.
            </p>
          </div>
        ) : (
          <p className="text-sm text-ink-muted">No sheets have been set up in App Setup yet. Upload your own instead.</p>
        ))}

      {tab === "upload" && (
        <div className="space-y-2">
          <p className="text-xs text-ink-muted">
            Use the editable (fillable) PDF. If you&apos;ve already filled it in, those values go straight into this
            car&apos;s Master. Only you see your own sheet; to share it with everyone, also add it under Files.
          </p>
          <SheetImporter
            prepare={() => ownSheetFor(garageCarId)}
            defaultName={defaultName}
            setups={[{ id: masterId, name: "Master" }]}
            doneHref={`/garage/${garageCarId}`}
          />
        </div>
      )}

      {error && <p className="text-sm text-red-300">{error}</p>}
    </div>
  );
}
