import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  isWithinWorkHours,
  formatInTimezone,
  findExactOverlaps,
  buildPrudentSuggestionMessage,
} from '../timezone.ts';

describe('isWithinWorkHours', () => {
  it('checks Peru (America/Lima, UTC-5) within 09:00-17:00 Mon-Fri', () => {
    // 2026-12-23 is a Wednesday. 15:00 UTC = 10:00 Lima (within 09:00-17:00)
    assert.equal(
      isWithinWorkHours('2026-12-23T15:00:00.000Z', 'America/Lima', '09:00', '17:00', [1, 2, 3, 4, 5]),
      true,
    );
    // 23:00 UTC = 18:00 Lima (outside 09:00-17:00)
    assert.equal(
      isWithinWorkHours('2026-12-23T23:00:00.000Z', 'America/Lima', '09:00', '17:00', [1, 2, 3, 4, 5]),
      false,
    );
    // 2026-12-26 is Saturday
    assert.equal(
      isWithinWorkHours('2026-12-26T15:00:00.000Z', 'America/Lima', '09:00', '17:00', [1, 2, 3, 4, 5]),
      false,
    );
  });

  it('checks Chile (America/Santiago, UTC-3 in December) within 09:00-17:00', () => {
    // 19:00 UTC = 16:00 Santiago (within 09:00-17:00)
    assert.equal(
      isWithinWorkHours('2026-12-23T19:00:00.000Z', 'America/Santiago', '09:00', '17:00', [1, 2, 3, 4, 5]),
      true,
    );
    // 21:00 UTC = 18:00 Santiago (outside 09:00-17:00)
    assert.equal(
      isWithinWorkHours('2026-12-23T21:00:00.000Z', 'America/Santiago', '09:00', '17:00', [1, 2, 3, 4, 5]),
      false,
    );
  });
});

describe('formatInTimezone', () => {
  it('formats UTC timestamp into target timezone string', () => {
    const formatted = formatInTimezone('2026-12-23T15:00:00.000Z', 'America/Lima', 'en-US');
    assert.match(formatted, /10:00/);
  });
});

describe('findExactOverlaps', () => {
  it('finds exact overlapping window between Peru and Chile participants', () => {
    const overlaps = findExactOverlaps([
      {
        userId: 'user-pe',
        slots: [
          { startUtc: '2026-12-23T14:00:00.000Z', endUtc: '2026-12-23T17:00:00.000Z' },
        ],
      },
      {
        userId: 'user-cl',
        slots: [
          { startUtc: '2026-12-23T15:30:00.000Z', endUtc: '2026-12-23T19:00:00.000Z' },
        ],
      },
    ]);

    assert.equal(overlaps.length, 1);
    assert.equal(overlaps[0].startUtc, '2026-12-23T15:30:00.000Z');
    assert.equal(overlaps[0].endUtc, '2026-12-23T17:00:00.000Z');
    assert.deepEqual(overlaps[0].participants, ['user-pe', 'user-cl']);
  });

  it('returns empty array when no overlap exists', () => {
    const overlaps = findExactOverlaps([
      {
        userId: 'user-pe',
        slots: [{ startUtc: '2026-12-23T14:00:00.000Z', endUtc: '2026-12-23T15:00:00.000Z' }],
      },
      {
        userId: 'user-cl',
        slots: [{ startUtc: '2026-12-23T16:00:00.000Z', endUtc: '2026-12-23T17:00:00.000Z' }],
      },
    ]);

    assert.equal(overlaps.length, 0);
    assert.match(buildPrudentSuggestionMessage(overlaps), /No exact overlapping slots/i);
  });
});
