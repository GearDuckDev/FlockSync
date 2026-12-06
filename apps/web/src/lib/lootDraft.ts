import { LootSessionDraftInputSchema, type LootSessionDraft, type LootSessionDraftInput } from '@flocksync/shared-types';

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

export const editLootDraft = (session: LootSessionDraft): LootDraftFormState => ({
  name: session.name,
  instanceName: session.instanceName,
  scheduledUtc: new Date(session.scheduledAt * 1000).toISOString().slice(0, 19),
  tiers: session.tiers.map((tier) => ({ name: tier.name, picks: String(tier.picks) })),
  reason: '',
});

export const parseLootDraft = (form: LootDraftFormState): LootSessionDraftInput => {
  const date = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(form.scheduledUtc)
    ? new Date(`${form.scheduledUtc}Z`) : new Date(Number.NaN);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 16) !== form.scheduledUtc.slice(0, 16)) {
    throw new Error('Enter a valid raid date and time in UTC.');
  }
  const result = LootSessionDraftInputSchema.safeParse({
    name: form.name,
    instanceName: form.instanceName,
    scheduledAt: date.getTime() / 1000,
    tiers: form.tiers.map((tier) => ({ name: tier.name, picks: Number(tier.picks) })),
  });
  if (!result.success) {
    throw new Error('Enter a raid name and instance, and give each tier a unique name and 1–20 picks.');
  }
  return result.data;
};
