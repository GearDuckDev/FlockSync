import { useTimezone } from '../TimezoneContext';
import { formatDate, formatTimestamp } from '../lib/timezone';

export const Timestamp = ({ epoch, dateOnly = false }: { epoch: number; dateOnly?: boolean }): React.JSX.Element => {
  const { timezone } = useTimezone();
  return <time dateTime={new Date(epoch * 1000).toISOString()} title={timezone}>
    {dateOnly ? formatDate(epoch, timezone) : formatTimestamp(epoch, timezone)}
  </time>;
};
