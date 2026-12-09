import { LootSessionDraftInputSchema, type LootSessionDraft, type LootSessionDraftInput } from '@flocksync/shared-types';
import { localDateTimeInput, parseLocalDateTime } from './timezone';

export interface LootDraftFormState {
  name: string;
  instanceName: string;
  scheduledUtc: string;
  tiers: { name: string; picks: string }[];
  reason: string;
}

export const newLootDraft = (): LootDraftFormState => ({
  name: '', instanceName: '', scheduledUtc: '',
  tiers: [
    { name: 'First choice', picks: '1' },
    { name: 'Second choice', picks: '2' },
    { name: 'Third choice', picks: '2' },
  ],
  reason: '',
});

export const editLootDraft = (session: LootSessionDraft, timezone = 'UTC'): LootDraftFormState => ({
  name: session.name,
  instanceName: session.instanceName,
  scheduledUtc: localDateTimeInput(session.scheduledAt, timezone),
  tiers: session.tiers.map((tier) => ({ name: tier.name, picks: String(tier.picks) })),
  reason: '',
});

export const parseLootDraft = (form: LootDraftFormState, timezone = 'UTC', original?: LootSessionDraft): LootSessionDraftInput => {
  const scheduledAt = original && form.scheduledUtc === localDateTimeInput(original.scheduledAt, timezone)
    ? original.scheduledAt : parseLocalDateTime(form.scheduledUtc, timezone);
  const result = LootSessionDraftInputSchema.safeParse({
    name: form.name,
    instanceName: form.instanceName,
    scheduledAt,
    tiers: form.tiers.map((tier) => ({ name: tier.name, picks: Number(tier.picks) })),
  });
  if (!result.success) {
    throw new Error('Enter a raid name and instance, and give each tier a unique name and 1–20 picks.');
  }
  return result.data;
};
