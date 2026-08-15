import { z } from "zod";

export const createExperimentSchema = z.object({
  name: z.string().min(3).max(200),
  hypothesis: z.string().min(3).max(2000),
  ownerNote: z.string().max(2000).optional(),
});
export type CreateExperimentInput = z.infer<typeof createExperimentSchema>;

export const createVariantSchema = z.object({
  experimentId: z.string().uuid(),
  kind: z.enum(["CONTROL", "CANDIDATE"]),
  label: z.string().min(1).max(100),
  description: z.string().max(1000).optional(),
  configSnapshot: z.record(z.string(), z.unknown()).default({}),
});
export type CreateVariantInput = z.infer<typeof createVariantSchema>;

export const setExperimentStatusSchema = z.object({
  experimentId: z.string().uuid(),
  status: z.enum(["DRAFT", "READY", "RUNNING", "PAUSED", "COMPLETE", "CANCELLED"]),
});
export type SetExperimentStatusInput = z.infer<typeof setExperimentStatusSchema>;
