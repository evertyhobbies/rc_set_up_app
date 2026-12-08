import { eq } from "drizzle-orm";
import { db } from "@/db";
import { modelDrawings } from "@/db/schema";

export type Drawing = { url: string; width: number; height: number; style: "line" | "original"; frontAxle: number; rearAxle: number };

/** The model's Summary drawing (without the image bytes), or null for the built-in chassis. */
export async function getDrawing(carModelId: string): Promise<Drawing | null> {
  const [d] = await db
    .select({
      width: modelDrawings.width,
      height: modelDrawings.height,
      style: modelDrawings.style,
      frontAxle: modelDrawings.frontAxle,
      rearAxle: modelDrawings.rearAxle,
      updatedAt: modelDrawings.updatedAt,
    })
    .from(modelDrawings)
    .where(eq(modelDrawings.carModelId, carModelId));
  if (!d) return null;
  return {
    url: `/api/models/${carModelId}/drawing?v=${d.updatedAt.getTime()}`,
    width: d.width,
    height: d.height,
    style: d.style === "original" ? "original" : "line",
    frontAxle: d.frontAxle,
    rearAxle: d.rearAxle,
  };
}
