import { useState, type FormEvent } from 'react';
import type { LootSessionDraft, LootSessionDraftInput } from '@flocksync/shared-types';
import { editLootDraft, newLootDraft, parseLootDraft, type LootDraftFormState } from '../../lib/lootDraft';
import { useTimezone } from '../../TimezoneContext';

interface Props {
  session: LootSessionDraft | null;
  saving: boolean;
  onDirty: (dirty: boolean) => void;
  onSave: (input: LootSessionDraftInput, reason: string) => Promise<void>;
}

const field = 'mt-1 w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm disabled:opacity-50';
const button = 'rounded-md border border-slate-700 px-3 py-1.5 text-sm hover:bg-slate-800 disabled:opacity-50';

export const LootDraftForm = ({ session, saving, onDirty, onSave }: Props): React.JSX.Element => {
  const { timezone } = useTimezone();
  const [initial] = useState<LootDraftFormState>(() => session ? editLootDraft(session, timezone) : newLootDraft());
  const [form, setForm] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  const change = (next: LootDraftFormState): void => {
    setForm(next);
    onDirty(JSON.stringify(next) !== JSON.stringify(initial));
  };
  const setTier = (index: number, patch: Partial<LootDraftFormState['tiers'][number]>): void =>
    change({ ...form, tiers: form.tiers.map((tier, i) => i === index ? { ...tier, ...patch } : tier) });

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setError(null);
    try {
      const input = parseLootDraft(form, timezone, session ?? undefined);
      if (session && form.reason.trim().length < 3) throw new Error('Enter a reason of at least 3 characters.');
      await onSave(input, form.reason.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the draft.');
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-4 rounded-xl border border-slate-800 p-4">
      <h3 className="font-semibold">{session ? `Edit draft (revision ${session.revision})` : 'New loot draft'}</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Raid name
          <input className={field} required maxLength={80} disabled={saving} value={form.name}
            onChange={(event) => change({ ...form, name: event.target.value })} />
        </label>
        <label className="text-sm">Raid instance
          <input className={field} required maxLength={80} disabled={saving} value={form.instanceName}
            onChange={(event) => change({ ...form, instanceName: event.target.value })} />
        </label>
        <label className="text-sm">Raid date and time ({timezone})
          <input className={field} type="datetime-local" step="1" required disabled={saving} value={form.scheduledUtc}
            onChange={(event) => change({ ...form, scheduledUtc: event.target.value })} />
        </label>
      </div>
      <fieldset disabled={saving} className="space-y-2">
        <legend className="font-semibold">Priority tiers</legend>
        <p className="text-sm text-slate-400">Tiers are ordered from highest to lowest priority.</p>
        {form.tiers.map((tier, index) => (
          <div key={index} className="flex flex-wrap items-end gap-2">
            <label className="min-w-40 flex-1 text-sm">Tier {index + 1} name
              <input className={field} required maxLength={40} value={tier.name}
                onChange={(event) => setTier(index, { name: event.target.value })} />
            </label>
            <label className="w-24 text-sm">Picks
              <input className={field} type="number" required min={1} max={20} step={1} value={tier.picks}
                onChange={(event) => setTier(index, { picks: event.target.value })} />
            </label>
            <button type="button" className={button} disabled={form.tiers.length === 1}
              onClick={() => change({ ...form, tiers: form.tiers.filter((_, i) => i !== index) })}>
              Remove tier {index + 1}
            </button>
          </div>
        ))}
        <button type="button" className={button} disabled={form.tiers.length >= 10}
          onClick={() => change({ ...form, tiers: [...form.tiers, { name: '', picks: '1' }] })}>
          Add tier
        </button>
      </fieldset>
      {session && <label className="block text-sm">Reason for changes
        <input className={field} required minLength={3} maxLength={500} disabled={saving} value={form.reason}
          onChange={(event) => change({ ...form, reason: event.target.value })} />
      </label>}
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      <button type="submit" disabled={saving} className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
        {saving ? 'Saving…' : session ? 'Save changes' : 'Create draft'}
      </button>
    </form>
  );
};
