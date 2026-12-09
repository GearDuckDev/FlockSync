import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { SoftReserveCreateSchema, type AuthUser, type Character, type LootLockState, type SoftReserve, type SoftReserveSession } from '@flocksync/shared-types';
import { createSoftReserve, fetchSoftReserveSession, removeSoftReserve, updateSoftReserve } from '../../lib/apiSoftReserves';
import { fetchLootLock } from '../../lib/apiLootLocks';
import { cachedName, resolveNames } from '../../lib/wowheadNames';
import { WowheadLink } from '../WowheadLink';
import { useLootAwards } from './useLootAwards';
import { isReserveConsumed } from './lootAwardStatus';
import { ItemSearch } from './ItemSearch';

const field = 'mt-1 w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm disabled:opacity-50';
const button = 'rounded-md border border-slate-700 px-3 py-1.5 text-sm hover:bg-slate-800 disabled:opacity-50';

export const SoftReserveEditor = ({ token, user, initial, roster, onDirty }: {
  token: string; user: AuthUser; initial: SoftReserveSession; roster: Character[]; onDirty: (dirty: boolean) => void;
}): React.JSX.Element => {
  const [data, setData] = useState(initial);
  const [lock, setLock] = useState<LootLockState | null>(null);
  const [characterGuid, setCharacterGuid] = useState('');
  const [tierName, setTierName] = useState('');
  const [item, setItem] = useState('');
  const [editing, setEditing] = useState<SoftReserve | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, setNameVersion] = useState(0);
  const awards = useLootAwards(token, initial.session.id);
  const eligible = useMemo(() => new Set([
    ...(data.raidTeam?.assignments.map((slot) => slot.characterGuid) ?? []),
    ...(data.raidTeam?.benchGuids ?? [])
  ]), [data.raidTeam]);
  const characters = roster.filter((character) => eligible.has(character.guid));
  const names = new Map(roster.map((character) => [character.guid, `${character.name} (${character.realm})`]));
  for (const character of lock?.snapshot?.characters ?? []) {
    names.set(character.guid, `${character.name} (${character.realm})`);
  }
  const excluded = new Set(lock?.snapshot?.excludedSoftReserveIds ?? []);
  const displayedPicks = lock?.status === 'LOCKED' && lock.snapshot
    ? [...lock.snapshot.softReserves, ...data.picks.filter((pick) => excluded.has(pick.id))]
    : data.picks;
  useEffect(() => {
    void resolveNames(data.picks.map((pick) => ({ kind: 'item', id: pick.itemId })), () => setNameVersion((n) => n + 1));
  }, [data.picks]);
  useEffect(() => {
    let active = true;
    void fetchLootLock(token, initial.session.id).then((value) => { if (active) setLock(value); })
      .catch((err: unknown) => { if (active) setError(err instanceof Error ? err.message : 'Could not load loot lock.'); });
    return () => { active = false; };
  }, [token, initial.session.id]);

  const refresh = async (): Promise<void> => {
    const [session, state] = await Promise.all([
      fetchSoftReserveSession(token, data.session.id), fetchLootLock(token, data.session.id)
    ]);
    setData(session); setLock(state);
  };
  const override = (): { expectedLockRevision: number; overrideReason: string } | undefined | null => {
    if (lock?.status !== 'LOCKED') return undefined;
    const reason = window.prompt('Reason to change a locked loot raid:');
    if (reason === null) return null;
    if (reason.trim().length < 3) { setError('Enter a reason of at least 3 characters.'); return null; }
    return { expectedLockRevision: lock.revision, overrideReason: reason.trim() };
  };
  const canEdit = Boolean(lock && (lock.status === 'DRAFT' || (lock.status === 'LOCKED' && user.role !== 'MEMBER')));
  const add = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    const fields = override();
    if (fields === null) return;
    setError(null); setBusy(true);
    try {
      const input = SoftReserveCreateSchema.parse({ characterGuid, tierName, itemId: Number(item), ...fields });
      if (editing) await updateSoftReserve(token, data.session.id, editing.id, {
        itemId: input.itemId, tierName: input.tierName, expectedRevision: editing.revision, ...fields
      });
      else await createSoftReserve(token, data.session.id, input);
      setItem(''); setEditing(null); onDirty(false);
      await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not add the soft reserve.'); }
    finally { setBusy(false); }
  };
  const remove = async (pick: SoftReserve): Promise<void> => {
    if (!window.confirm('Remove this soft reserve?')) return;
    const fields = override();
    if (fields === null) return;
    setError(null); setBusy(true);
    try { await removeSoftReserve(token, data.session.id, pick, fields); await refresh(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not remove the soft reserve.'); }
    finally { setBusy(false); }
  };
  const reload = async (): Promise<void> => {
    setError(null); setBusy(true);
    try { await Promise.all([refresh(), awards.refresh()]); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not refresh the raid.'); }
    finally { setBusy(false); }
  };
  return <section className="space-y-3 rounded-xl border border-slate-800 p-4">
    <h3 className="font-semibold">{data.session.name} — {data.session.instanceName}</h3>
    <p className="text-sm text-slate-400">Live plan: {data.raidTeam?.name ?? 'unavailable'}. Lineup and bench can reserve; lock and sync the raid to use picks in game.</p>
    <p className="text-sm text-slate-400">Confirmed deliveries appear after the controller logs out and syncs. Refresh this page to see them.</p>
    <p className="text-sm text-slate-400">Any signed-in account can add picks for the lineup. Only their author or an officer can change or remove them.</p>
    <p className="text-sm text-slate-400">All item picks are optional; leave any or all tiers empty if you do not want to reserve anything.</p>
    <p className="text-sm">Loot status: {lock ? `${lock.status} · snapshot revision ${lock.revision}` : 'loading…'}</p>
    {lock?.status === 'LOCKED' && <div>
      <h4 className="font-semibold">Locked hard reserves</h4>
      <ul>{lock.snapshot?.hardReserves.map((reserve) => <li key={reserve.id} className="text-sm">
        Item #{reserve.itemId} — {reserve.recipient.name}{reserve.recipient.kind === 'GUEST' ? ' (guest)' : ` (${reserve.recipient.realm})`}
        {isReserveConsumed(awards.awards, 'HARD', reserve.id, 0) &&
          <strong className="text-amber-300"> · Consumed after confirmed delivery</strong>}
      </li>)}</ul>
      {!lock.snapshot?.hardReserves.length && <p className="text-sm text-slate-400">No hard reserves.</p>}
    </div>}
    {!data.raidTeam && <p role="alert" className="text-sm text-red-300">The linked raid plan is unavailable. An officer must resolve it before adding picks.</p>}
    {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    {awards.loading && <p className="text-sm text-slate-400">Loading confirmed award status...</p>}
    {awards.error && <p role="alert" className="text-sm text-red-300">Award status unavailable: {awards.error}</p>}
    <button className={button} type="button" disabled={busy} onClick={() => void reload()}>Refresh raid</button>
    <ul className="space-y-2">
      {displayedPicks.map((pick) => <li key={pick.id} className="flex flex-wrap items-center gap-2 text-sm">
        <span>{names.get(pick.characterGuid) ?? pick.characterGuid} — {pick.tierName} —</span>
        <WowheadLink entity={{ kind: 'item', id: pick.itemId }} name={cachedName({ kind: 'item', id: pick.itemId })} />
        <span>#{pick.itemId} · added by {pick.createdByUsername}</span>
        {isReserveConsumed(awards.awards, 'SOFT', pick.id, pick.revision) &&
          <strong className="text-amber-300">Consumed after confirmed delivery</strong>}
        {(lock?.status === 'LOCKED' ? excluded.has(pick.id) : !eligible.has(pick.characterGuid) || !names.has(pick.characterGuid)) &&
          <strong className="text-amber-300">Not on current plan or roster{lock?.status === 'LOCKED' ? '; excluded from locked snapshot' : ''}</strong>}
        {canEdit && (pick.createdBy === user.id || user.role !== 'MEMBER') && <>
          <button className={button} type="button" disabled={busy} onClick={() => {
            if (item && !window.confirm('Discard the unsaved item ID?')) return;
            setEditing(pick); setCharacterGuid(pick.characterGuid); setTierName(pick.tierName);
            setItem(String(pick.itemId)); onDirty(true);
          }}>Edit</button>
          <button className={button} type="button" disabled={busy} onClick={() => void remove(pick)}>Remove</button>
        </>}
      </li>)}
      {!displayedPicks.length && <li className="text-sm text-slate-400">No soft reserves yet.</li>}
    </ul>
    {canEdit && <form className="grid gap-3 sm:grid-cols-3" onSubmit={(event) => void add(event)}>
      <label className="text-sm">Raid character
        <select className={field} required disabled={busy || !data.raidTeam || Boolean(editing)} value={characterGuid}
          onChange={(event) => setCharacterGuid(event.target.value)}>
          <option value="">Select a character</option>
          {characters.map((character) => <option key={character.guid} value={character.guid}>{names.get(character.guid)}</option>)}
        </select>
      </label>
      <label className="text-sm">Priority tier
        <select className={field} required disabled={busy || !data.raidTeam} value={tierName}
          onChange={(event) => { setTierName(event.target.value); if (editing) onDirty(true); }}>
          <option value="">Select a tier</option>
          {data.session.tiers.map((tier) => <option key={tier.name} value={tier.name}>{tier.name} ({tier.picks} picks)</option>)}
        </select>
      </label>
      <label className="text-sm">Item
        <ItemSearch value={item} disabled={busy || !data.raidTeam}
          onChange={(value) => { setItem(value); onDirty(Boolean(editing || value)); }} />
      </label>
      <div className="flex gap-2">
        <button className={button} type="submit" disabled={busy || !data.raidTeam}>{editing ? 'Save pick' : 'Add soft reserve'}</button>
        {editing && <button className={button} type="button" disabled={busy} onClick={() => {
          setEditing(null); setItem(''); onDirty(false);
        }}>Cancel edit</button>}
      </div>
    </form>}
  </section>;
};
