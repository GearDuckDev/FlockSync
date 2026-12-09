import {
  RaidHistorySchema, RaidHistoryOccurrenceConfirmSchema, RaidOccurrencePreviewSchema,
  RaidHistoryUpdateSchema, RaidHistoryDeleteSchema,
  type RaidHistory, type RaidHistoryOccurrenceConfirm, type RaidOccurrencePreview,
  type RaidHistoryUpdate
} from '@flocksync/shared-types';
import { z } from 'zod';
import { request } from './api';

export const fetchRaidHistory = async (token: string): Promise<RaidHistory[]> =>
  z.array(RaidHistorySchema).parse(await request('/api/raid-history?limit=5000', {}, token));

export const fetchUnrecordedOccurrences = async (token: string): Promise<RaidOccurrencePreview[]> =>
  z.array(RaidOccurrencePreviewSchema).parse(
    await request('/api/raid-history/unrecorded?limit=5000', {}, token),
  );

export const confirmRaidOccurrence = async (
  token: string, input: RaidHistoryOccurrenceConfirm
): Promise<RaidHistory> => RaidHistorySchema.parse(await request(
  '/api/raid-history/occurrence', { method: 'POST', body: JSON.stringify(
    RaidHistoryOccurrenceConfirmSchema.parse(input)
  ) }, token,
));

export const updateRaidHistory = async (
  token: string, id: string, input: RaidHistoryUpdate
): Promise<RaidHistory> => RaidHistorySchema.parse(await request(
  `/api/raid-history/${encodeURIComponent(id)}`,
  { method: 'PUT', body: JSON.stringify(RaidHistoryUpdateSchema.parse(input)) }, token,
));

export const deleteRaidHistory = async (
  token: string, id: string, expectedRevision: number, reason: string
): Promise<void> => {
  await request(`/api/raid-history/${encodeURIComponent(id)}`, {
    method: 'DELETE', body: JSON.stringify(RaidHistoryDeleteSchema.parse({
      expectedRevision, reason
    }))
  }, token);
};
