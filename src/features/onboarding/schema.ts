import { z } from "zod";

export const INVESTMENT_INTERESTS = [
  "stocks",
  "etfs",
  "crypto",
  "forex",
  "commodities",
  "indices",
] as const;

export const savePersonalPreferencesSchema = z.object({
  fullName: z.string().min(2, "Enter your full name.").max(100),
  timezone: z.string().min(1, "Select a time zone."),
  preferredCurrency: z.enum(["USD", "TRY"]),
});
export type SavePersonalPreferencesInput = z.infer<typeof savePersonalPreferencesSchema>;

export const saveInvestmentInterestsSchema = z.object({
  interests: z.array(z.enum(INVESTMENT_INTERESTS)),
});
export type SaveInvestmentInterestsInput = z.infer<typeof saveInvestmentInterestsSchema>;
