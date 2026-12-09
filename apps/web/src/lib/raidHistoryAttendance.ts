import type { AttendanceRecord, RaidHistory } from '@flocksync/shared-types';
import type { Human } from './humans';
import { summarizeAttendance } from './attendance';

export const summarizeVerifiedRaidHistory = (
  humans: Human[], runs: RaidHistory[], nowSec: number
) => {
  const records = runs.filter((run) => run.contents.status === 'VERIFIED').map((run): AttendanceRecord => ({
    id: run.id,
    instanceName: run.kind === 'MANUAL' ? run.instanceName : run.schedule.instanceName,
    timestamp: run.scheduledAt ?? run.startedAt ?? 0,
    rosterGuids: [...run.contents.rosterGuids, ...run.contents.benchGuids],
    benchGuids: run.contents.benchGuids,
  }));
  return summarizeAttendance(humans, records, nowSec);
};
