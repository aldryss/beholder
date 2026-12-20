import { visionResultSchema, type VisionResult } from "@/lib/grading/measurements";
import { AppError } from "../errors";

export type VisionClient = (front: Buffer, back: Buffer | null) => Promise<VisionResult>;

/** HTTP client for the Python vision worker. */
export const httpVisionClient: VisionClient = async (front, back) => {
  const url = process.env.VISION_URL;
  if (!url) throw new AppError("VALIDATION", "The vision service is not configured (VISION_URL)");
  const form = new FormData();
  form.append("front", new Blob([new Uint8Array(front)]), "front.jpg");
  if (back) form.append("back", new Blob([new Uint8Array(back)]), "back.jpg");
  let res: Response;
  try {
    res = await fetch(`${url}/analyze`, {
      method: "POST",
      body: form,
      headers: { "x-worker-token": process.env.VISION_TOKEN ?? "" },
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new AppError("VALIDATION", "The analysis service is unavailable, please retry in a minute (your credit was refunded)");
  }
  if (res.status === 422) throw new AppError("VALIDATION", "One of the photos could not be read (use JPEG, PNG or WebP)");
  if (!res.ok) throw new AppError("VALIDATION", `Analysis failed (HTTP ${res.status}), your credit was refunded`);
  return visionResultSchema.parse(await res.json());
};
