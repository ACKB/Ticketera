export interface TimeSlotUtc {
  startUtc: string;
  endUtc: string;
}

export interface ParticipantSlots {
  userId: string;
  slots: TimeSlotUtc[];
}

export interface OverlapSlot {
  startUtc: string;
  endUtc: string;
  participants: string[];
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((part) => Number.parseInt(part, 10));
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

/**
 * Non-blocking soft warning helper to check whether a UTC ISO timestamp
 * falls within a participant's configured working hours and work days.
 */
export function isWithinWorkHours(
  isoUtc: string,
  timezone: string,
  workStart: string,
  workEnd: string,
  workDays: number[],
): boolean {
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) {
    return false;
  }

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const weekdayStr = parts.find((p) => p.type === 'weekday')?.value ?? '';
  const hourStr = parts.find((p) => p.type === 'hour')?.value ?? '0';
  const minuteStr = parts.find((p) => p.type === 'minute')?.value ?? '0';

  const dayOfWeek = WEEKDAY_MAP[weekdayStr];
  if (dayOfWeek === undefined || !workDays.includes(dayOfWeek)) {
    return false;
  }

  const hour = Number.parseInt(hourStr, 10) % 24;
  const minute = Number.parseInt(minuteStr, 10);
  const currentMinutes = hour * 60 + minute;

  const startMinutes = parseTimeToMinutes(workStart);
  const endMinutes = parseTimeToMinutes(workEnd);

  return currentMinutes >= startMinutes && currentMinutes <= endMinutes;
}

/**
 * Formats a UTC ISO timestamp in the specified IANA timezone.
 */
export function formatInTimezone(
  isoUtc: string,
  timezone: string,
  locale = 'es-PE',
): string {
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) {
    return isoUtc;
  }

  return new Intl.DateTimeFormat(locale, {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZoneName: 'short',
  }).format(date);
}

/**
 * Finds exact overlapping UTC intervals shared by ALL participants.
 */
export function findExactOverlaps(participantSlots: ParticipantSlots[]): OverlapSlot[] {
  if (participantSlots.length === 0) {
    return [];
  }

  const allUserIds = participantSlots.map((p) => p.userId);

  let currentOverlaps: Array<{ startMs: number; endMs: number }> = participantSlots[0].slots
    .map((slot) => ({
      startMs: Date.parse(slot.startUtc),
      endMs: Date.parse(slot.endUtc),
    }))
    .filter((s) => Number.isFinite(s.startMs) && Number.isFinite(s.endMs) && s.endMs > s.startMs);

  for (let i = 1; i < participantSlots.length; i += 1) {
    const nextSlots = participantSlots[i].slots
      .map((slot) => ({
        startMs: Date.parse(slot.startUtc),
        endMs: Date.parse(slot.endUtc),
      }))
      .filter((s) => Number.isFinite(s.startMs) && Number.isFinite(s.endMs) && s.endMs > s.startMs);

    const intersected: Array<{ startMs: number; endMs: number }> = [];
    for (const a of currentOverlaps) {
      for (const b of nextSlots) {
        const startMs = Math.max(a.startMs, b.startMs);
        const endMs = Math.min(a.endMs, b.endMs);
        if (endMs > startMs) {
          intersected.push({ startMs, endMs });
        }
      }
    }

    currentOverlaps = intersected;
    if (currentOverlaps.length === 0) {
      return [];
    }
  }

  // Sort and merge contiguous/overlapping windows
  currentOverlaps.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  const merged: Array<{ startMs: number; endMs: number }> = [];
  for (const window of currentOverlaps) {
    const last = merged[merged.length - 1];
    if (last && window.startMs <= last.endMs) {
      last.endMs = Math.max(last.endMs, window.endMs);
    } else {
      merged.push({ ...window });
    }
  }

  return merged.map((w) => ({
    startUtc: new Date(w.startMs).toISOString(),
    endUtc: new Date(w.endMs).toISOString(),
    participants: [...allUserIds],
  }));
}

/**
 * Generates a polite, prudent suggestion message based on available overlaps.
 */
