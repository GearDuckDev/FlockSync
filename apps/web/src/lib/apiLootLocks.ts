import { LootAwardsSchema, LootLockStateSchema, type LootAward, type LootLockState } from '@flocksync/shared-types';
import { request } from './api';

const path = (id: string): string => `/api/loot-locks/${encodeURIComponent(id)}`;

export const fetchLootLock = async (token: string, id: string): Promise<LootLockState> =>
  LootLockStateSchema.parse(await request(path(id), {}, token));

export const fetchLootAwards = async (token: string, id: string): Promise<LootAward[]> =>
  LootAwardsSchema.parse(await request(`${path(id)}/awards`, {}, token));

export const changeLootLock = async (
  token: string, id: string, action: 'lock' | 'reopen' | 'archive', revision: number, reason: string
): Promise<LootLockState> => LootLockStateSchema.parse(await request(`${path(id)}/${action}`, {
  method: 'POST', body: JSON.stringify({ expectedRevision: revision, reason })
}, token));
