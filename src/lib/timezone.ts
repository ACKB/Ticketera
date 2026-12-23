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
