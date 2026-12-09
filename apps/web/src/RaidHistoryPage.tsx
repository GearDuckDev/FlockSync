import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Character, RaidHistory, RaidHistoryContents, RaidOccurrencePreview } from '@flocksync/shared-types';
import { useAuth } from './AuthContext';
import { AttendanceTable } from './components/ledger/AttendanceTable';
import { ConfirmOccurrenceDialog } from './components/raidHistory/ConfirmOccurrenceDialog';
import { RaidHistoryEditor } from './components/raidHistory/RaidHistoryEditor';
import { WowheadLink } from './components/WowheadLink';
import { Timestamp } from './components/Timestamp';
import { buildHumans } from './lib/humans';
import { parseItemLink } from './lib/wow';
import {
  confirmRaidOccurrence, deleteRaidHistory, fetchRaidHistory, fetchUnrecordedOccurrences,
  updateRaidHistory
} from './lib/apiRaidHistory';
import { summarizeVerifiedRaidHistory } from './lib/raidHistoryAttendance';

interface Props {
  characters: Character[];
  canManage: boolean;
}

export const RaidHistoryPage = ({ characters, canManage }: Props): React.JSX.Element => {
  const { token } = useAuth();
  const [runs, setRuns] = useState<RaidHistory[]>([]);
  const [unrecorded, setUnrecorded] = useState<RaidOccurrencePreview[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<RaidOccurrencePreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(async (): Promise<void> => {
    if (!token) return;
    setLoading(true);
    try {
      const [history, missing] = await Promise.all([
        fetchRaidHistory(token),
        canManage ? fetchUnrecordedOccurrences(token) : Promise.resolve([])
      ]);
      setRuns(history);
      setUnrecorded(missing);
      setError('');
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Raid history could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [canManage, token]);
  useEffect(() => { void load(); }, [load]);
  const summary = useMemo(
    () => summarizeVerifiedRaidHistory(buildHumans(characters), runs, Math.floor(Date.now() / 1000)),
    [characters, runs],
  );
  const visibleUnrecorded = useMemo(() => unrecorded.filter(
    (occurrence) => occurrence.status === 'AVAILABLE'
  ), [unrecorded]);

  const correct = async (run: RaidHistory, contents: RaidHistoryContents, reason: string): Promise<void> => {
    if (!token) return;
    setSaving(true);
    try {
      await updateRaidHistory(token, run.id, { expectedRevision: run.revision, reason, contents });
      setEditing(null);
      await load();
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'The correction could not be saved.');
    } finally {
      setSaving(false);
    }
  };
  const remove = async (run: RaidHistory): Promise<void> => {
    if (!token || !canManage) return;
    const reason = window.prompt('Reason for deleting this raid-history record (3–500 characters):');
    if (reason === null) return;
    if (reason.trim().length < 3) { setError('Enter an audit reason of at least 3 characters.'); return; }
    if (!window.confirm('Hide this raid record? The deletion remains in the audit history.')) return;
    setSaving(true);
    try {
      await deleteRaidHistory(token, run.id, run.revision, reason.trim());
      await load();
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'The raid record could not be deleted.');
    } finally {
      setSaving(false);
    }
  };
  const confirm = async (occurrence: Extract<RaidOccurrencePreview, { status: 'AVAILABLE' }>,
    rosterGuids: string[], reason: string): Promise<void> => {
    if (!token) return;
    setSaving(true);
    try {
      await confirmRaidOccurrence(token, {
        occurrence, reason,
        contents: { status: 'VERIFIED', rosterGuids, benchGuids: occurrence.benchGuids, loot: [] }
      });
      setConfirming(null);
      await load();
    } catch (issue) {
      throw issue instanceof Error ? issue : new Error('The occurrence could not be recorded.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {error && <p role="alert" className="rounded border border-red-900 bg-red-950 p-2 text-sm text-red-200">{error}</p>}
      {loading && <p className="text-sm text-slate-400">Loading dated raid history…</p>}
      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Verified raid attendance</h2>
        <p className="text-sm text-slate-400">
          Only verified scheduled runs and officer-started unscheduled runs count. Unverified and legacy activity are excluded.
          Assigned bench characters are credited separately in each verified run.
        </p>
        <AttendanceTable summary={summary} />
      </section>
      {canManage && visibleUnrecorded.length > 0 && (
        <section className="space-y-2 rounded-xl border border-amber-800 bg-amber-950/20 p-3">
          <h2 className="font-semibold text-amber-200">Unrecorded scheduled occurrences</h2>
          <p className="text-sm text-slate-400">These server-issued occurrences have no captured run. They are excluded from statistics until verified.</p>
          {visibleUnrecorded.map((occurrence) => occurrence.status === 'AVAILABLE' && (
            <div key={`${occurrence.raidTeamId}:${occurrence.localDate}`} className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800 p-2">
              <span>{occurrence.schedule.name} — <Timestamp epoch={occurrence.scheduledAt} /> ({occurrence.schedule.instanceName})</span>
              <button type="button" disabled={saving} onClick={() => setConfirming(occurrence)}
                className="rounded bg-amber-700 px-3 py-1 text-sm font-semibold">Record verified attendance</button>
            </div>
          ))}
        </section>
      )}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Dated raid runs ({runs.length})</h2>
        {runs.map((run) => (
          <article key={run.id} className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/70 p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-semibold">
                  {run.kind === 'MANUAL' ? run.instanceName : `${run.schedule.name} — ${run.schedule.instanceName}`}
                </h3>
                <p className="text-xs text-slate-400">
                  <Timestamp epoch={run.kind === 'SCHEDULED' ? run.scheduledAt : run.startedAt} />
                  {' · '}{run.contents.status}
                  {run.contents.status === 'VERIFIED' &&
                    ` · ${run.contents.rosterGuids.length} observed · ${run.contents.benchGuids.length} assigned bench · ${run.contents.loot.length} loot`}
                </p>
              </div>
              {canManage && <div className="flex gap-2">
                <button type="button" disabled={saving} onClick={() => setEditing(editing === run.id ? null : run.id)}
                  className="rounded border border-slate-700 px-2.5 py-1 text-sm">Correct</button>
                <button type="button" disabled={saving} onClick={() => void remove(run)}
                  className="rounded border border-red-900 px-2.5 py-1 text-sm text-red-300">Delete</button>
              </div>}
            </div>
            {run.contents.loot.length > 0 && <ul className="space-y-1 text-sm text-slate-300">
              {run.contents.loot.map((entry) => {
                const item = parseItemLink(entry.itemLink);
                return <li key={entry.id}>
                  <WowheadLink entity={{ kind: 'item', id: entry.itemId }}
                    name={item.name === 'Unknown item' ? undefined : item.name} color={item.color} />
                  {' → '}{entry.recipientName}
                  {' · '}{entry.source === 'GAME_LOOT' ? 'game message (initial looter)' :
                    entry.source === 'CONFIRMED_AWARD' ? 'confirmed award' : 'officer record'}
                  {' · '}<Timestamp epoch={entry.timestamp} />
                </li>;
              })}
            </ul>}
            {editing === run.id && <RaidHistoryEditor run={run} characters={characters}
              saving={saving} onCancel={() => setEditing(null)}
              onSave={(contents, reason) => correct(run, contents, reason)} />}
          </article>
        ))}
        {!loading && runs.length === 0 && <p className="text-sm text-slate-500">No dated raid history is available yet.</p>}
      </section>
      {confirming?.status === 'AVAILABLE' && <ConfirmOccurrenceDialog occurrence={confirming}
        characters={characters} saving={saving} onCancel={() => setConfirming(null)}
        onConfirm={(rosterGuids, reason) => confirm(confirming, rosterGuids, reason)} />}
    </div>
  );
};
