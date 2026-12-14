import { useMemo, useState } from 'react';
import type { Character } from '@flocksync/shared-types';
import { ApiError, fetchPurgeLootLinks, purgeCharacter as apiPurge, removeAlias, saveAlias as apiSaveAlias, setCharacterStatus } from './lib/api';
import { computeStats, groupRoster } from './lib/roster';
import { useAuth } from './AuthContext';
import type { DashboardData } from './hooks/useDashboardData';
import { SummaryCards } from './components/SummaryCards';
import { RosterTable } from './components/RosterTable';
import { RosterMobileList } from './components/RosterMobileList';
import { GearDrawer } from './components/GearDrawer';

const VERSION_DISPLAY_KEY = 'flocksync.showAddonVersions';

interface Props {
  data: DashboardData;
  onCreateTask: (character: Character, title: string) => void;
  canManage: boolean;
}

export const RosterPage = ({ data, canManage, onCreateTask }: Props): React.JSX.Element => {
  const { token, user } = useAuth();
  const { roster, setRoster, handleError } = data;
  const [selectedGuid, setSelectedGuid] = useState<string | null>(null);
  const [busyGuid, setBusyGuid] = useState<string | null>(null);
  const [showVersions, setShowVersions] = useState(() => localStorage.getItem(VERSION_DISPLAY_KEY) === 'true');
  const showAddonVersion = user?.role === 'ADMIN' && showVersions;

  const toggle = async (c: Character): Promise<void> => {
    if (!token) return;
    setBusyGuid(c.guid);
    try {
      const updated = await setCharacterStatus(token, c.guid, !c.isActive);
      setRoster((prev) => prev.map((r) => (r.guid === updated.guid ? updated : r)));
    } catch (err) {
      handleError(err);
    } finally {
      setBusyGuid(null);
    }
  };

  const aliasMap = useMemo(() => new Map(data.aliases.map((a) => [a.key, a.alias])), [data.aliases]);

  const saveAlias = async (key: string, alias: string): Promise<void> => {
    if (!token) return;
    try {
      if (alias === '') {
        await removeAlias(token, key);
        data.setAliases((prev) => prev.filter((a) => a.key !== key));
      } else {
        const saved = await apiSaveAlias(token, key, alias);
        data.setAliases((prev) => [...prev.filter((a) => a.key !== key), saved]);
      }
    } catch (err) {
      handleError(err);
    }
  };

  const purge = async (c: Character): Promise<void> => {
    if (!token) return;
    const ok = window.confirm(`Permanently delete ${c.name} and all related records (loot, attendance, tasks, raid slots)? This cannot be undone.`);
    if (!ok) return;
    try {
      try { await apiPurge(token, c.guid); }
      catch (err) {
        if (!(err instanceof ApiError) || err.status !== 409 || !err.message.startsWith('A reason is required')) throw err;
        const links = await fetchPurgeLootLinks(token, c.guid);
        const reason = window.prompt(`This character is on plans with ${links.length} linked loot raid(s). Enter a reason for removing them:`);
        if (reason === null) return;
        if (reason.trim().length < 3) throw new Error('Enter a reason of at least 3 characters.');
        await apiPurge(token, c.guid, reason.trim(), links);
      }
      setSelectedGuid(null);
      await data.reload();
    } catch (err) {
      handleError(err);
    }
  };

  const groups = useMemo(() => groupRoster(roster), [roster]);
  const stats = useMemo(() => computeStats(roster, groups), [roster, groups]);
  const selected = roster.find((r) => r.guid === selectedGuid) ?? null;

  return (
    <div className="space-y-4 lg:space-y-5">
      <SummaryCards stats={stats} />
      {user?.role === 'ADMIN' && (
        <label className="flex items-center gap-2 text-sm text-slate-300">
          <input type="checkbox" checked={showVersions} onChange={(event) => {
            setShowVersions(event.target.checked);
            localStorage.setItem(VERSION_DISPLAY_KEY, String(event.target.checked));
          }} />
          Show last reported addon versions
        </label>
      )}
      <div className={selected ? 'fold:grid fold:grid-cols-[minmax(0,1fr)_20rem] fold:items-start fold:gap-4 lg:block' : ''}>
        <RosterMobileList
          groups={groups}
          aliases={aliasMap}
          selectedGuid={selectedGuid}
          onSaveAlias={(k, a) => void saveAlias(k, a)}
          onPurge={(c) => void purge(c)}
          canManage={canManage}
          showAddonVersion={showAddonVersion}
          busyGuid={busyGuid}
          onSelect={(c) => setSelectedGuid((prev) => (prev === c.guid ? null : c.guid))}
          onToggle={(c) => void toggle(c)}
          onCreateTask={(c) => onCreateTask(c, `Review ${c.name}`)}
        />
        <RosterTable
          groups={groups}
          aliases={aliasMap}
          onSaveAlias={(k, a) => void saveAlias(k, a)}
          onPurge={(c) => void purge(c)}
          canManage={canManage}
          showAddonVersion={showAddonVersion}
          busyGuid={busyGuid}
          onSelect={(c) => setSelectedGuid(c.guid)}
          onToggle={(c) => void toggle(c)}
          onCreateTask={(c) => onCreateTask(c, `Review ${c.name}`)}
        />
        {selected && <GearDrawer character={selected} onClose={() => setSelectedGuid(null)} />}
      </div>
    </div>
  );
};