export function buildPrudentSuggestionMessage(overlaps: TimeSlotUtc[]): string {
  if (overlaps.length === 0) {
    return 'No exact overlapping slots were found across all participants. Please consider proposing an alternative time window or checking if a soft out-of-hours exception is acceptable.';
  }

  if (overlaps.length === 1) {
    const start = overlaps[0].startUtc;
    const end = overlaps[0].endUtc;
    return `We found 1 shared availability window: ${start} to ${end}. Please confirm if this slot works for everyone.`;
  }

  const first = overlaps[0];
  return `We found ${overlaps.length} shared availability windows. The earliest option is ${first.startUtc} to ${first.endUtc}. Please select the most convenient time for all participants.`;
}

export function formatMinutesHHMM(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function snapMinutes(minutes: number, step: 15 | 30 = 30): number {
  return Math.round(minutes / step) * step;
}

/**
 * Returns YYYY-MM-DD for a UTC ISO timestamp in the given IANA timezone.
 */
export function getDateKeyInTimezone(isoUtc: string, timezone: string): string {
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

/**
 * Returns local minutes from midnight (0..1439) for a UTC ISO timestamp in the given timezone.
 */
export function getMinutesInTimezone(isoUtc: string, timezone: string): number {
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) return 0;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const h = Number.parseInt(parts.find((p) => p.type === 'hour')?.value ?? '0', 10) % 24;
  const m = Number.parseInt(parts.find((p) => p.type === 'minute')?.value ?? '0', 10);
  return h * 60 + m;
}

function getTimezoneOffsetMs(utcMs: number, timezone: string): number {
  const date = new Date(utcMs);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const y = Number.parseInt(parts.find((p) => p.type === 'year')?.value ?? '1970', 10);
  const m = Number.parseInt(parts.find((p) => p.type === 'month')?.value ?? '1', 10);
  const d = Number.parseInt(parts.find((p) => p.type === 'day')?.value ?? '1', 10);
  const h = Number.parseInt(parts.find((p) => p.type === 'hour')?.value ?? '0', 10) % 24;
  const min = Number.parseInt(parts.find((p) => p.type === 'minute')?.value ?? '0', 10);
  const s = Number.parseInt(parts.find((p) => p.type === 'second')?.value ?? '0', 10);
  const asUtcMs = Date.UTC(y, m - 1, d, h, min, s);
  return asUtcMs - utcMs;
}

/**
 * Converts a local wall-clock dateKey ('YYYY-MM-DD') + minutesFromMidnight (0..1440)
 * in the specified IANA timezone to a UTC ISO string (DST-safe two-pass adjustment).
 */
export function localDateTimeToUtcIso(
  dateKey: string,
  minutesFromMidnight: number,
  timezone: string
): string {
  const [y, m, d] = dateKey.split('-').map((n) => Number.parseInt(n, 10));
  const safeMin = Math.max(0, Math.min(24 * 60, Math.round(minutesFromMidnight)));
  const guessUtcMs = Date.UTC(y, (m || 1) - 1, d || 1, 0, safeMin, 0);
  const offset1 = getTimezoneOffsetMs(guessUtcMs, timezone);
  const candidate = guessUtcMs - offset1;
  const offset2 = getTimezoneOffsetMs(candidate, timezone);
  return new Date(guessUtcMs - offset2).toISOString();
}

export function getDayOfWeekFromDateKey(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map((n) => Number.parseInt(n, 10));
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0)).getUTCDay();
}

export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map((n) => Number.parseInt(n, 10));
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays, 12, 0, 0));
  return dt.toISOString().slice(0, 10);
}

export interface DayOption {
  dateKey: string;
  weekdayShort: string;
  dayNum: string;
  monthShort: string;
  isToday: boolean;
}

