import type { Character } from '@flocksync/shared-types';

export const AddonVersionBadge = ({ character }: { character: Character }): React.JSX.Element => (
  <span
    className="shrink-0 text-xs font-normal text-slate-400"
    title="Last reported main addon version; it may not be current."
  >
    Addon: {character.addonVersion ? `v${character.addonVersion.version}` : 'unknown'}
  </span>
);
