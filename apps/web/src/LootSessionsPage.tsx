import { useCallback, useEffect, useRef, useState } from 'react';
import type { LootLockState, LootSessionDraft, LootSessionDraftInput, PlannedLootDraft } from '@flocksync/shared-types';
import { useAuth } from './AuthContext';
import { useTimezone } from './TimezoneContext';
import { LootDraftForm } from './components/loot/LootDraftForm';
import { PlannedLootDraftForm } from './components/loot/PlannedLootDraftForm';
import { HardReservePanel } from './components/loot/HardReservePanel';
import { RaidPlanLink } from './components/loot/RaidPlanLink';
import { createPlannedLootDraft, fetchLootDrafts, updateLootDraft } from './lib/apiLootSessions';
import { formatTimestamp } from './lib/timezone';
import { changeLootLock, fetchLootLock } from './lib/apiLootLocks';

const pageSize = 20;

export const LootSessionsPage = ({ onDirty }: { onDirty: (dirty: boolean) => void }): React.JSX.Element => {
  const { token } = useAuth();
  const { timezone } = useTimezone();
  const [rows, setRows] = useState<LootSessionDraft[]>([]);
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<LootSessionDraft | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [reserveKey, setReserveKey] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [lock, setLock] = useState<LootLockState | null>(null);
  const [lockKey, setLockKey] = useState(0);
  const generation = useRef(0);
  const busy = useRef(false);
  const draftDirty = useRef(false);
  const reserveDirty = useRef(false);
  const planDirty = useRef(false);
  const setFormDirty = (value: boolean): void => {
    draftDirty.current = value;
    setDirty(value || reserveDirty.current || planDirty.current);
    onDirty(value || reserveDirty.current || planDirty.current);
  };
  const setReserveDirty = useCallback((value: boolean): void => {
    reserveDirty.current = value;
    setDirty(value || draftDirty.current || planDirty.current);
    onDirty(value || draftDirty.current || planDirty.current);
  }, [onDirty]);
  const setPlanDirty = useCallback((value: boolean): void => {
    planDirty.current = value;
    setDirty(value || draftDirty.current || reserveDirty.current);
    onDirty(value || draftDirty.current || reserveDirty.current);
  }, [onDirty]);

  const load = useCallback(async (pageOffset: number): Promise<void> => {
    if (!token || busy.current) return;
    const requestId = ++generation.current;
    setLoading(true);
    setError(null);
    try {
      const next = await fetchLootDrafts(token, pageOffset);
      if (requestId === generation.current) setRows(next);
    } catch (err) {
      if (requestId === generation.current) setError(err instanceof Error ? err.message : 'Could not load loot drafts.');
    } finally {
      if (requestId === generation.current) setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load(offset);
    return () => { generation.current++; };
  }, [load, offset]);
  useEffect(() => {
    if (!token || !selected) { setLock(null); return; }
    let active = true;
    void fetchLootLock(token, selected.id).then((value) => { if (active) setLock(value); })
      .catch((err: unknown) => { if (active) setError(err instanceof Error ? err.message : 'Could not load loot lock.'); });
    return () => { active = false; };
  }, [token, selected?.id, lockKey]);
  const refreshLock = (): void => setLockKey((n) => n + 1);

  const choose = (session: LootSessionDraft | null): void => {
    if (dirty && !window.confirm('Discard unsaved loot draft or hard reserve changes?')) return;
    setLock(null);
    setSelected(session);
    setFormKey((key) => key + 1);
    setReserveKey((key) => key + 1);
    reserveDirty.current = false;
    planDirty.current = false;
    setFormDirty(false);
    setNotice(null);
  };

  const save = async (input: LootSessionDraftInput, reason: string): Promise<void> => {
    if (!token) throw new Error('Sign in again before saving this loot draft.');
    if (selected && !lock) throw new Error('Wait for the loot lock to load.');
    if (busy.current) throw new Error('A save is already in progress.');
    busy.current = true;
    generation.current++;
    setLoading(false);
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      if (!selected) throw new Error('Select a draft to edit.');
      const result = await updateLootDraft(token, selected, input, reason, lock?.status === 'LOCKED' ? lock.revision : undefined);
      setSelected(result);
      setFormKey((key) => key + 1);
      setFormDirty(false);
      setNotice('Loot raid saved.');
      refreshLock();
    } finally {
      busy.current = false;
      setSaving(false);
    }
    await load(offset);
  };
  const create = async (input: PlannedLootDraft): Promise<void> => {
    if (!token || busy.current) throw new Error('Sign in and wait for any active save.');
    busy.current = true; setSaving(true); setError(null); setNotice(null); generation.current++;
    try {
      const result = await createPlannedLootDraft(token, input);
      setSelected(result); setFormKey((key) => key + 1); setFormDirty(false);
      setNotice('Loot raid and hard reserves saved.'); refreshLock();
    } finally { busy.current = false; setSaving(false); }
    await load(offset);
  };
  const transition = async (action: 'lock' | 'reopen' | 'archive'): Promise<void> => {
    if (!token || !selected || !lock) return;
    if (dirty) { setError('Save or discard unsaved changes before changing the lock.'); return; }
    const reason = window.prompt(`Reason to ${action} this loot raid (at least 3 characters):`);
    if (reason === null) return;
    if (reason.trim().length < 3) { setError('Enter a reason of at least 3 characters.'); return; }
    setSaving(true); setError(null);
    try {
      const state = await changeLootLock(token, selected.id, action, lock.revision, reason.trim());
      setLock(state);
      if (action === 'archive') {
        setSelected(null); setFormKey((n) => n + 1); setFormDirty(false);
        reserveDirty.current = false; planDirty.current = false;
        await load(offset);
      } else setNotice(`Loot raid ${action === 'lock' ? 'locked' : 'reopened'}.`);
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not change loot lock.'); }
    finally { setSaving(false); }
  };

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Loot Drafts</h2>
        <p className="text-sm text-slate-400">Officer planning. Locked snapshots are available to authorized collectors after desktop sync and login.</p>
      </div>
      {error && <p role="alert" className="rounded bg-red-950 p-3 text-red-300">{error}</p>}
      {notice && <p role="status" className="text-sm text-green-300">{notice}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={saving} onClick={() => choose(null)}
          className="rounded-md border border-slate-700 px-3 py-2 text-sm disabled:opacity-50">New draft</button>
        <button type="button" disabled={loading || saving} onClick={() => void load(offset)}
          className="rounded-md border border-slate-700 px-3 py-2 text-sm disabled:opacity-50">Refresh list</button>
        <button type="button" disabled={loading || saving || offset === 0} onClick={() => setOffset((n) => Math.max(0, n - pageSize))}
          className="rounded-md border border-slate-700 px-3 py-2 text-sm disabled:opacity-50">Previous</button>
        <button type="button" disabled={loading || saving || rows.length <= pageSize || offset >= 1000000} onClick={() => setOffset((n) => n + pageSize)}
          className="rounded-md border border-slate-700 px-3 py-2 text-sm disabled:opacity-50">Next</button>
        <span className="text-sm text-slate-400">Page {Math.floor(offset / pageSize) + 1}</span>
      </div>
      {loading && <p role="status">Loading loot drafts…</p>}
      {!loading && rows.length === 0 && !error && <p className="text-sm text-slate-400">No drafts on this page.</p>}
      <ul className="space-y-2">
        {rows.slice(0, pageSize).map((session) => (
          <li key={session.id}>
            <button type="button" disabled={saving} onClick={() => choose(session)}
              className="w-full rounded-md border border-slate-700 px-3 py-2 text-left text-sm hover:bg-slate-800 disabled:opacity-50">
              <strong>{session.name}</strong> — {session.instanceName} — {formatTimestamp(session.scheduledAt, timezone)} ({timezone}) — draft r{session.revision}
            </button>
          </li>
        ))}
      </ul>
      {selected && <div className="space-y-2">
        <p>Loot status: {lock ? `${lock.status} · snapshot revision ${lock.revision}` : 'loading…'}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!lock || saving}
            className="rounded-md border border-indigo-500 bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-400 disabled:cursor-not-allowed disabled:opacity-50"
            onClick={() => void transition(lock?.status === 'LOCKED' ? 'reopen' : 'lock')}>{lock?.status === 'LOCKED' ? 'Reopen' : 'Lock'}</button>
          <button type="button" disabled={!lock || saving}
            className="rounded-md border border-red-900 bg-slate-950 px-4 py-2 text-sm font-semibold text-red-300 hover:bg-red-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400 disabled:cursor-not-allowed disabled:opacity-50"
            onClick={() => void transition('archive')}>Archive loot raid</button>
        </div>
      </div>}
      {selected ? <LootDraftForm key={formKey} session={selected} saving={saving || !lock} onDirty={setFormDirty} onSave={save} />
        : token && <PlannedLootDraftForm key={formKey} token={token} saving={saving} onDirty={setFormDirty} onSave={create} />}
      {selected && token && lock && <RaidPlanLink key={`plan-${selected.id}-${reserveKey}`} token={token} sessionId={selected.id} onDirty={setPlanDirty} lock={lock} onChanged={refreshLock} />}
      {selected && token && lock && <HardReservePanel key={`hard-${selected.id}-${reserveKey}`} token={token} sessionId={selected.id} onDirty={setReserveDirty} lock={lock} onChanged={refreshLock} />}
    </section>
  );
};
