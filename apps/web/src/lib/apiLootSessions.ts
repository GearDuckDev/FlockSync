import { z } from 'zod';
import {
  LootSessionDraftInputSchema, LootSessionDraftSchema, LootSessionDraftUpdateSchema,
  type LootSessionDraft, type LootSessionDraftInput
} from '@flocksync/shared-types';
import { request } from './api';

export const fetchLootDrafts = async (token: string, offset: number): Promise<LootSessionDraft[]> =>
  z.array(LootSessionDraftSchema).parse(await request(`/api/loot/sessions?limit=21&offset=${offset}`, {}, token));

export const createLootDraft = async (token: string, input: LootSessionDraftInput): Promise<LootSessionDraft> =>
  LootSessionDraftSchema.parse(await request('/api/loot/sessions', {
    method: 'POST', body: JSON.stringify(LootSessionDraftInputSchema.parse(input))
  }, token));

export const updateLootDraft = async (
  token: string, session: LootSessionDraft, input: LootSessionDraftInput, reason: string, lockRevision?: number
): Promise<LootSessionDraft> => LootSessionDraftSchema.parse(await request(
  `/api/loot/sessions/${encodeURIComponent(session.id)}`,
  {
    method: 'PUT',
    body: JSON.stringify(LootSessionDraftUpdateSchema.parse({
      ...input, expectedRevision: session.revision, reason,
      ...(lockRevision === undefined ? {} : { expectedLockRevision: lockRevision, overrideReason: reason })
    }))
  }, token
));
