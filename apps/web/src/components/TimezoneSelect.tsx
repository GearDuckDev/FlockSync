export const TimezoneSelect = ({ value, onChange, disabled, className }: {
  value: string; onChange: (value: string) => void; disabled?: boolean; className?: string;
}): React.JSX.Element => {
  const zones = [...new Set([value, 'UTC', ...Intl.supportedValuesOf('timeZone')])].sort();
  return <select value={value} onChange={(event) => onChange(event.target.value)}
    disabled={disabled} className={className}>
    {zones.map((zone) => <option key={zone} value={zone}>{zone}</option>)}
  </select>;
};
