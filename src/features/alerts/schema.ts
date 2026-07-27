import { z } from "zod";

export const createAlertRuleSchema = z.object({
  category: z.enum(["price", "portfolio-risk"]),
  targetLabel: z.string().min(1),
  metricLabel: z.string().min(1),
  notificationMethod: z.enum(["push", "email", "sms"]),
});
export type CreateAlertRuleInput = z.infer<typeof createAlertRuleSchema>;

export const alertRuleIdSchema = z.object({
  id: z.string().min(1),
});
export type AlertRuleIdInput = z.infer<typeof alertRuleIdSchema>;
