import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { SetTimezoneSchema, TimezonePreferenceSchema } from '@flocksync/shared-types';
import { useAuth } from './AuthContext';
import { request } from './lib/api';
import { deviceTimezone } from './lib/timezone';

interface TimezoneState {
  timezone: string;
  saveTimezone: (value: string) => Promise<void>;
}
const Context = createContext<TimezoneState | null>(null);

export const TimezoneProvider = ({ children }: { children: React.ReactNode }): React.JSX.Element => {
  const { token } = useAuth();
  const [timezone, setTimezone] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!token) return;
    let active = true;
    setError('');
    void (async () => {
      let state = TimezonePreferenceSchema.parse(await request('/settings/timezone', {}, token));
      if (state.timezone === null) {
        const timezone = SetTimezoneSchema.parse({ timezone: deviceTimezone() }).timezone;
        state = TimezonePreferenceSchema.parse(await request('/settings/timezone/initialize', {
          method: 'POST', body: JSON.stringify({ timezone })
        }, token));
      }
      if (!state.timezone) throw new Error('The server did not save a time zone.');
      if (active) setTimezone(state.timezone);
    })().catch((issue: unknown) => {
      if (active) setError(issue instanceof Error ? issue.message : 'Unable to load time zone.');
    });
    return () => { active = false; };
  }, [token, attempt]);
  const saveTimezone = useCallback(async (value: string): Promise<void> => {
    if (!token) throw new Error('Sign in before saving your time zone.');
    const body = SetTimezoneSchema.parse({ timezone: value });
    const result = TimezonePreferenceSchema.parse(await request('/settings/timezone', {
      method: 'PUT', body: JSON.stringify(body)
    }, token));
    if (!result.timezone) throw new Error('The server did not save a time zone.');
    setTimezone(result.timezone);
  }, [token]);
  const state = useMemo(() => timezone ? { timezone, saveTimezone } : null, [timezone, saveTimezone]);
  if (!state) return <div className="p-6" role="status">
    {error ? <>Time zone settings unavailable: {error} <button type="button" onClick={() => setAttempt((n) => n + 1)}>Retry</button></> : 'Loading time zone…'}
  </div>;
  return <Context.Provider value={state}>{children}</Context.Provider>;
};

export const useTimezone = (): TimezoneState => {
  const context = useContext(Context);
  if (!context) throw new Error('TimezoneProvider is required.');
  return context;
};
