import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { PlannedLootDraftSchema, type Character, type PlannedLootDraft, type RaidTeam } from '@flocksync/shared-types';
import { fetchRaids, fetchRoster } from '../../lib/api';
import { newLootDraft } from '../../lib/lootDraft';
import { parseLocalDateTime, formatTimestamp } from '../../lib/timezone';
import { useTimezone } from '../../TimezoneContext';
import { ItemSearch } from './ItemSearch';
import { HardReserveCharacterOptions } from './HardReserveCharacterOptions';

const field = 'mt-1 w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm disabled:opacity-50';
const button = 'rounded-md border border-slate-700 px-3 py-1.5 text-sm disabled:opacity-50';
type Reserve = { item: string; kind: 'ROSTER' | 'GUEST'; recipient: string; reason: string };
const emptyReserve = (): Reserve => ({ item: '', kind: 'ROSTER', recipient: '', reason: '' });

export const PlannedLootDraftForm = ({ token, saving, onDirty, onSave }: {
  token: string; saving: boolean; onDirty: (dirty: boolean) => void; onSave: (input: PlannedLootDraft) => Promise<void>;
}): React.JSX.Element => {
  const [plans, setPlans] = useState<RaidTeam[]>([]);
  const [roster, setRoster] = useState<Character[]>([]);
  const [form, setForm] = useState(newLootDraft);
  const [planId, setPlanId] = useState('');
  const [date, setDate] = useState('');
  const [reserves, setReserves] = useState<Reserve[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const { timezone } = useTimezone();
  useEffect(() => {
    let active = true;
    void Promise.all([fetchRaids(token), fetchRoster(token)]).then(([teams, characters]) => {
      if (active) { setPlans(teams.filter((team) => team.teamType === 'RAID')); setRoster(characters); }
    }).catch((issue: unknown) => {
      if (active) setError(issue instanceof Error ? issue.message : 'Could not load plans and roster.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);
  const plan = plans.find((item) => item.id === planId);
  const preview = useMemo(() => {
    if (!plan || !date) return '';
    try { return `Your time: ${formatTimestamp(parseLocalDateTime(`${date}T${plan.startTime}`, plan.timezone), timezone)} (${timezone}).`; }
    catch (issue) { return issue instanceof Error ? `Cannot preview this occurrence: ${issue.message}` : 'Cannot preview this occurrence.'; }
  }, [plan, date, timezone]);
  const updateReserve = (index: number, patch: Partial<Reserve>): void => {
    setReserves((current) => current.map((item, i) => i === index ? { ...item, ...patch } : item));
    onDirty(true);
  };
  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault(); setError('');
    const parsed = PlannedLootDraftSchema.safeParse({
      raidTeamId: planId, localDate: date, name: form.name,
      tiers: form.tiers.map((tier) => ({ name: tier.name, picks: Number(tier.picks) })),
      hardReserves: reserves.map((reserve) => ({
        itemId: Number(reserve.item), reason: reserve.reason,
        recipient: reserve.kind === 'ROSTER'
          ? { kind: reserve.kind, characterGuid: reserve.recipient }
          : { kind: reserve.kind, name: reserve.recipient }
      }))
    });
    if (!parsed.success) { setError('Check the raid date, tier names, and each hard reserve (including item, recipient, and reason).'); return; }
    try { await onSave(parsed.data); }
    catch (issue) { setError(issue instanceof Error ? issue.message : 'Could not create draft.'); }
  };
  return <form onSubmit={(event) => void submit(event)} className="space-y-4 rounded-xl border border-slate-800 p-4">
    <h3 className="font-semibold">New loot draft</h3>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm">Raid plan
        <select className={field} required disabled={saving || loading} value={planId} onChange={(event) => {
          setPlanId(event.target.value); onDirty(true);
          const next = plans.find((item) => item.id === event.target.value);
          if (next) setForm((current) => ({ ...current, name: current.name || next.name }));
        }}>
          <option value="">Select a raid plan</option>
          {plans.map((item) => <option key={item.id} value={item.id}>{item.name} — {item.instanceName}</option>)}
        </select>
      </label>
      <label className="text-sm">Occurrence date in plan time zone
        <input className={field} type="date" required disabled={saving} value={date}
          onChange={(event) => { setDate(event.target.value); onDirty(true); }} />
      </label>
      <label className="text-sm">Raid name
        <input className={field} required maxLength={80} disabled={saving} value={form.name}
          onChange={(event) => { setForm({ ...form, name: event.target.value }); onDirty(true); }} />
      </label>
      {plan && <p className="text-sm text-slate-400">{plan.instanceName}: {plan.scheduledDay} {plan.startTime}–{plan.endTime} ({plan.timezone}). The server derives the start time from this plan.</p>}
      {preview && <p className="text-sm text-slate-400">{preview}</p>}
    </div>
    <fieldset disabled={saving} className="space-y-2">
      <legend className="font-semibold">Priority tiers</legend>
      <p className="text-sm text-slate-400">Each pick is optional; the count is the maximum per tier.</p>
      {form.tiers.map((tier, index) => <div key={index} className="flex flex-wrap items-end gap-2">
        <label className="min-w-40 flex-1 text-sm">Tier {index + 1} name
          <input className={field} required maxLength={40} value={tier.name} onChange={(event) => {
            setForm({ ...form, tiers: form.tiers.map((t, i) => i === index ? { ...t, name: event.target.value } : t) }); onDirty(true);
          }} />
        </label>
        <label className="w-24 text-sm">Picks
          <input className={field} type="number" min={1} max={20} required value={tier.picks} onChange={(event) => {
            setForm({ ...form, tiers: form.tiers.map((t, i) => i === index ? { ...t, picks: event.target.value } : t) }); onDirty(true);
          }} />
        </label>
        <button type="button" className={button} disabled={form.tiers.length === 1} onClick={() => {
          setForm({ ...form, tiers: form.tiers.filter((_, i) => i !== index) }); onDirty(true);
        }}>Remove tier</button>
      </div>)}
      <button type="button" className={button} disabled={form.tiers.length >= 10} onClick={() => {
        setForm({ ...form, tiers: [...form.tiers, { name: '', picks: '1' }] }); onDirty(true);
      }}>Add tier</button>
    </fieldset>
    <fieldset disabled={saving} className="space-y-2">
      <legend className="font-semibold">Hard reserves (optional)</legend>
      {reserves.map((reserve, index) => <div key={index} className="grid gap-2 rounded border border-slate-800 p-2 sm:grid-cols-2">
        <label className="text-sm">Item<ItemSearch value={reserve.item} onChange={(item) => updateReserve(index, { item })} /></label>
        <label className="text-sm">Recipient type<select className={field} value={reserve.kind} onChange={(event) =>
          updateReserve(index, { kind: event.target.value === 'GUEST' ? 'GUEST' : 'ROSTER', recipient: '' })}>
          <option value="ROSTER">Synced roster</option><option value="GUEST">Guest</option></select></label>
        <label className="text-sm">{reserve.kind === 'ROSTER' ? 'Roster character' : 'Guest first and last name'}
          {reserve.kind === 'ROSTER' ? <select className={field} required value={reserve.recipient} onChange={(event) => updateReserve(index, { recipient: event.target.value })}>
            <HardReserveCharacterOptions roster={roster} plan={plan} />
          </select> : <input className={field} required value={reserve.recipient} onChange={(event) => updateReserve(index, { recipient: event.target.value })} />}
        </label>
        <label className="text-sm">Reason<input className={field} required minLength={3} maxLength={500}
          value={reserve.reason} onChange={(event) => updateReserve(index, { reason: event.target.value })} /></label>
        <button type="button" className={button} onClick={() => { setReserves(reserves.filter((_, i) => i !== index)); onDirty(true); }}>Remove hard reserve</button>
      </div>)}
      <button type="button" className={button} onClick={() => { setReserves([...reserves, emptyReserve()]); onDirty(true); }}>Add hard reserve</button>
    </fieldset>
    {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    <button type="submit" disabled={saving || loading} className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-semibold disabled:opacity-50">Create draft</button>
  </form>;
};
