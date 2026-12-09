import { useState } from 'react';
import { TimezoneSchema } from '@flocksync/shared-types';
import { useTimezone } from '../TimezoneContext';
import { deviceTimezone } from '../lib/timezone';
import { TimezoneSelect } from './TimezoneSelect';

export const TimezoneSettings = (): React.JSX.Element => {
  const { timezone, saveTimezone } = useTimezone();
  const [value, setValue] = useState(timezone);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (): Promise<void> => {
    const parsed = TimezoneSchema.safeParse(value);
    if (!parsed.success) { setMessage('Enter a valid time zone, such as America/Chicago.'); return; }
    setBusy(true); setMessage('');
    try { await saveTimezone(parsed.data); setMessage('Time zone saved for your account.'); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save time zone.'); }
    finally { setBusy(false); }
  };
  return <section className="space-y-2 rounded-xl border border-slate-800 p-4">
    <h2 className="font-semibold">Time zone</h2>
    <p className="text-sm text-slate-400">Your account uses {timezone}. Your device reports {deviceTimezone()}; no location permission is needed.</p>
    <label className="block text-sm">Account time zone
      <TimezoneSelect value={value} onChange={setValue}
        disabled={busy} className="ml-2 rounded border border-slate-700 bg-slate-950 px-2 py-1" />
    </label>
    <button type="button" disabled={busy} onClick={() => void save()} className="rounded border border-slate-700 px-3 py-1">Save time zone</button>
    {message && <p role="status" className="text-sm">{message}</p>}
  </section>;
};
