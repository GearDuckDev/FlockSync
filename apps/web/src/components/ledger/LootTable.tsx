import { useEffect, useState } from 'react';
import type { LootRecord } from '@flocksync/shared-types';
import { parseItemLink } from '../../lib/wow';
import { loadItemTooltips, rescanItemTooltips } from '../../lib/wowhead';
import { WowheadLink } from '../WowheadLink';
import { Timestamp } from '../Timestamp';

const PAGE_SIZE = 25;

export const LootTable = ({ loot, canManage, onDelete }: {
  loot: LootRecord[];
  canManage: boolean;
  onDelete: (id: string) => void;
}): React.JSX.Element => {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(loot.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const rows = loot.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);

  useEffect(() => {
    void loadItemTooltips().then(rescanItemTooltips);
  }, [rows]);

  return (
    <div className="space-y-2">
      <div className="space-y-2 fold:hidden">
        {rows.length === 0 && (
          <div className="rounded-xl border border-slate-800 px-3 py-6 text-center text-sm text-slate-500">
            No loot recorded yet.
          </div>
        )}
        {rows.map((r) => {
          const parsed = parseItemLink(r.itemLink);
          return (
            <div key={r.id} className="space-y-1 rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-sm">
              <div className="flex items-start justify-between gap-2">
                <WowheadLink
                  entity={{ kind: 'item', id: r.itemId }}
                  name={parsed.name === 'Unknown item' ? undefined : parsed.name}
                  color={parsed.color}
                />
                <span className="shrink-0 text-xs font-semibold text-slate-200">{r.recipientName}</span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                <span>{r.instanceName}{r.bossName ? ` · ${r.bossName}` : ''}</span>
                <span><Timestamp epoch={r.timestamp} /></span>
              </div>
              {canManage && <button type="button" onClick={() => onDelete(r.id)}
                className="text-xs text-red-300">Hide legacy entry</button>}
            </div>
          );
        })}
      </div>

      <div className="hidden overflow-x-auto rounded-xl border border-slate-800 fold:block">
        <table className="w-full text-sm">
          <thead className="bg-slate-900 text-left text-xs uppercase text-slate-400">
            <tr>{['When', 'Item', 'Recipient', 'Instance', 'Boss', ...(canManage ? ['Action'] : [])]
              .map((h) => <th key={h} className="px-3 py-2">{h}</th>)}</tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={canManage ? 6 : 5} className="px-3 py-6 text-center text-slate-500">No legacy loot recorded.</td></tr>}
            {rows.map((r) => {
              const parsed = parseItemLink(r.itemLink);
              return (
                <tr key={r.id} className="border-t border-slate-800 hover:bg-slate-900">
                  <td className="px-3 py-2 text-slate-400"><Timestamp epoch={r.timestamp} /></td>
                  <td className="px-3 py-2">
                    <WowheadLink entity={{ kind: 'item', id: r.itemId }} name={parsed.name === 'Unknown item' ? undefined : parsed.name} color={parsed.color} />
                  </td>
                  <td className="px-3 py-2 font-medium">{r.recipientName}</td>
                  <td className="px-3 py-2">{r.instanceName}</td>
                  <td className="px-3 py-2 text-slate-400">{r.bossName ?? '—'}</td>
                  {canManage && <td className="px-3 py-2">
                    <button type="button" onClick={() => onDelete(r.id)} className="text-xs text-red-300">
                      Hide
                    </button>
                  </td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-end gap-2 text-sm">
        <button disabled={current === 0} onClick={() => setPage(current - 1)} className="rounded-md border border-slate-700 px-2.5 py-1 disabled:opacity-40 lg:px-2">Prev</button>
        <span className="text-slate-400">Page {current + 1} / {pages}</span>
        <button disabled={current >= pages - 1} onClick={() => setPage(current + 1)} className="rounded-md border border-slate-700 px-2.5 py-1 disabled:opacity-40 lg:px-2">Next</button>
      </div>
    </div>
  );
};