export function getUpcomingDayKeys(
  timezone: string,
  count = 7,
  anchorDateKey?: string,
  locale = 'es-PE'
): DayOption[] {
  const todayKey = getDateKeyInTimezone(new Date().toISOString(), timezone);
  const startKey = anchorDateKey || todayKey;
  const result: DayOption[] = [];

  for (let i = 0; i < count; i += 1) {
    const dateKey = addDaysToDateKey(startKey, i);
    const noonUtc = localDateTimeToUtcIso(dateKey, 12 * 60, timezone);
    const dt = new Date(noonUtc);
    const weekdayShort = new Intl.DateTimeFormat(locale, {
      timeZone: timezone,
      weekday: 'short',
    })
      .format(dt)
      .replace('.', '');
    const monthShort = new Intl.DateTimeFormat(locale, {
      timeZone: timezone,
      month: 'short',
    })
      .format(dt)
      .replace('.', '');
    result.push({
      dateKey,
      weekdayShort,
      dayNum: dateKey.slice(8, 10),
      monthShort,
      isToday: dateKey === todayKey,
    });
  }
  return result;
}

export function parseWorkTimeMinutes(hhmm: string | null | undefined, fallback: number): number {
  if (!hhmm) return fallback;
  const parsed = parseTimeToMinutes(hhmm.slice(0, 5));
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Returns true if any part of a UTC [startUtc, endUtc) range falls outside
 * the user's personal working hours or working days (non-blocking soft warning).
 */
export function isRangeOutsideWorkHours(
  startUtc: string,
  endUtc: string,
  timezone: string,
  workStart: string,
  workEnd: string,
  workDays: number[]
): boolean {
  const startMs = Date.parse(startUtc);
  const endMs = Date.parse(endUtc);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return false;
  }
  // Check start and 1ms before end (so ending exactly at 18:00 stays within 09:00-18:00)
  const startOk = isWithinWorkHours(startUtc, timezone, workStart, workEnd, workDays);
  const endOk = isWithinWorkHours(
    new Date(Math.max(startMs, endMs - 1000)).toISOString(),
    timezone,
    workStart,
    workEnd,
    workDays
  );
  if (!startOk || !endOk) return true;
  // Also check if crossing day boundaries
  return getDateKeyInTimezone(startUtc, timezone) !== getDateKeyInTimezone(new Date(endMs - 1000).toISOString(), timezone);
}

export interface DayClippedSegment {
  startMin: number;
  endMin: number;
  startUtc: string;
  endUtc: string;
}

/**
 * Clips a list of UTC availability slots onto a single local day (dateKey) in timezone.
 * Cross-timezone blocks appear accurately at the viewer's local wall-clock minutes.
 */
export function clipSlotsToLocalDay(
  slots: TimeSlotUtc[],
  dateKey: string,
  timezone: string
): DayClippedSegment[] {
  const dayStartMs = Date.parse(localDateTimeToUtcIso(dateKey, 0, timezone));
  const dayEndMs = Date.parse(localDateTimeToUtcIso(addDaysToDateKey(dateKey, 1), 0, timezone));
  const out: DayClippedSegment[] = [];

  for (const s of slots) {
    const startMs = Date.parse(s.startUtc);
    const endMs = Date.parse(s.endUtc);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) continue;
    const clipStart = Math.max(startMs, dayStartMs);
    const clipEnd = Math.min(endMs, dayEndMs);
    if (clipEnd <= clipStart) continue;

    const startMin = Math.round((clipStart - dayStartMs) / 60_000);
    const endMin = Math.round((clipEnd - dayStartMs) / 60_000);
    out.push({
      startMin: Math.max(0, startMin),
      endMin: Math.min(24 * 60, endMin),
      startUtc: s.startUtc,
      endUtc: s.endUtc,
    });
  }

  return out.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
}

/**
 * Merges overlapping or contiguous UTC intervals.
 */
export function mergeUtcSlots(slots: TimeSlotUtc[]): TimeSlotUtc[] {
  const parsed = slots
    .map((s) => ({ startMs: Date.parse(s.startUtc), endMs: Date.parse(s.endUtc) }))
    .filter((s) => Number.isFinite(s.startMs) && Number.isFinite(s.endMs) && s.endMs > s.startMs)
    .sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);

  const merged: Array<{ startMs: number; endMs: number }> = [];
  for (const w of parsed) {
    const last = merged[merged.length - 1];
    if (last && w.startMs <= last.endMs) {
      last.endMs = Math.max(last.endMs, w.endMs);
    } else {
      merged.push({ ...w });
    }
  }
  return merged.map((w) => ({
    startUtc: new Date(w.startMs).toISOString(),
    endUtc: new Date(w.endMs).toISOString(),
  }));
}

