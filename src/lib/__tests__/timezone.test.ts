import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  isWithinWorkHours,
  formatInTimezone,
  findExactOverlaps,
  buildPrudentSuggestionMessage,
  snapMinutes,
  localDateTimeToUtcIso,
  clipSlotsToLocalDay,
  isRangeOutsideWorkHours,
  mergeUtcSlots,
  getDateKeyInTimezone,
  calculateRequiredAndOptionalOverlaps,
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

describe('vertical calendar drag helpers', () => {
  it('snaps minutes to 15 or 30 minute intervals', () => {
    assert.equal(snapMinutes(608, 15), 615);
    assert.equal(snapMinutes(607, 15), 600);
    assert.equal(snapMinutes(676, 30), 690);
    assert.equal(snapMinutes(674, 30), 660);
  });

  it('converts local wall-clock time to UTC accurately for Lima (UTC-5) and Santiago (UTC-3 in Dec)', () => {
    // 2026-12-29 11:00 Lima = 16:00 UTC; 19:00 Lima = 00:00 UTC (+1 day)
    assert.equal(localDateTimeToUtcIso('2026-12-29', 11 * 60, 'America/Lima'), '2026-12-29T16:00:00.000Z');
    assert.equal(localDateTimeToUtcIso('2026-12-29', 19 * 60, 'America/Lima'), '2026-12-30T00:00:00.000Z');
    // 2026-12-29 18:00 Santiago (UTC-3) = 21:00 UTC = 16:00 Lima
    assert.equal(localDateTimeToUtcIso('2026-12-29', 18 * 60, 'America/Santiago'), '2026-12-29T21:00:00.000Z');
    assert.equal(getDateKeyInTimezone('2026-12-30T00:00:00.000Z', 'America/Lima'), '2026-12-29');
  });

  it('clips cross-timezone UTC slots onto the viewer local day and computes exact overlap', () => {
    // Lima: 11:00-19:00 (16:00Z - 00:00Z next day)
    const peSlot = {
      startUtc: localDateTimeToUtcIso('2026-12-29', 11 * 60, 'America/Lima'),
      endUtc: localDateTimeToUtcIso('2026-12-29', 19 * 60, 'America/Lima'),
    };
    // Chile: 18:00-20:00 CL (21:00Z - 23:00Z = 16:00-18:00 Lima)
    const clSlot = {
      startUtc: localDateTimeToUtcIso('2026-12-29', 18 * 60, 'America/Santiago'),
      endUtc: localDateTimeToUtcIso('2026-12-29', 20 * 60, 'America/Santiago'),
    };

    const clippedClInLima = clipSlotsToLocalDay([clSlot], '2026-12-29', 'America/Lima');
    assert.equal(clippedClInLima.length, 1);
    assert.equal(clippedClInLima[0].startMin, 16 * 60);
    assert.equal(clippedClInLima[0].endMin, 18 * 60);

    const overlaps = findExactOverlaps([
      { userId: 'pe', slots: [peSlot] },
      { userId: 'cl', slots: [clSlot] },
    ]);
    assert.equal(overlaps.length, 1);
    const ovInLima = clipSlotsToLocalDay(overlaps, '2026-12-29', 'America/Lima');
    assert.equal(ovInLima[0].startMin, 16 * 60);
    assert.equal(ovInLima[0].endMin, 18 * 60);
  });

  it('flags out-of-work-hours ranges softly and merges contiguous/overlapping slots', () => {
    const inside = {
      startUtc: localDateTimeToUtcIso('2026-12-29', 9 * 60, 'America/Lima'),
      endUtc: localDateTimeToUtcIso('2026-12-29', 18 * 60, 'America/Lima'),
    };
    const late = {
      startUtc: localDateTimeToUtcIso('2026-12-29', 16 * 60, 'America/Lima'),
      endUtc: localDateTimeToUtcIso('2026-12-29', 20 * 60, 'America/Lima'),
    };
    assert.equal(isRangeOutsideWorkHours(inside.startUtc, inside.endUtc, 'America/Lima', '09:00', '18:00', [1, 2, 3, 4, 5]), false);
    assert.equal(isRangeOutsideWorkHours(late.startUtc, late.endUtc, 'America/Lima', '09:00', '18:00', [1, 2, 3, 4, 5]), true);

    const merged = mergeUtcSlots([late, inside]);
    assert.equal(merged.length, 1);
    assert.equal(merged[0].startUtc, inside.startUtc);
    assert.equal(merged[0].endUtc, late.endUtc);
  });

  it('requires all mandatory attendees to overlap and surfaces optional bonus windows', () => {
    // Missing required attendee -> no overlap yet
    const missing = calculateRequiredAndOptionalOverlaps([
      {
        userId: 'req-1',
        isRequired: true,
        slots: [{ startUtc: '2026-12-29T15:00:00.000Z', endUtc: '2026-12-29T19:00:00.000Z' }],
      },
      { userId: 'req-2', isRequired: true, slots: [] },
      {
        userId: 'opt-1',
        isRequired: false,
        slots: [{ startUtc: '2026-12-29T16:00:00.000Z', endUtc: '2026-12-29T18:00:00.000Z' }],
      },
    ]);
    assert.equal(missing.requiredOverlaps.length, 0);
    assert.deepEqual(missing.missingRequiredUserIds, ['req-2']);

    // Both required overlap 16:00-19:00Z; optional overlaps 17:00-18:00Z as bonus; opt-2 misses completely
    const matched = calculateRequiredAndOptionalOverlaps([
      {
        userId: 'req-1',
        isRequired: true,
        slots: [{ startUtc: '2026-12-29T15:00:00.000Z', endUtc: '2026-12-29T19:00:00.000Z' }],
      },
      {
        userId: 'req-2',
        isRequired: true,
        slots: [{ startUtc: '2026-12-29T16:00:00.000Z', endUtc: '2026-12-29T20:00:00.000Z' }],
      },
      {
        userId: 'opt-1',
        isRequired: false,
        slots: [{ startUtc: '2026-12-29T17:00:00.000Z', endUtc: '2026-12-29T18:00:00.000Z' }],
      },
      {
        userId: 'opt-2',
        isRequired: false,
        slots: [{ startUtc: '2026-12-29T12:00:00.000Z', endUtc: '2026-12-29T13:00:00.000Z' }],
      },
    ]);
    assert.deepEqual(matched.missingRequiredUserIds, []);
    assert.equal(matched.requiredOverlaps.length, 1);
    assert.equal(matched.requiredOverlaps[0].startUtc, '2026-12-29T16:00:00.000Z');
    assert.equal(matched.requiredOverlaps[0].endUtc, '2026-12-29T19:00:00.000Z');
    assert.deepEqual(matched.requiredOverlaps[0].matchedOptionalUserIds, ['opt-1']);
    assert.deepEqual(matched.requiredOverlaps[0].optionalBonusWindows, [
      {
        startUtc: '2026-12-29T17:00:00.000Z',
        endUtc: '2026-12-29T18:00:00.000Z',
        optionalUserIds: ['opt-1'],
      },
    ]);
  });
});
