import type { Character, RaidTeam } from '@flocksync/shared-types';

type Plan = Pick<RaidTeam, 'assignments' | 'benchGuids'>;
type Person = Pick<Character, 'guid' | 'name' | 'realm'>;

export const HardReserveCharacterOptions = ({ roster, plan }: {
  roster: Person[]; plan: Plan | null | undefined;
}): React.JSX.Element => {
  const assigned = new Set([
    ...(plan?.assignments.map((slot) => slot.characterGuid) ?? []),
    ...(plan?.benchGuids ?? []),
  ]);
  const sorted = [...roster].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
    || a.realm.localeCompare(b.realm) || a.guid.localeCompare(b.guid));
  const raid = sorted.filter((person) => assigned.has(person.guid));
  const others = sorted.filter((person) => !assigned.has(person.guid));
  const options = (people: Person[]): React.JSX.Element[] => people.map((person) =>
    <option key={person.guid} value={person.guid}>{person.name} ({person.realm})</option>);
  return <>
    <option value="">Select a character</option>
    <optgroup label="Raid roster (including bench)">{options(raid)}</optgroup>
    {raid.length > 0 && others.length > 0 && <option disabled>--------------------</option>}
    <optgroup label="Other characters">{options(others)}</optgroup>
  </>;
};
