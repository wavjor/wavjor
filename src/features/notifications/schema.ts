import { z } from "zod";

export const notificationIdSchema = z.object({
  id: z.string().min(1),
});
export type NotificationIdInput = z.infer<typeof notificationIdSchema>;
