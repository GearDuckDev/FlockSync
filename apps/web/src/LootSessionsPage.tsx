import { useCallback, useEffect, useRef, useState } from 'react';
import type { LootSessionDraft, LootSessionDraftInput } from '@flocksync/shared-types';
import { useAuth } from './AuthContext';
import { LootDraftForm } from './components/loot/LootDraftForm';
import { HardReservePanel } from './components/loot/HardReservePanel';
import { RaidPlanLink } from './components/loot/RaidPlanLink';
import { createLootDraft, fetchLootDrafts, updateLootDraft } from './lib/apiLootSessions';

const pageSize = 20;

export const LootSessionsPage = ({ onDirty }: { onDirty: (dirty: boolean) => void }): React.JSX.Element => {
  const { token } = useAuth();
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

  const choose = (session: LootSessionDraft | null): void => {
    if (dirty && !window.confirm('Discard unsaved loot draft or hard reserve changes?')) return;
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
    if (busy.current) throw new Error('A save is already in progress.');
    busy.current = true;
    generation.current++;
    setLoading(false);
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const result = selected
        ? await updateLootDraft(token, selected, input, reason)
        : await createLootDraft(token, input);
      setSelected(result);
      setFormKey((key) => key + 1);
      setFormDirty(false);
      setNotice('Draft saved. Members cannot reserve items yet.');
    } finally {
      busy.current = false;
      setSaving(false);
    }
    await load(offset);
  };

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Loot Drafts</h2>
        <p className="text-sm text-slate-400">Officer-only planning. Drafts cannot be locked or used in game yet.</p>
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
              <strong>{session.name}</strong> — {session.instanceName} — {new Date(session.scheduledAt * 1000).toISOString().replace('T', ' ').slice(0, 19)} UTC — draft r{session.revision}
            </button>
          </li>
        ))}
      </ul>
      <LootDraftForm key={formKey} session={selected} saving={saving} onDirty={setFormDirty} onSave={save} />
      {selected && token && <RaidPlanLink key={`plan-${selected.id}-${reserveKey}`} token={token} sessionId={selected.id} onDirty={setPlanDirty} />}
      {selected && token && <HardReservePanel key={`hard-${selected.id}-${reserveKey}`} token={token} sessionId={selected.id} onDirty={setReserveDirty} />}
    </section>
  );
};
