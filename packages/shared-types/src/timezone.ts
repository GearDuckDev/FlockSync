import { z } from "zod";

export const TimezoneSchema = z.string().trim().min(1).max(100).refine((value) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch (error) {
    if (error instanceof RangeError) return false;
    throw error;
  }
}, "Invalid time zone");

export const TimezonePreferenceSchema = z.object({ timezone: TimezoneSchema.nullable() }).strict();
export const SetTimezoneSchema = z.object({ timezone: TimezoneSchema }).strict();
