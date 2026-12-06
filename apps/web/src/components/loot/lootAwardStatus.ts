import type { LootAward } from '@flocksync/shared-types';

export const isReserveConsumed = (
  awards: LootAward[], kind: LootAward['kind'], reservationId: string, revision: number,
): boolean => awards.some((award) => award.kind === kind && award.reservationId === reservationId
  && award.reservationRevision === revision);
