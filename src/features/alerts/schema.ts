import { z } from "zod";

export const createAlertRuleSchema = z
  .object({
    category: z.enum(["price", "portfolio-risk"]),
    /** Required for "price" alerts — the structured fields the trigger engine actually evaluates. Optional here since "portfolio-risk"/AI rows don't have a per-asset threshold shape. */
    symbol: z.string().min(1).optional(),
    alertType: z.enum(["price_above", "price_below", "percent_change"]).optional(),
    targetValue: z.coerce
      .number()
      .refine((value) => !Number.isNaN(value) && value > 0, {
        message: "Enter a target value greater than 0.",
      })
      .optional(),
    alertName: z.string().max(100).optional(),
    targetLabel: z.string().min(1),
    metricLabel: z.string().min(1),
    notificationMethod: z.enum(["push", "email", "sms"]),
    enabled: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.category !== "price" ||
      (data.symbol && data.alertType && data.targetValue !== undefined),
    { message: "Symbol, alert type, and target value are required for price alerts." },
  );
export type CreateAlertRuleInput = z.infer<typeof createAlertRuleSchema>;

export const alertRuleIdSchema = z.object({
  id: z.string().min(1),
});
export type AlertRuleIdInput = z.infer<typeof alertRuleIdSchema>;

export const updateAlertRuleSchema = z.object({
  id: z.string().min(1),
  symbol: z.string().min(1),
  alertType: z.enum(["price_above", "price_below", "percent_change"]),
  targetValue: z.coerce.number().refine((value) => !Number.isNaN(value) && value > 0, {
    message: "Enter a target value greater than 0.",
  }),
  alertName: z.string().max(100).optional(),
  targetLabel: z.string().min(1),
  metricLabel: z.string().min(1),
  notificationMethod: z.enum(["push", "email", "sms"]),
});
export type UpdateAlertRuleInput = z.infer<typeof updateAlertRuleSchema>;
