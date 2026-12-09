import { useState, type FormEvent } from 'react';
import type { RaidDeleteDecision, RaidLootLink, RaidTeam } from '@flocksync/shared-types';

export const DeleteRaidLootDialog = ({ links, destinations, busy, onCancel, onConfirm }: {
  links: RaidLootLink[]; destinations: RaidTeam[]; busy: boolean;
  onCancel: () => void; onConfirm: (decision: RaidDeleteDecision) => void;
}): React.JSX.Element => {
  const [action, setAction] = useState<'MOVE' | 'ARCHIVE'>('ARCHIVE');
  const [destinationId, setDestinationId] = useState('');
  const [reason, setReason] = useState('');
  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    onConfirm({ links, action, reason: reason.trim(), ...(action === 'MOVE' ? { destinationId } : {}) });
  };
  return <form onSubmit={submit} className="space-y-3 rounded-xl border border-amber-700 p-4">
    <h3 className="font-semibold">Delete plan and handle linked loot raids</h3>
    <p className="text-sm">This plan has {links.length} linked loot raid(s): {links.map((link) => link.name).join(', ')}.
      Choose one action for all. History is retained.</p>
    <label className="block text-sm">Action
      <select value={action} onChange={(event) => setAction(event.target.value === 'MOVE' ? 'MOVE' : 'ARCHIVE')}
        className="ml-2 rounded border border-slate-700 bg-slate-950 p-1">
        <option value="ARCHIVE">Archive all loot raids</option>
        <option value="MOVE">Move all to another raid plan</option>
      </select>
    </label>
    {action === 'MOVE' && <label className="block text-sm">Destination
      <select required value={destinationId} onChange={(event) => setDestinationId(event.target.value)}
        className="ml-2 rounded border border-slate-700 bg-slate-950 p-1">
        <option value="">Select a raid plan</option>
        {destinations.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
      </select>
    </label>}
    <label className="block text-sm">Reason
      <input required minLength={3} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)}
        className="ml-2 rounded border border-slate-700 bg-slate-950 p-1" />
    </label>
    <button type="submit" disabled={busy} className="mr-2 rounded border border-red-800 px-3 py-1">Delete plan</button>
    <button type="button" disabled={busy} onClick={onCancel} className="rounded border border-slate-700 px-3 py-1">Cancel</button>
  </form>;
};
