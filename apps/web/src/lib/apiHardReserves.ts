import { z } from 'zod';
import { HardReserveCreateSchema, HardReserveSchema, type HardReserve, type HardReserveCreate } from '@flocksync/shared-types';
import { request } from './api';

const path = (sessionId: string): string => `/api/loot/sessions/${encodeURIComponent(sessionId)}/hard-reserves`;

export const fetchHardReserves = async (token: string, sessionId: string): Promise<HardReserve[]> =>
  z.array(HardReserveSchema).parse(await request(path(sessionId), {}, token));

export const createHardReserve = async (token: string, sessionId: string, input: HardReserveCreate): Promise<HardReserve> =>
  HardReserveSchema.parse(await request(path(sessionId), {
    method: 'POST', body: JSON.stringify(HardReserveCreateSchema.parse(input))
  }, token));

export const removeHardReserve = async (token: string, sessionId: string, id: string, reason: string, lockRevision?: number): Promise<void> => {
  await request(`${path(sessionId)}/${encodeURIComponent(id)}`, {
    method: 'DELETE', body: JSON.stringify({
      reason, ...(lockRevision === undefined ? {} : { expectedLockRevision: lockRevision, overrideReason: reason })
    })
  }, token);
};
