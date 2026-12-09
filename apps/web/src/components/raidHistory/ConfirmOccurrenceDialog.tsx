import { useState } from 'react';
import type { Character, RaidOccurrencePreview } from '@flocksync/shared-types';
import { Timestamp } from '../Timestamp';

interface Props {
  occurrence: Extract<RaidOccurrencePreview, { status: 'AVAILABLE' }>;
  characters: Character[];
  saving: boolean;
  onCancel: () => void;
  onConfirm: (rosterGuids: string[], reason: string) => Promise<void>;
}

export const ConfirmOccurrenceDialog = ({
  occurrence, characters, saving, onCancel, onConfirm
}: Props): React.JSX.Element => {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const submit = async (): Promise<void> => {
    if (selected.size === 0) { setError('Select at least one character observed at the raid.'); return; }
    if (reason.trim().length < 3) { setError('Enter an audit reason of at least 3 characters.'); return; }
    try {
      await onConfirm([...selected], reason.trim());
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'The occurrence could not be recorded.');
    }
  };
  return (
    <div role="dialog" aria-modal="true" aria-label="Record unverified raid" className="space-y-3 rounded-lg border border-amber-700 bg-slate-950 p-3">
      <h3 className="font-semibold">Record {occurrence.schedule.name} — <Timestamp epoch={occurrence.scheduledAt} /></h3>
      <p className="text-sm text-slate-400">
        Confirm attendance only for characters you can verify. Assigned bench characters will be credited separately.
      </p>
      <div className="max-h-56 space-y-1 overflow-y-auto rounded border border-slate-800 p-2">
        {characters.map((character) => (
          <label key={character.guid} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={selected.has(character.guid)} onChange={(event) =>
              setSelected((current) => {
                const next = new Set(current);
                if (event.target.checked) next.add(character.guid);
                else next.delete(character.guid);
                return next;
              })} />
            <span>{character.name} <span className="text-xs text-slate-500">{character.guid}</span></span>
          </label>
        ))}
        {characters.length === 0 && <p className="text-sm text-amber-300">Sync the roster before confirming attendance.</p>}
      </div>
      <p className="text-xs text-slate-500">
        Assigned bench: {occurrence.benchGuids.length ? occurrence.benchGuids.join(', ') : 'none'}
      </p>
      <label className="block text-sm">Audit reason
        <input className="w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-sm"
          minLength={3} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} />
      </label>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" disabled={saving} onClick={onCancel}
          className="rounded border border-slate-700 px-3 py-1.5 text-sm">Cancel</button>
        <button type="button" disabled={saving || characters.length === 0} onClick={() => void submit()}
          className="rounded bg-amber-600 px-3 py-1.5 text-sm font-semibold disabled:opacity-50">
          Confirm attendance
        </button>
      </div>
    </div>
  );
};
