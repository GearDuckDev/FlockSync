import { useEffect, useRef, useState } from 'react';
import type { ForeverItem } from '@flocksync/shared-types';
import { searchForeverItems } from '../../lib/foreverItems';

export const ItemSearch = ({ value, onChange, disabled }: {
  value: string; onChange: (value: string) => void; disabled?: boolean;
}): React.JSX.Element => {
  const [text, setText] = useState(value);
  const [items, setItems] = useState<ForeverItem[]>([]);
  const [error, setError] = useState('');
  const [searched, setSearched] = useState(false);
  const selected = useRef('');

  useEffect(() => {
    if (value !== selected.current) setText(value);
  }, [value]);

  useEffect(() => {
    setItems([]);
    setError('');
    setSearched(false);
    const query = text.trim();
    if (query.length < 2 || /^\d+$/u.test(query) || value === selected.current && selected.current !== '') return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void searchForeverItems(query.slice(0, 64), controller.signal)
        .then((results) => {
          if (!controller.signal.aborted) { setItems(results); setSearched(true); }
        })
        .catch((issue: unknown) => {
          if (!controller.signal.aborted) setError(issue instanceof Error ? issue.message : 'Item search failed.');
        });
    }, 300);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [text, value]);

  return <div className="relative">
    <input className="mt-1 w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm disabled:opacity-50"
      type="text" required maxLength={64} disabled={disabled} value={text}
      placeholder="Search Forever items or enter an item ID"
      onChange={(event) => {
        selected.current = '';
        setText(event.target.value);
        onChange(event.target.value);
      }} />
    {items.length > 0 && <ul className="absolute z-20 max-h-56 w-full overflow-y-auto rounded border border-slate-700 bg-slate-900 shadow-lg">
      {items.map((item) => <li key={item.id}>
        <button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-slate-700"
          onClick={() => {
            selected.current = String(item.id);
            setText(`${item.name} (#${item.id})`);
            setItems([]);
            onChange(selected.current);
          }}>{item.name} (#{item.id})</button>
      </li>)}
    </ul>}
    {searched && items.length === 0 && <p className="text-xs text-slate-400">No matching Forever items found.</p>}
    {error && <p role="alert" className="text-xs text-red-300">{error} You can enter an item ID instead.</p>}
    <p className="text-xs text-slate-500">Item searches are sent to Warcraft Forever.</p>
  </div>;
};
