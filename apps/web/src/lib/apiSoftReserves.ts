import { z } from 'zod';
import {
  LootSessionDraftSchema, SoftReserveCreateSchema, SoftReserveUpdateSchema, SoftReserveSchema, SoftReserveSessionSchema,
  type LootSessionDraft, type SoftReserve, type SoftReserveCreate, type SoftReserveSession, type SoftReserveUpdate
} from '@flocksync/shared-types';
import { request } from './api';

const sessionPath = (id: string): string => `/api/soft-reserves/sessions/${encodeURIComponent(id)}`;

export const fetchSoftReserveSessions = async (token: string, offset: number): Promise<LootSessionDraft[]> =>
  z.array(LootSessionDraftSchema).parse(await request(`/api/soft-reserves/sessions?limit=21&offset=${offset}`, {}, token));

export const fetchSoftReserveSession = async (token: string, id: string): Promise<SoftReserveSession> =>
  SoftReserveSessionSchema.parse(await request(sessionPath(id), {}, token));

export const linkLootRaidPlan = async (
  token: string, id: string, raidTeamId: string, expectedRevision: number | null,
  override?: { expectedLockRevision: number; overrideReason: string }
): Promise<void> => {
  await request(`/api/loot/sessions/${encodeURIComponent(id)}/raid-plan`, {
    method: 'PUT', body: JSON.stringify({ raidTeamId, expectedRevision, ...override })
  }, token);
};

export const createSoftReserve = async (token: string, id: string, input: SoftReserveCreate): Promise<SoftReserve> =>
  SoftReserveSchema.parse(await request(sessionPath(id), {
    method: 'POST', body: JSON.stringify(SoftReserveCreateSchema.parse(input))
  }, token));

export const updateSoftReserve = async (token: string, id: string, pickId: string, input: SoftReserveUpdate): Promise<SoftReserve> =>
  SoftReserveSchema.parse(await request(`${sessionPath(id)}/${encodeURIComponent(pickId)}`, {
    method: 'PUT', body: JSON.stringify(SoftReserveUpdateSchema.parse(input))
  }, token));

export const removeSoftReserve = async (
  token: string, id: string, pick: SoftReserve, override?: { expectedLockRevision: number; overrideReason: string }
): Promise<void> => {
  await request(`${sessionPath(id)}/${encodeURIComponent(pick.id)}`, {
    method: 'DELETE', body: JSON.stringify({ expectedRevision: pick.revision, ...override })
  }, token);
};
