"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { resizeImage, type ResizedImage } from "@/lib/resizeImage";
import { PhotoCropper } from "./PhotoCropper";
import { photoFor, type PickOption } from "@/lib/catalogPicks";
import {
  createGarageCar,
  deleteGarageCar,
  updateGarageCar,
  type CarInput,
} from "@/app/garage/actions";
import { btnDanger, btnGhost, btnPrimary, input } from "./PageHeader";

export type ChassisChoice = {
  id: string;
  manufacturer: string;
  name: string;
  type: string;
  scale: string | null;
};
export type PartChoice = { id: string; label: string };
export type EditableCar = CarInput & {
  id: string;
  versions: number;
  photoV: number | null;
};

/** Add or edit a garage car: a name and class on a catalog chassis, plus body, motor, ESC and notes. */
export function GarageCarEditor({
  car,
  chassis,
  motors,
  escs,
  bodies = [],
  onClose,
}: {
  car: EditableCar | null; // null = new car
  chassis: ChassisChoice[];
  motors: PartChoice[];
  escs: PartChoice[];
  bodies?: PickOption[]; // catalog bodies to pick from, some with a photo
  onClose: () => void;
}) {
  const router = useRouter();
  const [f, setF] = useState<CarInput>(
    car ?? {
      name: "",
      carClass: "",
      body: "",
      notes: "",
      chassisModelId: "",
      motorPartId: null,
      escPartId: null,
    },
  );
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // undefined = unchanged, null = remove, else the new crop (and the new full photo, when one was picked)
  const [photo, setPhoto] = useState<
    { crop: ResizedImage; original: ResizedImage | null } | null | undefined
  >(undefined);
  const [photoBusy, setPhotoBusy] = useState(false);
  // Cropping: the photo being framed, and the full photo to keep with it (null = keep the saved one)
  const [cropping, setCropping] = useState<{
    src: string;
    original: ResizedImage | null;
  } | null>(null);
  const shownPhoto = photo
    ? photo.crop.dataUrl
    : photo === null
      ? null
      : car?.photoV
        ? `/api/garage/${car.id}/photo?v=${car.photoV}`
        : null;
  const savedOriginal =
    photo === undefined && car?.photoV
      ? `/api/garage/${car.id}/photo?original=1&v=${car.photoV}`
      : null;
  const [pending, start] = useTransition();
  const locked = !!car && car.versions > 0;
  const set = (patch: Partial<CarInput>) => setF({ ...f, ...patch });

  const byMfr = new Map<string, ChassisChoice[]>();
  for (const c of chassis)
    byMfr.set(c.manufacturer, [...(byMfr.get(c.manufacturer) ?? []), c]);

  const save = () =>
    start(async () => {
      setError(null);
      const r = car
        ? await updateGarageCar(car.id, f)
        : await createGarageCar(f);
      if (r.error) return setError(r.error);
      const id = car?.id ?? r.id;
      if (id && photo) {
        const res = await fetch(`/api/garage/${id}/photo`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            image: photo.crop.dataUrl,
            width: photo.crop.width,
            height: photo.crop.height,
            ...(photo.original ? { original: photo.original.dataUrl } : {}),
          }),
        });
        if (!res.ok)
          return setError(
            ((await res.json().catch(() => ({}))) as { error?: string })
              .error ?? "The photo didn't save",
          );
      } else if (id && photo === null)
        await fetch(`/api/garage/${id}/photo`, { method: "DELETE" });
      router.refresh();
      onClose();
    });
  const remove = () =>
    start(async () => {
      setError(null);
      const r = await deleteGarageCar(car!.id);
      if (r.error) return setError(r.error);
      router.refresh();
      onClose();
    });

  const label = "block text-xs text-ink-secondary";
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>
          Name
          <input
            className={`${input} mt-0.5`}
            value={f.name}
            onChange={(e) => set({ name: e.target.value })}
            placeholder="e.g. 25.5 TC"
            aria-label="Car name"
            autoFocus={!car}
          />
        </label>
        <label className={label}>
          Class
          <input
            className={`${input} mt-0.5`}
            value={f.carClass}
            onChange={(e) => set({ carClass: e.target.value })}
            placeholder="e.g. 25.5 Touring, 21.5 USGT"
            aria-label="Class"
          />
        </label>
      </div>

      <label className={label}>
        Chassis
        <select
          className={`${input} mt-0.5 disabled:opacity-60`}
          value={f.chassisModelId}
          onChange={(e) => set({ chassisModelId: e.target.value })}
          disabled={locked}
          aria-label="Chassis"
        >
          <option value="">Pick the chassis it&apos;s built on…</option>
          {[...byMfr.entries()].map(([m, list]) => (
            <optgroup key={m} label={m}>
              {list.map((c) => (
                <option key={c.id} value={c.id}>
                  {m} {c.name} · {c.type}
                  {c.scale ? ` ${c.scale}` : ""}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        {locked && (
          <span className="mt-0.5 block text-[11px] text-ink-muted">
            Fixed: this car has setup versions on this chassis&apos;s sheet.
          </span>
        )}
      </label>

      <div className={label}>
        Photo
        {cropping ? (
          <div className="mt-1">
            <PhotoCropper
              src={cropping.src}
              onDone={(crop) => {
                setPhoto({
                  crop,
                  original:
                    cropping.original ?? (photo ? photo.original : null),
                });
                setCropping(null);
              }}
              onCancel={() => setCropping(null)}
            />
          </div>
        ) : (
          <div className="mt-0.5 flex items-center gap-3">
            {shownPhoto ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={shownPhoto}
                alt=""
                className="aspect-[4/5] w-20 rounded-md border border-line object-cover"
              />
            ) : (
              <div className="flex aspect-[4/5] w-20 items-center justify-center rounded-md border border-dashed border-line text-center text-[11px] text-ink-muted">
                No photo
              </div>
            )}
            <div className="flex flex-col items-start gap-1.5">
              <label className="cursor-pointer rounded-md border border-line px-3 py-1.5 text-sm text-ink-primary hover:border-accent/40">
                {photoBusy
                  ? "Reading…"
                  : shownPhoto
                    ? "Change photo"
                    : "Add photo"}
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  aria-label="Car photo"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    setPhotoBusy(true);
                    setError(null);
                    try {
                      const original = await resizeImage(file, 2000);
                      setCropping({ src: original.dataUrl, original });
                    } catch (err) {
                      setError(
                        err instanceof Error
                          ? err.message
                          : "Couldn't read that photo",
                      );
                    } finally {
                      setPhotoBusy(false);
                    }
                  }}
                />
              </label>
              {shownPhoto && (
                <button
                  type="button"
                  className="text-xs text-ink-secondary hover:text-accent"
                  onClick={() =>
                    setCropping({
                      src:
                        photo?.original?.dataUrl ?? savedOriginal ?? shownPhoto,
                      original: null,
                    })
                  }
                >
                  Crop photo
                </button>
              )}
              {shownPhoto && (
                <button
                  type="button"
                  className="text-xs text-ink-muted hover:text-red-300"
                  onClick={() => setPhoto(null)}
                >
                  Remove photo
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <label className={label}>
        Body
        <input
          className={`${input} mt-0.5`}
          value={f.body}
          onChange={(e) => set({ body: e.target.value })}
          placeholder="Pick from the catalog or type, e.g. Porsche 911 GT3 R"
          aria-label="Body"
          list="garage-bodies"
        />
        <datalist id="garage-bodies">
          {bodies.map((o, i) => (
            <option key={i} value={o.value} label={o.label}>
              {o.label}
            </option>
          ))}
        </datalist>
        {photoFor(bodies, f.body) && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photoFor(bodies, f.body)}
            alt={`${f.body} photo`}
            className="mt-1.5 aspect-[4/3] w-40 rounded-md border border-line object-cover"
          />
        )}
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>
          Motor
          <select
            className={`${input} mt-0.5`}
            value={f.motorPartId ?? ""}
            onChange={(e) => set({ motorPartId: e.target.value || null })}
            aria-label="Motor"
          >
            <option value="">
              {motors.length ? "None" : "None in My Parts yet"}
            </option>
            {motors.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          ESC
          <select
            className={`${input} mt-0.5`}
            value={f.escPartId ?? ""}
            onChange={(e) => set({ escPartId: e.target.value || null })}
            aria-label="ESC"
          >
            <option value="">
              {escs.length ? "None" : "None in My Parts yet"}
            </option>
            {escs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className={label}>
        Notes
        <textarea
          className={`${input} mt-0.5 min-h-[64px] resize-y`}
          value={f.notes}
          onChange={(e) => set({ notes: e.target.value })}
          placeholder="Chassis number, build date, anything to remember"
          aria-label="Notes"
        />
      </label>

      {error && <p className="text-sm text-red-300">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          className={btnPrimary}
          disabled={
            pending ||
            photoBusy ||
            !!cropping ||
            !f.name.trim() ||
            !f.chassisModelId
          }
        >
          {pending ? "Saving…" : car ? "Save" : "Add car"}
        </button>
        <button type="button" className={btnGhost} onClick={onClose}>
          Cancel
        </button>
        {car && (
          <span className="ml-auto">
            {confirmDelete ? (
              <button
                type="button"
                className={btnDanger}
                disabled={pending}
                onClick={remove}
              >
                Delete {car.name}?
              </button>
            ) : (
              <button
                type="button"
                className="text-xs text-ink-muted hover:text-red-300"
                onClick={() => setConfirmDelete(true)}
              >
                Delete car
              </button>
            )}
          </span>
        )}
      </div>
    </form>
  );
}
