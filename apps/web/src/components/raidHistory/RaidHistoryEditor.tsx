import { useState } from 'react';
import {
  RaidHistoryContentsSchema, type Character, type RaidHistory, type RaidHistoryContents
} from '@flocksync/shared-types';

const field = 'w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-sm';
const parseLines = (value: string): string[] =>
  [...new Set(value.split(/\r?\n/u).map((line) => line.trim()).filter(Boolean))];

interface Props {
  run: RaidHistory;
  characters: Character[];
  saving: boolean;
  onCancel: () => void;
  onSave: (contents: RaidHistoryContents, reason: string) => Promise<void>;
}

export const RaidHistoryEditor = ({ run, characters, saving, onCancel, onSave }: Props): React.JSX.Element => {
  const [status, setStatus] = useState(run.contents.status);
  const [rosterText, setRosterText] = useState(run.contents.rosterGuids.join('\n'));
  const [benchText, setBenchText] = useState(run.contents.benchGuids.join('\n'));
  const [loot, setLoot] = useState(run.contents.loot);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const listFields: { label: string; value: string; setter: (next: string) => void }[] = [
    { label: 'Attendance GUIDs', value: rosterText, setter: setRosterText },
    { label: 'Assigned bench GUIDs', value: benchText, setter: setBenchText },
  ];
  const submit = async (): Promise<void> => {
    try {
      if (reason.trim().length < 3) throw new Error('Enter a correction reason of at least 3 characters.');
      const contents = RaidHistoryContentsSchema.parse(status === 'VERIFIED' ? {
        status, rosterGuids: parseLines(rosterText), benchGuids: parseLines(benchText), loot
      } : { status, rosterGuids: [], benchGuids: [], loot: [] });
      await onSave(contents, reason.trim());
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'The history correction is invalid.');
    }
  };
  const updateLoot = (index: number, patch: Partial<(typeof loot)[number]>): void =>
    setLoot((current) => current.map((entry, entryIndex) =>
      entryIndex === index ? { ...entry, ...patch } : entry));

  return (
    <div className="space-y-3 rounded-lg border border-indigo-700 bg-slate-950 p-3">
      <label className="block text-sm">Record status
        <select className={field} value={status} onChange={(event) =>
          setStatus(event.target.value === 'VERIFIED' ? 'VERIFIED' : 'UNVERIFIED')}>
          <option value="VERIFIED">Verified attendance</option>
          <option value="UNVERIFIED">Unverified (excluded from statistics)</option>
        </select>
      </label>
      {status === 'VERIFIED' && (
        <>
          <div className="grid gap-3 md:grid-cols-2">
            {listFields.map(({ label, value, setter }) => (
                <label key={label} className="block text-sm">{label}
                  <textarea className={`${field} min-h-24 font-mono text-xs`} value={value}
                    onChange={(event) => setter(event.target.value)} />
                </label>
            ))}
          </div>
          <p className="text-xs text-slate-500">
            Enter one character GUID per line. Known characters: {characters.map((character) =>
              `${character.name} (${character.guid})`).join(', ') || 'none'}.
          </p>
          <div className="space-y-2">
            <div className="flex items-center justify-between"><strong>Loot history</strong>
              <button type="button" className="rounded border border-slate-700 px-2 py-1 text-xs"
                onClick={() => setLoot((current) => [...current, {
                  id: crypto.randomUUID(), itemId: 1, itemLink: '', recipientGuid: '',
                  recipientName: '', source: 'OFFICER', timestamp: Math.floor(Date.now() / 1000)
                }])}>Add item</button>
            </div>
            {loot.map((entry, index) => (
              <div key={entry.id} className="grid gap-2 rounded border border-slate-800 p-2 md:grid-cols-6">
                <input aria-label="Item ID" className={field} type="number" min={1} value={entry.itemId}
                  onChange={(event) => updateLoot(index, { itemId: Number(event.target.value) })} />
                <input aria-label="Recipient name" className={field} value={entry.recipientName}
                  onChange={(event) => updateLoot(index, { recipientName: event.target.value })} />
                <input aria-label="Recipient GUID" className={field} value={entry.recipientGuid}
                  onChange={(event) => updateLoot(index, { recipientGuid: event.target.value })} />
                <select aria-label="Loot source" className={field} value={entry.source}
                  onChange={(event) => updateLoot(index, { source: event.target.value as typeof entry.source })}>
                  <option value="CONFIRMED_AWARD">Confirmed award</option>
                  <option value="GAME_LOOT">Game loot (initial looter)</option>
                  <option value="OFFICER">Officer correction</option>
                </select>
                <input aria-label="Item link" className={field} value={entry.itemLink}
                  onChange={(event) => updateLoot(index, { itemLink: event.target.value })} />
                <button type="button" className="rounded border border-red-900 px-2 py-1 text-xs text-red-300"
                  onClick={() => setLoot((current) => current.filter((_, entryIndex) => entryIndex !== index))}>
                  Remove item
                </button>
              </div>
            ))}
          </div>
        </>
      )}
      <label className="block text-sm">Audit reason
        <input className={field} minLength={3} maxLength={500} value={reason}
          onChange={(event) => setReason(event.target.value)} />
      </label>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" disabled={saving} onClick={onCancel}
          className="rounded border border-slate-700 px-3 py-1.5 text-sm">Cancel</button>
        <button type="button" disabled={saving} onClick={() => void submit()}
          className="rounded bg-indigo-600 px-3 py-1.5 text-sm font-semibold disabled:opacity-50">
          Save audited correction
        </button>
      </div>
    </div>
  );
};
