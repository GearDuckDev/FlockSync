import { z } from "zod";

export const LockedOverrideFields = {
  expectedLockRevision: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).optional(),
  overrideReason: z.string().trim().min(3).max(500).optional()
};
