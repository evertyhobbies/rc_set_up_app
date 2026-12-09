// Browser-only: shrink a photo to send (keeps phone photos upright, caps the longest side).

export type ResizedImage = { dataUrl: string; width: number; height: number };

export async function resizeImage(
  file: File,
  maxSide = 1600,
  quality = 0.82,
): Promise<ResizedImage> {
  const bitmap = await createImageBitmap(file, {
    imageOrientation: "from-image",
  }).catch(() => null);
  const src: CanvasImageSource & { width: number; height: number } =
    bitmap ??
    (await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () =>
        reject(
          new Error(
            "That file isn't a photo this browser can open (try a JPEG or PNG)",
          ),
        );
      img.src = URL.createObjectURL(file);
    }));
  const scale = Math.min(1, maxSide / Math.max(src.width, src.height));
  const width = Math.max(1, Math.round(src.width * scale));
  const height = Math.max(1, Math.round(src.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")!.drawImage(src, 0, 0, width, height);
  bitmap?.close();
  let dataUrl = canvas.toDataURL("image/webp", quality);
  if (!dataUrl.startsWith("data:image/webp"))
    dataUrl = canvas.toDataURL("image/jpeg", quality); // Safari can't make WebP
  return { dataUrl, width, height };
}
