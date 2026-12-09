import { useEffect, useState } from 'react';
import type { LootLockState, RaidTeam } from '@flocksync/shared-types';
import { ApiError, fetchRaids } from '../../lib/api';
import { fetchSoftReserveSession, linkLootRaidPlan } from '../../lib/apiSoftReserves';

const field = 'rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm disabled:opacity-50';

export const RaidPlanLink = ({ token, sessionId, onDirty, lock, onChanged }: {
  token: string; sessionId: string; onDirty: (dirty: boolean) => void; lock: LootLockState; onChanged: () => void;
}): React.JSX.Element => {
  const [plans, setPlans] = useState<RaidTeam[]>([]);
  const [linked, setLinked] = useState('');
  const [revision, setRevision] = useState<number | null>(null);
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async (): Promise<void> => {
      try {
        const [teams, session] = await Promise.all([
          fetchRaids(token),
          fetchSoftReserveSession(token, sessionId).catch((err: unknown) => {
            if (err instanceof ApiError && err.status === 404) return null;
            throw err;
          })
        ]);
        if (active) {
          setPlans(teams.filter((team) => team.teamType === 'RAID'));
          setLinked(session?.raidTeamId ?? '');
          setRevision(session?.raidPlanRevision ?? null);
          setSelected(session?.raidTeamId ?? '');
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Could not load raid plans.');
      } finally { if (active) setBusy(false); }
    };
    void load();
    return () => { active = false; };
  }, [sessionId, token]);

  const save = async (): Promise<void> => {
    const reason = lock.status === 'LOCKED' ? window.prompt('Reason to change a locked loot raid:') : '';
    if (reason === null) return;
    if (lock.status === 'LOCKED' && reason.trim().length < 3) { setError('Enter a reason of at least 3 characters.'); return; }
    setError(null); setBusy(true);
    try {
      await linkLootRaidPlan(token, sessionId, selected, revision, lock.status === 'LOCKED'
        ? { expectedLockRevision: lock.revision, overrideReason: reason.trim() } : undefined);
      setRevision((value) => value === null ? 1 : value + 1);
      setLinked(selected); onDirty(false);
      onChanged();
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not link the raid plan.'); }
    finally { setBusy(false); }
  };
  return <section className="space-y-2 rounded-xl border border-slate-800 p-4">
    <h3 className="font-semibold">Raid plan for soft reserves</h3>
    <p className="text-sm text-slate-400">The live lineup and bench determine who can receive picks. Anyone signed in may add picks.</p>
    {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    {linked && !plans.some((plan) => plan.id === linked) && <p role="alert" className="text-sm text-red-300">The linked raid plan is unavailable. Select another plan.</p>}
    <label className="block text-sm">Raid plan
      <select className={`${field} mt-1 block w-full`} disabled={busy} value={selected} onChange={(event) => {
        setSelected(event.target.value); onDirty(event.target.value !== linked);
      }}>
        <option value="">Select a raid plan</option>
        {linked && !plans.some((plan) => plan.id === linked) && <option value={linked}>Unavailable plan</option>}
        {plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name} — {plan.instanceName}</option>)}
      </select>
    </label>
    <button type="button" className={field} disabled={busy || !selected || selected === linked} onClick={() => void save()}>Link raid plan</button>
  </section>;
};
