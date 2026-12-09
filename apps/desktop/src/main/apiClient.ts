import {
  LoginResponseSchema,
  LootAwardResetConflictSchema,
  ServerReturnPayloadSchema,
  type LoginResponse,
  type OfficerSyncPayload,
  type ServerReturnPayload,
} from '@flocksync/shared-types';

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: string; databaseResetAt?: number };

const base = (url: string): string => url.trim().replace(/\/+$/, '');

const request = async (url: string, init: RequestInit): Promise<ApiResult<unknown>> => {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { ok: false, error: 'Set a valid HTTP or HTTPS API URL in settings before logging in or syncing.' };
    }
  } catch {
    return { ok: false, error: 'Set a valid HTTP or HTTPS API URL in settings before logging in or syncing.' };
  }
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
    const body: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const reset = res.status === 409 ? LootAwardResetConflictSchema.safeParse(body) : undefined;
      if (reset?.success) {
        return { ok: false, error: `HTTP 409: ${reset.data.error}`, databaseResetAt: reset.data.databaseResetAt };
      }
      const msg = typeof body === 'object' && body !== null
        ? 'error' in body ? String(body.error) : 'message' in body ? String(body.message) : res.statusText
        : res.statusText;
      return { ok: false, error: `HTTP ${res.status}: ${msg}` };
    }
    return { ok: true, data: body };
  } catch (err) {
    return { ok: false, error: `Network error: ${err instanceof Error ? err.message : String(err)}` };
  }
};

export const apiLogin = async (apiBaseUrl: string, email: string, password: string): Promise<ApiResult<LoginResponse>> => {
  const res = await request(`${base(apiBaseUrl)}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) return res;
  const parsed = LoginResponseSchema.safeParse(res.data);
  return parsed.success ? { ok: true, data: parsed.data } : { ok: false, error: 'Unexpected login response from server' };
};

export const apiSync = async (
  apiBaseUrl: string,
  token: string,
  payload: OfficerSyncPayload,
): Promise<ApiResult<ServerReturnPayload>> => {
  const res = await request(`${base(apiBaseUrl)}/api/sync`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json', authorization: `Bearer ${token}`,
      'x-flocksync-loot-snapshots': '1',
      'x-flocksync-loot-awards': '1',
      'x-flocksync-raid-occurrences': '1',
      'x-flocksync-raid-history': '1',
    },
    body: JSON.stringify({ ...payload, includeHelperReleases: true }),
  });
  if (!res.ok) return res;
  const parsed = ServerReturnPayloadSchema.safeParse(res.data);
  if (parsed.success && payload.sharedKillList !== undefined && parsed.data.sharedKillList === undefined) {
    return { ok: false, error: 'Server omitted shared kill-list data. Update the server before syncing this candidate.' };
  }
  if (parsed.success && payload.sharedKillObservations !== undefined && parsed.data.sharedKillObservations === undefined) {
    return { ok: false, error: 'Server omitted shared observations. Update the server before syncing this candidate.' };
  }
  if (parsed.success && payload.lootAwards?.length) {
    const synced = parsed.data.lootAwardSync;
    if (!synced || synced.status !== 'AVAILABLE') {
      return { ok: false, error: 'Server did not confirm loot awards; update or verify the server and retry sync.' };
    }
    const returned = new Map(synced.awards.map((award) => [award.id, JSON.stringify(award)]));
    if (payload.lootAwards.some((award) => returned.get(award.id) !== JSON.stringify(award))) {
      return { ok: false, error: 'Server did not acknowledge every loot award; retry sync.' };
    }
  }
  if (parsed.success && payload.raidHistory?.runs.length) {
    const synced = parsed.data.raidHistorySync;
    if (!synced || synced.results.length !== payload.raidHistory.runs.length
      || payload.raidHistory.runs.some((run) => !synced.results.some((result) => result.clientId === run.clientId))) {
      return { ok: false, error: 'Server did not acknowledge every raid history run; local records were preserved.' };
    }
  }
  return parsed.success ? { ok: true, data: parsed.data } : { ok: false, error: 'Unexpected sync response from server' };
};
