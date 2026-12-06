import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { SoftReserveCreateSchema, type AuthUser, type Character, type SoftReserve, type SoftReserveSession } from '@flocksync/shared-types';
import { createSoftReserve, fetchSoftReserveSession, removeSoftReserve, updateSoftReserve } from '../../lib/apiSoftReserves';
import { cachedName, resolveNames } from '../../lib/wowheadNames';
import { WowheadLink } from '../WowheadLink';

const field = 'mt-1 w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm disabled:opacity-50';
const button = 'rounded-md border border-slate-700 px-3 py-1.5 text-sm hover:bg-slate-800 disabled:opacity-50';

export const SoftReserveEditor = ({ token, user, initial, roster, onDirty }: {
  token: string; user: AuthUser; initial: SoftReserveSession; roster: Character[]; onDirty: (dirty: boolean) => void;
}): React.JSX.Element => {
  const [data, setData] = useState(initial);
  const [characterGuid, setCharacterGuid] = useState('');
  const [tierName, setTierName] = useState('');
  const [item, setItem] = useState('');
  const [editing, setEditing] = useState<SoftReserve | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, setNameVersion] = useState(0);
  const eligible = useMemo(() => new Set([
    ...(data.raidTeam?.assignments.map((slot) => slot.characterGuid) ?? []),
    ...(data.raidTeam?.benchGuids ?? [])
  ]), [data.raidTeam]);
  const characters = roster.filter((character) => eligible.has(character.guid));
  const names = new Map(roster.map((character) => [character.guid, `${character.name} (${character.realm})`]));
  useEffect(() => {
    void resolveNames(data.picks.map((pick) => ({ kind: 'item', id: pick.itemId })), () => setNameVersion((n) => n + 1));
  }, [data.picks]);

  const refresh = async (): Promise<void> => { setData(await fetchSoftReserveSession(token, data.session.id)); };
  const add = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setError(null); setBusy(true);
    try {
      const input = SoftReserveCreateSchema.parse({ characterGuid, tierName, itemId: Number(item) });
      if (editing) await updateSoftReserve(token, data.session.id, editing.id, {
        itemId: input.itemId, tierName: input.tierName, expectedRevision: editing.revision
      });
      else await createSoftReserve(token, data.session.id, input);
      setItem(''); setEditing(null); onDirty(false);
      await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not add the soft reserve.'); }
    finally { setBusy(false); }
  };
  const remove = async (pick: SoftReserve): Promise<void> => {
    if (!window.confirm('Remove this soft reserve?')) return;
    setError(null); setBusy(true);
    try { await removeSoftReserve(token, data.session.id, pick); await refresh(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not remove the soft reserve.'); }
    finally { setBusy(false); }
  };
  const reload = async (): Promise<void> => {
    setError(null); setBusy(true);
    try { await refresh(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not refresh the raid.'); }
    finally { setBusy(false); }
  };
  return <section className="space-y-3 rounded-xl border border-slate-800 p-4">
    <h3 className="font-semibold">{data.session.name} — {data.session.instanceName}</h3>
    <p className="text-sm text-slate-400">Live plan: {data.raidTeam?.name ?? 'unavailable'}. Lineup and bench can reserve; picks are not yet used in game.</p>
    <p className="text-sm text-slate-400">Any signed-in account can add picks for the lineup. Only their author or an officer can change or remove them.</p>
    {!data.raidTeam && <p role="alert" className="text-sm text-red-300">The linked raid plan is unavailable. An officer must resolve it before adding picks.</p>}
    {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    <button className={button} type="button" disabled={busy} onClick={() => void reload()}>Refresh raid</button>
    <ul className="space-y-2">
      {data.picks.map((pick) => <li key={pick.id} className="flex flex-wrap items-center gap-2 text-sm">
        <span>{names.get(pick.characterGuid) ?? pick.characterGuid} — {pick.tierName} —</span>
        <WowheadLink entity={{ kind: 'item', id: pick.itemId }} name={cachedName({ kind: 'item', id: pick.itemId })} />
        <span>#{pick.itemId} · added by {pick.createdByUsername}</span>
        {(!eligible.has(pick.characterGuid) || !names.has(pick.characterGuid)) &&
          <strong className="text-amber-300">Not on current plan or roster</strong>}
        {(pick.createdBy === user.id || user.role !== 'MEMBER') && <>
          <button className={button} type="button" disabled={busy} onClick={() => {
            if (item && !window.confirm('Discard the unsaved item ID?')) return;
            setEditing(pick); setCharacterGuid(pick.characterGuid); setTierName(pick.tierName);
            setItem(String(pick.itemId)); onDirty(true);
          }}>Edit</button>
          <button className={button} type="button" disabled={busy} onClick={() => void remove(pick)}>Remove</button>
        </>}
      </li>)}
      {!data.picks.length && <li className="text-sm text-slate-400">No soft reserves yet.</li>}
    </ul>
    <form className="grid gap-3 sm:grid-cols-3" onSubmit={(event) => void add(event)}>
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
      <label className="text-sm">Item ID
        <input className={field} type="number" min="1" max="2147483647" step="1" required disabled={busy || !data.raidTeam}
          value={item} onChange={(event) => { setItem(event.target.value); onDirty(Boolean(editing || event.target.value)); }} />
      </label>
      <div className="flex gap-2">
        <button className={button} type="submit" disabled={busy || !data.raidTeam}>{editing ? 'Save pick' : 'Add soft reserve'}</button>
        {editing && <button className={button} type="button" disabled={busy} onClick={() => {
          setEditing(null); setItem(''); onDirty(false);
        }}>Cancel edit</button>}
      </div>
    </form>
  </section>;
};
