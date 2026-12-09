import { z } from "zod";

export const ForeverItemManifestSchema = z.object({
  defaultChannel: z.string().min(1),
  channels: z.record(z.string(), z.object({
    datasets: z.object({ items: z.string().regex(/^[a-zA-Z0-9-]+$/) })
  }))
});

export const ForeverItemSearchSchema = z.object({
  schemaVersion: z.literal(1),
  resource: z.literal("items"),
  data: z.array(z.object({
    id: z.number().int().positive().max(2147483647),
    name: z.string().min(1).nullable()
  })).max(100)
});

export type ForeverItem = z.infer<typeof ForeverItemSearchSchema>["data"][number];
