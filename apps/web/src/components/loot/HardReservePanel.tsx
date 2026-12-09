import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { HardReserveCreateSchema, type Character, type HardReserve, type LootLockState, type RaidTeam } from '@flocksync/shared-types';
import { ApiError, fetchRoster } from '../../lib/api';
import { fetchSoftReserveSession } from '../../lib/apiSoftReserves';
import { createHardReserve, fetchHardReserves, removeHardReserve } from '../../lib/apiHardReserves';
import { cachedName, resolveNames } from '../../lib/wowheadNames';
import { WowheadLink } from '../WowheadLink';
import { useLootAwards } from './useLootAwards';
import { isReserveConsumed } from './lootAwardStatus';
import { ItemSearch } from './ItemSearch';
import { HardReserveCharacterOptions } from './HardReserveCharacterOptions';

const field = 'mt-1 w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm disabled:opacity-50';
const button = 'rounded-md border border-slate-700 px-3 py-1.5 text-sm hover:bg-slate-800 disabled:opacity-50';

export const HardReservePanel = ({ token, sessionId, onDirty, lock, onChanged }: {
  token: string; sessionId: string; onDirty: (dirty: boolean) => void; lock: LootLockState; onChanged: () => void;
}): React.JSX.Element => {
  const [rows, setRows] = useState<HardReserve[]>([]);
  const [roster, setRoster] = useState<Character[]>([]);
  const [plan, setPlan] = useState<RaidTeam | null>(null);
  const [kind, setKind] = useState<'ROSTER' | 'GUEST'>('ROSTER');
  const [recipient, setRecipient] = useState('');
  const [item, setItem] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [, setNameVersion] = useState(0);
  const awards = useLootAwards(token, sessionId);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [reserves, characters, session] = await Promise.all([
        fetchHardReserves(token, sessionId), fetchRoster(token),
        fetchSoftReserveSession(token, sessionId).catch((issue: unknown) => {
          if (issue instanceof ApiError && issue.status === 404) return null;
          throw issue;
        }),
      ]);
      setRows(reserves);
      setRoster(characters);
      setPlan(session?.raidTeam ?? null);
      void resolveNames(reserves.map((row) => ({ kind: 'item', id: row.itemId })), () => setNameVersion((n) => n + 1));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load hard reserves.');
    } finally { setLoading(false); }
  }, [sessionId, token, lock]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { onDirty(Boolean(item || recipient || reason)); }, [item, recipient, reason, onDirty]);

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const input = HardReserveCreateSchema.parse({
        itemId: Number(item), recipient: kind === 'ROSTER'
          ? { kind, characterGuid: recipient } : { kind, name: recipient }, reason,
        ...(lock.status === 'LOCKED' ? { expectedLockRevision: lock.revision, overrideReason: reason } : {})
      });
      await createHardReserve(token, sessionId, input);
      setItem(''); setRecipient(''); setReason('');
      await load();
      onChanged();
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not create hard reserve.'); }
    finally { setBusy(false); }
  };
  const remove = async (row: HardReserve): Promise<void> => {
    if (reason.trim().length < 3) { setError('Enter a reason of at least 3 characters before removing.'); return; }
    if (!window.confirm(`Remove the hard reserve for item #${row.itemId}?`)) return;
    setError(null); setBusy(true);
    try {
      await removeHardReserve(token, sessionId, row.id, reason.trim(), lock.status === 'LOCKED' ? lock.revision : undefined);
      setReason('');
      await load();
      onChanged();
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not remove hard reserve.'); }
    finally { setBusy(false); }
  };

  return <section className="space-y-3 rounded-xl border border-slate-800 p-4">
    <h3 className="font-semibold">Hard reserves</h3>
    <p className="text-sm text-slate-400">One recipient per item for this raid. Lock and sync the raid to use its reserves in game.</p>
    {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    {awards.loading && <p className="text-sm text-slate-400">Loading confirmed award status...</p>}
    {awards.error && <p role="alert" className="text-sm text-red-300">Award status unavailable: {awards.error}</p>}
    <button className={button} type="button" disabled={busy || loading} onClick={() => { void load(); void awards.refresh(); }}>Refresh reserves</button>
    {loading ? <p role="status">Loading hard reserves…</p> : <ul className="space-y-2">
      {rows.map((row) => <li key={row.id} className="flex flex-wrap items-center gap-3 text-sm">
        <WowheadLink entity={{ kind: 'item', id: row.itemId }} name={cachedName({ kind: 'item', id: row.itemId })} />
        <span>#{row.itemId} — {row.recipient.name}{row.recipient.kind === 'ROSTER' ? ` (${row.recipient.realm})` : ' (guest)'}</span>
        {isReserveConsumed(awards.awards, 'HARD', row.id, 0) &&
          <strong className="text-amber-300">Consumed after confirmed delivery</strong>}
        <button type="button" className={button} disabled={busy || loading} onClick={() => void remove(row)}>Remove</button>
      </li>)}
      {!rows.length && <li className="text-sm text-slate-400">No hard reserves yet.</li>}
    </ul>}
    <form onSubmit={(event) => void submit(event)} className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm">Item
        <ItemSearch value={item} disabled={busy} onChange={setItem} />
      </label>
      <label className="text-sm">Recipient type
        <select className={field} disabled={busy} value={kind} onChange={(event) => {
          setKind(event.target.value === 'GUEST' ? 'GUEST' : 'ROSTER'); setRecipient('');
        }}><option value="ROSTER">Synced roster</option><option value="GUEST">Guest</option></select>
      </label>
      <label className="text-sm">{kind === 'ROSTER' ? 'Roster character' : 'Guest character first and last name'}
        {kind === 'ROSTER' ? <select className={field} required disabled={busy || loading} value={recipient}
          onChange={(event) => setRecipient(event.target.value)}>
          <HardReserveCharacterOptions roster={roster} plan={plan} />
        </select> : <input className={field} required maxLength={80} disabled={busy}
          value={recipient} onChange={(event) => setRecipient(event.target.value)} />}
      </label>
      <label className="text-sm">Reason for adding or removing
        <input className={field} required minLength={3} maxLength={500} disabled={busy}
          value={reason} onChange={(event) => setReason(event.target.value)} />
      </label>
      <div><button className={button} type="submit" disabled={busy || loading}>Add hard reserve</button></div>
    </form>
  </section>;
};
