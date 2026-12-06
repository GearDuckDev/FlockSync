import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LootAwardSchema } from '@flocksync/shared-types';
import { isReserveConsumed } from '../src/components/loot/lootAwardStatus';

test('only the awarded reserve revision is shown as consumed', () => {
  const award = LootAwardSchema.parse({
    id: 'award', sessionId: '00000000-0000-4000-8000-000000000001', snapshotRevision: 1,
    reservationId: '00000000-0000-4000-8000-000000000002', reservationRevision: 1,
    kind: 'SOFT', itemId: 42, recipientGuid: 'one', recipientName: 'One Person',
    controllerGuid: 'one', timestamp: 100,
  });
  assert.equal(isReserveConsumed([award], 'SOFT', award.reservationId, 1), true);
  assert.equal(isReserveConsumed([award], 'SOFT', award.reservationId, 2), false);
  assert.equal(isReserveConsumed([award], 'HARD', award.reservationId, 0), false);
});
