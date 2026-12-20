import { z } from "zod";

/** Contract of the vision worker's POST /analyze response (vision/slabsense_vision/api.py). */

const side = z.object({
  cardFound: z.boolean(),
  quality: z
    .object({
      blurScore: z.number(),
      glareRatio: z.number(),
      cardWidthPx: z.number(),
      issues: z.array(z.enum(["blurry", "glare", "low_resolution"])),
    })
    .nullable(),
  centering: z
    .object({
      leftMm: z.number(),
      rightMm: z.number(),
      topMm: z.number(),
      bottomMm: z.number(),
      lr: z.number().min(0.5).max(1),
      tb: z.number().min(0.5).max(1),
    })
    .nullable(),
  wear: z
    .object({
      reliable: z.boolean(),
      corners: z.object({ topLeft: z.number(), topRight: z.number(), bottomRight: z.number(), bottomLeft: z.number() }),
      edges: z.object({ top: z.number(), bottom: z.number(), left: z.number(), right: z.number() }),
    })
    .nullable(),
});

export const visionResultSchema = z.object({
  modelVersion: z.string(),
  front: side,
  back: side.nullable(),
});

export type VisionResult = z.infer<typeof visionResultSchema>;
export type SideMeasurement = z.infer<typeof side>;

/** Defects the user reports because photos cannot reliably show them. */
export const selfReportSchema = z.object({
  crease: z.boolean().default(false),
  surfaceScratches: z.boolean().default(false),
  printLines: z.boolean().default(false),
  stainsOrDents: z.boolean().default(false),
});
export type SelfReport = z.infer<typeof selfReportSchema>;
export const NO_DEFECTS: SelfReport = { crease: false, surfaceScratches: false, printLines: false, stainsOrDents: false };
