export const deviceTimezone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

export const formatTimestamp = (epoch: number, timezone: string): string =>
  new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: timezone })
    .format(new Date(epoch * 1000));

export const formatDate = (epoch: number, timezone: string): string =>
  new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: timezone }).format(new Date(epoch * 1000));

const formatter = (timezone: string): Intl.DateTimeFormat =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone, calendar: 'gregory', numberingSystem: 'latn', year: 'numeric',
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    second: '2-digit', hourCycle: 'h23',
  });

const formatInput = (epoch: number, format: Intl.DateTimeFormat): string => {
  const parts = format.formatToParts(new Date(epoch * 1000));
  const get = (kind: Intl.DateTimeFormatPartTypes): string => {
    const value = parts.find((part) => part.type === kind)?.value;
    if (!value) throw new Error('Unable to format the selected time zone.');
    return value;
  };
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}:${get('second')}`;
};

export const localDateTimeInput = (epoch: number, timezone: string): string => formatInput(epoch, formatter(timezone));

export const parseLocalDateTime = (input: string, timezone: string): number => {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/u.test(input)) throw new Error('Enter a valid date and time.');
  const normalized = input.length === 16 ? `${input}:00` : input;
  const nominal = Date.parse(`${normalized}Z`);
  if (!Number.isFinite(nominal) || new Date(nominal).toISOString().slice(0, 19) !== normalized) {
    throw new Error('Enter a valid date and time.');
  }
  const matches: number[] = [];
  const format = formatter(timezone);
  for (let timestamp = nominal - 86400000; timestamp <= nominal + 86400000; timestamp += 60000) {
    if (formatInput(timestamp / 1000, format) === normalized) matches.push(timestamp / 1000);
  }
  if (matches.length !== 1) {
    throw new Error(matches.length ? 'This time occurs twice during a clock change.' : 'This time does not exist in the selected time zone.');
  }
  const result = matches[0];
  if (result === undefined || result < 0) throw new Error('Enter a valid date and time.');
  return result;
};