export function formatSlotTimeInTimezone(
  startUtc: string,
  endUtc: string,
  timezone: string,
  locale = 'es-PE'
): string {
  const fmt = new Intl.DateTimeFormat(locale, {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${fmt.format(new Date(startUtc))}–${fmt.format(new Date(endUtc))}`;
}

export interface AttendeeAvailability extends ParticipantSlots {
  isRequired: boolean;
}

export interface OptionalBonusWindow extends TimeSlotUtc {
  optionalUserIds: string[];
}

export interface DetailedOverlapSlot extends TimeSlotUtc {
  requiredUserIds: string[];
  matchedOptionalUserIds: string[];
  optionalBonusWindows: OptionalBonusWindow[];
}

export interface MeetingOverlapResult {
  requiredOverlaps: DetailedOverlapSlot[];
  missingRequiredUserIds: string[];
  requiredUserIds: string[];
  optionalUserIds: string[];
}

/**
 * Computes exact UTC intersections requiring ALL `isRequired: true` attendees to overlap.
 * If any required attendee has no availability blocks yet, `requiredOverlaps` is empty
 * and `missingRequiredUserIds` lists who still needs to respond.
 * Optional attendees overlapping inside each required window are surfaced as bonus info.
 */
export function calculateRequiredAndOptionalOverlaps(
  attendees: AttendeeAvailability[]
): MeetingOverlapResult {
  const required = attendees.filter((a) => a.isRequired);
  const optional = attendees.filter((a) => !a.isRequired);

  const requiredUserIds = required.map((r) => r.userId);
  const optionalUserIds = optional.map((o) => o.userId);
  const missingRequiredUserIds = required
    .filter((r) => r.slots.length === 0)
    .map((r) => r.userId);

  if (required.length === 0 || missingRequiredUserIds.length > 0) {
    return {
      requiredOverlaps: [],
      missingRequiredUserIds,
      requiredUserIds,
      optionalUserIds,
    };
  }

  const baseOverlaps = findExactOverlaps(
    required.map((r) => ({ userId: r.userId, slots: r.slots }))
  );

  const requiredOverlaps: DetailedOverlapSlot[] = baseOverlaps.map((win) => {
    const winStart = Date.parse(win.startUtc);
    const winEnd = Date.parse(win.endUtc);
    const matchedOptionalUserIds: string[] = [];
    const optionalBonusWindows: OptionalBonusWindow[] = [];

    for (const opt of optional) {
      const clipped = opt.slots
        .map((s) => ({
          startMs: Math.max(winStart, Date.parse(s.startUtc)),
          endMs: Math.min(winEnd, Date.parse(s.endUtc)),
        }))
        .filter((s) => Number.isFinite(s.startMs) && Number.isFinite(s.endMs) && s.endMs > s.startMs);

      if (clipped.length === 0) continue;
      matchedOptionalUserIds.push(opt.userId);

      const mergedOpt = mergeUtcSlots(
        clipped.map((s) => ({
          startUtc: new Date(s.startMs).toISOString(),
          endUtc: new Date(s.endMs).toISOString(),
        }))
      );
      for (const m of mergedOpt) {
        optionalBonusWindows.push({
          startUtc: m.startUtc,
          endUtc: m.endUtc,
          optionalUserIds: [opt.userId],
        });
      }
    }

    return {
      startUtc: win.startUtc,
      endUtc: win.endUtc,
      requiredUserIds: [...requiredUserIds],
      matchedOptionalUserIds,
      optionalBonusWindows,
    };
  });

  return {
    requiredOverlaps,
    missingRequiredUserIds: [],
    requiredUserIds,
    optionalUserIds,
  };
}
