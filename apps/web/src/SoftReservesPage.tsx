import { useCallback, useEffect, useState } from 'react';
import type { Character, LootSessionDraft, SoftReserveSession } from '@flocksync/shared-types';
import { useAuth } from './AuthContext';
import { SoftReserveEditor } from './components/loot/SoftReserveEditor';
import { fetchSoftReserveSession, fetchSoftReserveSessions } from './lib/apiSoftReserves';
import { Timestamp } from './components/Timestamp';

const button = 'rounded-md border border-slate-700 px-3 py-1.5 text-sm hover:bg-slate-800 disabled:opacity-50';

export const SoftReservesPage = ({ roster, onDirty }: {
  roster: Character[]; onDirty: (dirty: boolean) => void;
}): React.JSX.Element => {
  const { token, user } = useAuth();
  const [sessions, setSessions] = useState<LootSessionDraft[]>([]);
  const [selected, setSelected] = useState<SoftReserveSession | null>(null);
  const [selectionKey, setSelectionKey] = useState(0);
  const [offset, setOffset] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const updateDirty = useCallback((value: boolean): void => { setDirty(value); onDirty(value); }, [onDirty]);
  useEffect(() => {
    if (!token) return;
    let active = true;
    setLoading(true); setError(null);
    void fetchSoftReserveSessions(token, offset).then((rows) => { if (active) setSessions(rows); })
      .catch((err: unknown) => { if (active) setError(err instanceof Error ? err.message : 'Could not load loot raids.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token, offset, reloadKey]);
  const choose = async (id: string): Promise<void> => {
    if (!token || busy || (dirty && !window.confirm('Discard the unsaved item ID?'))) return;
    setError(null); setBusy(true);
    try { setSelected(await fetchSoftReserveSession(token, id)); setSelectionKey((n) => n + 1); updateDirty(false); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not load the loot raid.'); }
    finally { setBusy(false); }
  };
  return <section className="space-y-4">
    <h2 className="text-lg font-semibold">Soft Reserves</h2>
    <p className="text-sm text-slate-400">Select an officer-linked raid. Picks are visible to signed-in members.</p>
    {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    <div className="flex gap-2">
      <button type="button" className={button} disabled={loading || busy} onClick={() => setReloadKey((n) => n + 1)}>Refresh raids</button>
      <button type="button" className={button} disabled={loading || offset === 0 || busy} onClick={() => setOffset((n) => Math.max(0, n - 20))}>Previous</button>
      <button type="button" className={button} disabled={loading || sessions.length <= 20 || busy || offset >= 1000000} onClick={() => setOffset((n) => n + 20)}>Next</button>
      <span className="text-sm text-slate-400">Page {Math.floor(offset / 20) + 1}</span>
    </div>
    <ul className="space-y-2">
      {sessions.slice(0, 20).map((session) => <li key={session.id}>
        <button type="button" className={`${button} w-full text-left`} disabled={busy} onClick={() => void choose(session.id)}>
          {session.name} — {session.instanceName} — <Timestamp epoch={session.scheduledAt} />
        </button>
      </li>)}
      {loading && <li role="status">Loading loot raids…</li>}
      {!loading && !sessions.length && !error && <li className="text-sm text-slate-400">No linked loot raids on this page.</li>}
    </ul>
    {selected && token && user && <SoftReserveEditor key={`${selected.session.id}-${selectionKey}`} initial={selected} token={token}
      user={user} roster={roster} onDirty={updateDirty} />}
  </section>;
};
