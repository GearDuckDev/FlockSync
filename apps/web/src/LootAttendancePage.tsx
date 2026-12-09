import type { DashboardData } from './hooks/useDashboardData';
import { useLedger } from './hooks/useLedger';
import { LootTable } from './components/ledger/LootTable';
import { RaidHistoryPage } from './RaidHistoryPage';
import { useAuth } from './AuthContext';
import { deleteLegacyLedgerRecord } from './lib/apiTrackC';
import { Timestamp } from './components/Timestamp';

export const LootAttendancePage = ({ data, canManage }: {
  data: DashboardData;
  canManage: boolean;
}): React.JSX.Element => {
  const { token } = useAuth();
  const { loot, attendance, loading, reload } = useLedger(data.handleError);
  const hideLegacy = async (kind: 'ATTENDANCE' | 'LOOT', id: string): Promise<void> => {
    if (!token || !canManage) return;
    const reason = window.prompt('Reason for hiding this legacy record (3–500 characters):');
    if (reason === null) return;
    if (reason.trim().length < 3) { data.handleError(new Error('Enter an audit reason of at least 3 characters.')); return; }
    try {
      await deleteLegacyLedgerRecord(token, kind, id, reason.trim());
      await reload();
    } catch (issue) { data.handleError(issue); }
  };

  return (
    <div className="space-y-6">
      {loading && <p className="text-sm text-slate-400">Loading ledger…</p>}
      <RaidHistoryPage characters={data.roster} canManage={canManage} />
      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Unknown legacy attendance ({attendance.length})</h2>
        <p className="text-sm text-slate-400">
          Older boss-kill snapshots have no reliable scheduled-run identity. They are retained for review but excluded from attendance statistics.
        </p>
        {attendance.map((entry) => (
          <div key={entry.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800 p-2 text-sm">
            <span>{entry.instanceName} · <Timestamp epoch={entry.timestamp} /> · {entry.rosterGuids.length} recorded</span>
            {canManage && <button type="button" onClick={() => void hideLegacy('ATTENDANCE', entry.id)}
              className="text-xs text-red-300">Hide with audit reason</button>}
          </div>
        ))}
        {attendance.length === 0 && <p className="text-sm text-slate-500">No unknown attendance records remain.</p>}
      </section>
      <section>
        <h2 className="mb-1 text-lg font-semibold">Unknown legacy loot</h2>
        <p className="mb-3 text-sm text-slate-400">Old loot rows are not linked to verified raid runs. Officer hides are retained as audit tombstones.</p>
        <LootTable loot={loot} canManage={canManage} onDelete={(id) => void hideLegacy('LOOT', id)} />
      </section>
    </div>
  );
};
