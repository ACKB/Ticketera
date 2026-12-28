'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  AlertTriangle,
  CheckCircle2,
  X,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { authFetch, type ClientUserProfile } from '@/lib/auth-client';
import {
  addDaysToDateKey,
  calculateRequiredAndOptionalOverlaps,
  clipSlotsToLocalDay,
  formatMinutesHHMM,
  formatSlotTimeInTimezone,
  getDateKeyInTimezone,
  getDayOfWeekFromDateKey,
  getUpcomingDayKeys,
  isRangeOutsideWorkHours,
  localDateTimeToUtcIso,
  mergeUtcSlots,
  parseWorkTimeMinutes,
  snapMinutes,
  type TimeSlotUtc,
} from '@/lib/timezone';

export interface SchedulerParticipant {
  userId: string;
  label: string;
  fullName: string;
  role: string;
  timezone: string;
  workStartTime: string;
  workEndTime: string;
  workDays: number[];
  color: string;
  isRequired: boolean;
  slots: TimeSlotUtc[];
}

interface DragState {
  mode: 'create' | 'resize-top' | 'resize-bottom';
  pointerId: number;
  startMin: number;
  endMin: number;
  anchorMin: number;
  origIndex?: number;
  origStartUtc?: string;
  origEndUtc?: string;
}

const SNAP_STEP = 15 as const;
const START_HOUR = 7;
const END_HOUR = 22;
const START_MIN = START_HOUR * 60;
const END_MIN = END_HOUR * 60;
const TOTAL_MINUTES = END_MIN - START_MIN;
const PX_PER_HOUR = 56;
const GRID_HEIGHT = (END_HOUR - START_HOUR) * PX_PER_HOUR;

function shortTzLabel(tz: string): string {
  const parts = tz.split('/');
  return (parts[parts.length - 1] || tz).replace(/_/g, ' ');
}

function shortFirstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] || fullName;
}

export function ReunionScheduler({
  ticketId,
  messageId,
  currentUser,
  onClose,
  onSaved,
  embedded = false,
}: {
  ticketId: string;
  messageId: string | null;
  currentUser: ClientUserProfile | null;
  onClose?: () => void;
  onSaved?: (summary: { overlapCount: number; firstOverlapLabel?: string }) => void;
  embedded?: boolean;
}) {
  const localTimezone =
    currentUser?.timezone ||
    (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'America/Lima') ||
    'America/Lima';
  const workStartTime = currentUser?.workStartTime || '09:00';
  const workEndTime = currentUser?.workEndTime || '18:00';
  const workDays = useMemo(
    () => (currentUser?.workDays?.length ? currentUser.workDays : [1, 2, 3, 4, 5]),
    [currentUser?.workDays]
  );

  const todayKey = useMemo(
    () => getDateKeyInTimezone(new Date().toISOString(), localTimezone),
    [localTimezone]
  );

  const [weekAnchor, setWeekAnchor] = useState(todayKey);
  const [selectedDateKey, setSelectedDateKey] = useState(todayKey);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [togglingReqId, setTogglingReqId] = useState<string | null>(null);
  const [schedulingOverlap, setSchedulingOverlap] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [resolvedMessageId, setResolvedMessageId] = useState<string | null>(messageId);
  const [canEditOwnSlots, setCanEditOwnSlots] = useState(false);
  const [participants, setParticipants] = useState<SchedulerParticipant[]>([]);
  const [mySlots, setMySlots] = useState<TimeSlotUtc[]>([]);
  const [dirty, setDirty] = useState(false);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [highlightUserId, setHighlightUserId] = useState<string | null>(null);

  const myColumnRef = useRef<HTMLDivElement | null>(null);

  const loadAvailability = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ ticketId });
      if (messageId) params.set('messageId', messageId);
      const res = await authFetch(`/api/meetings/availability?${params.toString()}`);
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setNotice({
          kind: 'err',
          text: data?.error || 'No se pudo cargar la disponibilidad.',
        });
        return;
      }

      setResolvedMessageId(data.messageId ?? messageId);
      setCanEditOwnSlots(Boolean(data.canEditOwnSlots));
      const loadedParticipants: SchedulerParticipant[] = data.participants ?? [];
      setParticipants(loadedParticipants);

      const me = currentUser
        ? loadedParticipants.find((p) => p.userId === currentUser.id)
        : undefined;
      setMySlots(me?.slots ?? []);
      setDirty(false);
    } finally {
      setLoading(false);
    }
  }, [ticketId, messageId, currentUser]);

  useEffect(() => {
    loadAvailability();
  }, [loadAvailability]);

  const dayOptions = useMemo(
    () => getUpcomingDayKeys(localTimezone, 7, weekAnchor),
    [localTimezone, weekAnchor]
  );

  // Solo los participantes reales del ticket/chat (con los cambios locales del viewer si está incluido)
  const effectiveParticipants = useMemo(
    () =>
      participants.map((p) =>
        canEditOwnSlots && p.userId === currentUser?.id ? { ...p, slots: mySlots } : p
      ),
    [participants, canEditOwnSlots, currentUser?.id, mySlots]
  );

  const meParticipant = useMemo(
    () =>
      canEditOwnSlots && currentUser
        ? effectiveParticipants.find((p) => p.userId === currentUser.id) ?? null
        : null,
    [effectiveParticipants, canEditOwnSlots, currentUser]
  );

  const otherParticipants = useMemo(
    () =>
      canEditOwnSlots && currentUser
        ? effectiveParticipants.filter((p) => p.userId !== currentUser.id)
        : effectiveParticipants,
    [effectiveParticipants, canEditOwnSlots, currentUser]
  );

  const overlapResult = useMemo(
    () =>
      calculateRequiredAndOptionalOverlaps(
        effectiveParticipants.map((p) => ({
          userId: p.userId,
          isRequired: p.isRequired,
          slots: p.slots,
        }))
      ),
    [effectiveParticipants]
  );

  const liveOverlaps = overlapResult.requiredOverlaps;

  const missingRequiredNames = useMemo(
    () =>
      overlapResult.missingRequiredUserIds
        .map((id) => effectiveParticipants.find((p) => p.userId === id)?.fullName)
        .filter((n): n is string => Boolean(n)),
    [overlapResult.missingRequiredUserIds, effectiveParticipants]
  );

  const myDaySegments = useMemo(
    () => clipSlotsToLocalDay(mySlots, selectedDateKey, localTimezone),
    [mySlots, selectedDateKey, localTimezone]
  );

  const dayOverlaps = useMemo(() => {
    const out: Array<{
      startMin: number;
      endMin: number;
      startUtc: string;
      endUtc: string;
      optionalNames: string[];
    }> = [];
    for (const ov of liveOverlaps) {
      const clipped = clipSlotsToLocalDay([ov], selectedDateKey, localTimezone);
      const optNames = ov.matchedOptionalUserIds
        .map((id) => {
          const p = effectiveParticipants.find((x) => x.userId === id);
          return p ? shortFirstName(p.fullName) : '';
        })
        .filter(Boolean);
      for (const c of clipped) {
        out.push({ ...c, optionalNames: optNames });
      }
    }
    return out;
  }, [liveOverlaps, selectedDateKey, localTimezone, effectiveParticipants]);

  const hasOutOfHoursBlocks = useMemo(
    () =>
      canEditOwnSlots &&
      mySlots.some((s) =>
        isRangeOutsideWorkHours(
          s.startUtc,
          s.endUtc,
          localTimezone,
          workStartTime,
          workEndTime,
          workDays
        )
      ),
    [canEditOwnSlots, mySlots, localTimezone, workStartTime, workEndTime, workDays]
  );

  const dayWorkWindow = useMemo(() => {
    const dow = getDayOfWeekFromDateKey(selectedDateKey);
    if (!workDays.includes(dow)) return null;
    return {
      startMin: Math.max(START_MIN, parseWorkTimeMinutes(workStartTime, 9 * 60)),
      endMin: Math.min(END_MIN, parseWorkTimeMinutes(workEndTime, 18 * 60)),
    };
  }, [selectedDateKey, workDays, workStartTime, workEndTime]);

  const clientYToSnappedMin = (clientY: number): number => {
    const el = myColumnRef.current;
    if (!el) return START_MIN;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    const rawMin = START_MIN + ratio * TOTAL_MINUTES;
    return Math.max(START_MIN, Math.min(END_MIN, snapMinutes(rawMin, SNAP_STEP)));
  };

  const minuteToPct = (min: number): number =>
    ((Math.max(START_MIN, Math.min(END_MIN, min)) - START_MIN) / TOTAL_MINUTES) * 100;

  const commitLocalBlock = (
    startMin: number,
    endMin: number,
    excludeUtc?: { startUtc: string; endUtc: string }
  ) => {
    const sMin = Math.max(START_MIN, Math.min(END_MIN - SNAP_STEP, Math.min(startMin, endMin)));
    const eMin = Math.min(END_MIN, Math.max(sMin + SNAP_STEP, Math.max(startMin, endMin)));
    const newUtc: TimeSlotUtc = {
      startUtc: localDateTimeToUtcIso(selectedDateKey, sMin, localTimezone),
      endUtc: localDateTimeToUtcIso(selectedDateKey, eMin, localTimezone),
    };
    setMySlots((prev) => {
      const filtered = excludeUtc
        ? prev.filter(
            (s) => !(s.startUtc === excludeUtc.startUtc && s.endUtc === excludeUtc.endUtc)
          )
        : prev;
      return mergeUtcSlots([...filtered, newUtc]);
    });
    setDirty(true);
    setNotice(null);
  };

  const deleteBlock = (startUtc: string, endUtc: string) => {
    setMySlots((prev) => prev.filter((s) => !(s.startUtc === startUtc && s.endUtc === endUtc)));
    setDirty(true);
    setNotice(null);
  };

  const handleGridPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canEditOwnSlots) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const snapped = clientYToSnappedMin(e.clientY);
    const clampedStart = Math.min(snapped, END_MIN - SNAP_STEP);
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({
      mode: 'create',
      pointerId: e.pointerId,
      anchorMin: clampedStart,
      startMin: clampedStart,
      endMin: Math.min(END_MIN, clampedStart + 30),
    });
  };

  const handleResizeStart = (
    e: React.PointerEvent<HTMLDivElement>,
    mode: 'resize-top' | 'resize-bottom',
    seg: { startMin: number; endMin: number; startUtc: string; endUtc: string },
    index: number
  ) => {
    e.stopPropagation();
    myColumnRef.current?.setPointerCapture(e.pointerId);
    setDrag({
      mode,
      pointerId: e.pointerId,
      anchorMin: mode === 'resize-top' ? seg.endMin : seg.startMin,
      startMin: seg.startMin,
      endMin: seg.endMin,
      origIndex: index,
      origStartUtc: seg.startUtc,
      origEndUtc: seg.endUtc,
    });
  };

  const handleGridPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag || drag.pointerId !== e.pointerId) return;
    const min = clientYToSnappedMin(e.clientY);

    if (drag.mode === 'create') {
      const a = drag.anchorMin;
      const startMin = Math.min(a, min);
      const endMin = Math.max(a, min);
      setDrag((prev) =>
        prev
          ? {
              ...prev,
              startMin,
              endMin:
                endMin === startMin ? Math.min(END_MIN, startMin + SNAP_STEP) : endMin,
            }
          : null
      );
      return;
    }

    if (drag.mode === 'resize-top') {
      const nextStart = Math.min(min, drag.anchorMin - SNAP_STEP);
      setDrag((prev) => (prev ? { ...prev, startMin: Math.max(START_MIN, nextStart) } : null));
      return;
    }

    const nextEnd = Math.max(min, drag.anchorMin + SNAP_STEP);
    setDrag((prev) => (prev ? { ...prev, endMin: Math.min(END_MIN, nextEnd) } : null));
  };

  const handleGridPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag || drag.pointerId !== e.pointerId) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }

    if (drag.mode === 'create') {
      const dur = drag.endMin - drag.startMin;
      const finalEnd = dur < SNAP_STEP ? Math.min(END_MIN, drag.startMin + 60) : drag.endMin;
      commitLocalBlock(drag.startMin, finalEnd);
    } else if (drag.origStartUtc && drag.origEndUtc) {
      commitLocalBlock(drag.startMin, drag.endMin, {
        startUtc: drag.origStartUtc,
        endUtc: drag.origEndUtc,
      });
    }
    setDrag(null);
  };

  const handleToggleRequired = async (userId: string) => {
    const target = participants.find((p) => p.userId === userId);
    if (!target) return;
    const nextRequiredIds = participants
      .filter((p) => (p.userId === userId ? !p.isRequired : p.isRequired))
      .map((p) => p.userId);

    if (nextRequiredIds.length === 0) {
      setNotice({
        kind: 'err',
        text: 'Debe haber al menos 1 asistente obligatorio.',
      });
      return;
    }

    if (!resolvedMessageId) {
      setParticipants((prev) =>
        prev.map((p) => ({ ...p, isRequired: nextRequiredIds.includes(p.userId) }))
      );
      return;
    }

    setTogglingReqId(userId);
    setNotice(null);
    try {
      const res = await authFetch('/api/meetings/availability', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ticketId,
          messageId: resolvedMessageId,
          requiredUserIds: nextRequiredIds,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setNotice({
          kind: 'err',
          text: data?.error || 'No se pudo actualizar los asistentes obligatorios.',
        });
        return;
      }
      setParticipants(data.participants ?? []);
    } finally {
      setTogglingReqId(null);
    }
  };

  const handleScheduleOverlap = async () => {
    if (liveOverlaps.length === 0 || schedulingOverlap) return;
    const slot = liveOverlaps[0];
    setSchedulingOverlap(true);
    setNotice(null);
    try {
      const googleAccessToken =
        typeof window !== 'undefined'
          ? sessionStorage.getItem('ticketera_google_provider_token')?.trim() || undefined
          : undefined;
      const res = await authFetch('/api/ms-graph/meetings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ticketId,
          subject: `Reunión de soporte (${shortTzLabel(localTimezone)})`,
          startUtc: slot.startUtc,
          endUtc: slot.endUtc,
          googleAccessToken,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !data?.meeting) {
        setNotice({
          kind: 'err',
          text: data?.error || 'No se pudo agendar la reunión.',
        });
        return;
      }
      const modeText = data.meeting.mode === 'live' ? 'en vivo' : 'modo simulado';
      setNotice({
        kind: 'ok',
        text: `Reunión creada (${data.provider} · ${modeText}): ${data.meeting.joinUrl}`,
      });
    } finally {
      setSchedulingOverlap(false);
    }
  };

  const handleSave = async () => {
    if (!canEditOwnSlots) return;
    if (!resolvedMessageId) {
      setNotice({
        kind: 'err',
        text: 'Primero crea la reunión /reunion en el chat para guardar disponibilidad.',
      });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const res = await authFetch('/api/meetings/availability', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ticketId,
          messageId: resolvedMessageId,
          slots: mySlots,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setNotice({
          kind: 'err',
          text: data?.error || 'No se pudo guardar tu disponibilidad.',
        });
        return;
      }

      setParticipants(data.participants ?? []);
      setDirty(false);
      const count = Array.isArray(data.overlaps) ? data.overlaps.length : 0;
      const firstLabel =
        count > 0
          ? `${getDateKeyInTimezone(data.overlaps[0].startUtc, localTimezone)} · ${formatSlotTimeInTimezone(data.overlaps[0].startUtc, data.overlaps[0].endUtc, localTimezone)}`
          : undefined;
      setNotice({
        kind: 'ok',
        text: `Guardado en UTC (${mySlots.length} bloque${mySlots.length === 1 ? '' : 's'}). ${
          count > 0
            ? `¡${count} coincidencia${count === 1 ? '' : 's'} de obligatorios!`
            : data.suggestionMessage || 'Esperando disponibilidad de los demás.'
        }`,
      });
      onSaved?.({ overlapCount: count, firstOverlapLabel: firstLabel });
    } finally {
      setSaving(false);
    }
  };

  const hours = Array.from({ length: END_HOUR - START_HOUR + 1 }, (_, i) => START_HOUR + i);
  const myColor = meParticipant?.color || '#4f46e5';

  const firstOverlapBonusNames =
    liveOverlaps[0]?.matchedOptionalUserIds
      .map((id) => {
        const p = effectiveParticipants.find((x) => x.userId === id);
        return p ? shortFirstName(p.fullName) : '';
      })
      .filter(Boolean) ?? [];

  const body = (
    <div
      className={`flex flex-col bg-[var(--surface)] ${
        embedded
          ? 'rounded-xl border border-[var(--border)] overflow-hidden'
          : 'w-full max-w-5xl max-h-[92dvh] rounded-2xl border border-[var(--border)] shadow-2xl overflow-hidden'
      }`}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header (siempre intervalos fijos de 15 min, sin selector 15m | 30m) */}
      <header className="px-4 py-3 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-2 shrink-0 bg-[var(--surface)]">
        <div className="min-w-0 flex items-center gap-2">
          <div className="h-8 w-8 rounded-lg bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <Calendar className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold truncate">
              Coordinador /reunion · Disponibilidad
            </h2>
            <p className="text-[11px] text-[var(--text-muted)] truncate flex items-center gap-1">
              <Clock className="h-3 w-3 shrink-0" />
              Tu zona: <strong className="font-mono">{localTimezone}</strong> · Pasos de 15 min · Laboral {workStartTime}–{workEndTime}
            </p>
          </div>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar calendario"
            className="p-1.5 rounded-lg hover:bg-[var(--surface-muted)] shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </header>

      {/* Day selector strip + participant required/optional chips */}
      <div className="px-3 sm:px-4 py-2.5 border-b border-[var(--border)] space-y-2.5 shrink-0 bg-[var(--surface-muted)]/30">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setWeekAnchor((prev) => addDaysToDateKey(prev, -7))}
            aria-label="Semana anterior"
            className="p-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] shrink-0"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>

          {dayOptions.map((d) => {
            const active = d.dateKey === selectedDateKey;
            const hasMine =
              canEditOwnSlots && clipSlotsToLocalDay(mySlots, d.dateKey, localTimezone).length > 0;
            const hasOverlap =
              clipSlotsToLocalDay(liveOverlaps, d.dateKey, localTimezone).length > 0;
            return (
              <button
                key={d.dateKey}
                type="button"
                onClick={() => setSelectedDateKey(d.dateKey)}
                className={`flex flex-col items-center justify-center min-w-[52px] px-2 py-1.5 rounded-xl border text-center transition-colors shrink-0 ${
                  active
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                    : 'bg-[var(--surface)] border-[var(--border)] hover:bg-[var(--surface-muted)]'
                }`}
              >
                <span className={`text-[10px] uppercase font-medium ${active ? 'opacity-90' : 'text-[var(--text-muted)]'}`}>
                  {d.weekdayShort}
                </span>
                <span className="text-sm font-bold leading-tight">{d.dayNum}</span>
                <div className="flex items-center gap-1 mt-0.5 h-1.5">
                  {hasMine && (
                    <span className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-white' : 'bg-indigo-500'}`} />
                  )}
                  {hasOverlap && (
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" title="Coinciden obligatorios" />
                  )}
                </div>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setWeekAnchor((prev) => addDaysToDateKey(prev, 7))}
            aria-label="Semana siguiente"
            className="p-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] shrink-0"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>

          <input
            type="date"
            value={selectedDateKey}
            onChange={(e) => {
              if (e.target.value) {
                setSelectedDateKey(e.target.value);
                setWeekAnchor(e.target.value);
              }
            }}
            aria-label="Elegir fecha"
            className="ml-auto px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs shrink-0"
          />
        </div>

        {/* Participant legend & required/optional toggles (ONLY chat participants) */}
        <div className="flex flex-wrap items-center gap-1.5">
          {effectiveParticipants.map((p) => {
            const isMe = p.userId === currentUser?.id;
            const highlighted = highlightUserId === p.userId;
            return (
              <div
                key={p.userId}
                className={`inline-flex items-center gap-1.5 pl-2 pr-1 py-1 rounded-full border text-[11px] font-medium transition-colors ${
                  highlighted
                    ? 'border-[var(--text)] bg-[var(--surface)] shadow-sm'
                    : 'border-[var(--border)] bg-[var(--surface)]/80'
                }`}
              >
                <button
                  type="button"
                  onClick={() =>
                    setHighlightUserId((prev) => (prev === p.userId ? null : p.userId))
                  }
                  className="inline-flex items-center gap-1.5"
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: p.color }}
                  />
                  <span>
                    {isMe ? `${shortFirstName(p.fullName)} (Tú)` : shortFirstName(p.fullName)}
                  </span>
                  <span className="text-[10px] text-[var(--text-muted)]">
                    · {shortTzLabel(p.timezone)} ({p.slots.length})
                  </span>
                </button>
                <button
                  type="button"
                  disabled={togglingReqId === p.userId}
                  onClick={() => handleToggleRequired(p.userId)}
                  title={
                    p.isRequired
                      ? 'Asistente obligatorio (clic para cambiar a opcional)'
                      : 'Asistente opcional (clic para cambiar a obligatorio)'
                  }
                  className={`px-1.5 py-0.5 rounded-full text-[9px] font-semibold border transition-colors ${
                    p.isRequired
                      ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30'
                      : 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/25'
                  }`}
                >
                  {p.isRequired ? 'Oblig.' : 'Opc.'}
                </button>
              </div>
            );
          })}
          {liveOverlaps.length > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
              <Sparkles className="h-3 w-3" />
              {liveOverlaps.length} coincidencia{liveOverlaps.length === 1 ? '' : 's'}
            </span>
          )}
        </div>
      </div>

      {!loading && !canEditOwnSlots && (
        <div className="mx-3 sm:mx-4 mt-2 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-[11px] text-sky-800 dark:text-sky-200 flex items-center gap-2 shrink-0">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>
            Vista solo lectura: únicamente los participantes incluidos en este chat pueden marcar disponibilidad.
          </span>
        </div>
      )}

      {/* Soft non-blocking warning */}
      {hasOutOfHoursBlocks && (
        <div className="mx-3 sm:mx-4 mt-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-800 dark:text-amber-200 flex items-center gap-2 shrink-0">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>
            Aviso suave: uno o más bloques están fuera de tu horario laboral ({workStartTime}–{workEndTime}). No te bloquea — puedes guardarlos igualmente.
          </span>
        </div>
      )}

      {/* Vertical Google Calendar–style grid (fixed 15 min steps) */}
      <div className={`flex-1 overflow-auto p-2 sm:p-4 ${embedded ? 'max-h-[460px]' : ''}`}>
        {loading ? (
          <div className="h-64 flex items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
            Cargando disponibilidad en UTC...
          </div>
        ) : (
          <div className="min-w-[320px] select-none">
            {/* Column headers */}
            <div className="flex sticky top-0 z-20 bg-[var(--surface)] border-b border-[var(--border)] pb-1.5 mb-1">
              <div className="w-12 shrink-0 text-[10px] text-[var(--text-muted)] font-mono flex items-end justify-end pr-2">
                Hora
              </div>
              <div className="flex-1 flex gap-1 min-w-0">
                {canEditOwnSlots && meParticipant && (
                  <div className="flex-1 min-w-[115px] text-center">
                    <div className="text-[11px] font-semibold flex items-center justify-center gap-1">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: myColor }} />
                      Mi horario
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)]">
                      {meParticipant.isRequired ? 'Obligatorio' : 'Opcional'} · Desliza (15m)
                    </div>
                  </div>
                )}
                {otherParticipants.map((p) => (
                  <div
                    key={p.userId}
                    className={`flex-1 min-w-[82px] text-center transition-opacity ${
                      highlightUserId && highlightUserId !== p.userId ? 'opacity-40' : ''
                    }`}
                  >
                    <div className="text-[11px] font-semibold truncate flex items-center justify-center gap-1">
                      <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: p.color }} />
                      <span className="truncate">{shortFirstName(p.fullName)}</span>
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)] truncate">
                      {p.isRequired ? 'Oblig.' : 'Opc.'} · {shortTzLabel(p.timezone)}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Time body */}
            <div className="flex relative" style={{ height: `${GRID_HEIGHT}px` }}>
              {/* Left hour labels */}
              <div className="w-12 shrink-0 relative">
                {hours.map((h, idx) => (
                  <div
                    key={h}
                    className="absolute right-2 -translate-y-1/2 text-[10px] font-mono text-[var(--text-muted)]"
                    style={{ top: `${(idx / (END_HOUR - START_HOUR)) * 100}%` }}
                  >
                    {String(h).padStart(2, '0')}:00
                  </div>
                ))}
              </div>

              {/* Lanes wrapper with shared hour/half-hour/15m lines & exact required overlap overlay */}
              <div className="flex-1 flex gap-1 relative min-w-0">
                <div className="absolute inset-0 pointer-events-none z-0">
                  {hours.map((h, idx) => (
                    <div
                      key={h}
                      className="absolute left-0 right-0 border-t border-[var(--border)]/80"
                      style={{ top: `${(idx / (END_HOUR - START_HOUR)) * 100}%` }}
                    />
                  ))}
                  {hours.slice(0, -1).map((h, idx) => (
                    <div key={`${h}-sub`}>
                      <div
                        className="absolute left-0 right-0 border-t border-dotted border-[var(--border)]/25"
                        style={{ top: `${((idx + 0.25) / (END_HOUR - START_HOUR)) * 100}%` }}
                      />
                      <div
                        className="absolute left-0 right-0 border-t border-dashed border-[var(--border)]/45"
                        style={{ top: `${((idx + 0.5) / (END_HOUR - START_HOUR)) * 100}%` }}
                      />
                      <div
                        className="absolute left-0 right-0 border-t border-dotted border-[var(--border)]/25"
                        style={{ top: `${((idx + 0.75) / (END_HOUR - START_HOUR)) * 100}%` }}
                      />
                    </div>
                  ))}
                </div>

                {/* Exact required-attendee intersection overlay + optional bonus badge */}
                {dayOverlaps.map((ov, i) => {
                  const top = minuteToPct(ov.startMin);
                  const height = Math.max(2, minuteToPct(ov.endMin) - top);
                  return (
                    <div
                      key={`ov-${i}`}
                      className="absolute left-0 right-0 z-10 pointer-events-none bg-emerald-500/18 border-y-2 border-emerald-500 flex items-start justify-end px-1.5"
                      style={{ top: `${top}%`, height: `${height}%` }}
                    >
                      <span className="mt-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-semibold shadow-sm whitespace-nowrap">
                        <Sparkles className="h-2.5 w-2.5" />
                        Obligatorios · {formatMinutesHHMM(ov.startMin)}–{formatMinutesHHMM(ov.endMin)}
                        {ov.optionalNames.length > 0 && (
                          <span className="ml-0.5 px-1 rounded bg-white/20 text-[9px]">
                            +{ov.optionalNames.length} opc.
                          </span>
                        )}
                      </span>
                    </div>
                  );
                })}

                {/* My interactive drag-and-drop lane (ONLY if viewer is a chat participant) */}
                {canEditOwnSlots && (
                  <div
                    ref={myColumnRef}
                    onPointerDown={handleGridPointerDown}
                    onPointerMove={handleGridPointerMove}
                    onPointerUp={handleGridPointerUp}
                    onPointerCancel={handleGridPointerUp}
                    className="flex-1 min-w-[115px] relative rounded-lg border border-indigo-500/25 bg-indigo-500/[0.02] cursor-crosshair touch-none z-10"
                  >
                    {dayWorkWindow ? (
                      <>
                        {dayWorkWindow.startMin > START_MIN && (
                          <div
                            className="absolute left-0 right-0 top-0 bg-amber-500/[0.06] pointer-events-none rounded-t-lg"
                            style={{ height: `${minuteToPct(dayWorkWindow.startMin)}%` }}
                          />
                        )}
                        {dayWorkWindow.endMin < END_MIN && (
                          <div
                            className="absolute left-0 right-0 bottom-0 bg-amber-500/[0.06] pointer-events-none rounded-b-lg"
                            style={{ height: `${100 - minuteToPct(dayWorkWindow.endMin)}%` }}
                          />
                        )}
                      </>
                    ) : (
                      <div className="absolute inset-0 bg-amber-500/[0.07] pointer-events-none rounded-lg" />
                    )}

                    {myDaySegments.map((seg, idx) => {
                      const isResizingThis = drag && drag.origIndex === idx && drag.mode !== 'create';
                      const shownStart = isResizingThis ? drag.startMin : seg.startMin;
                      const shownEnd = isResizingThis ? drag.endMin : seg.endMin;
                      const top = minuteToPct(shownStart);
                      const height = Math.max(2.6, minuteToPct(shownEnd) - top);
                      const outside = isRangeOutsideWorkHours(
                        seg.startUtc,
                        seg.endUtc,
                        localTimezone,
                        workStartTime,
                        workEndTime,
                        workDays
                      );

                      return (
                        <div
                          key={`${seg.startUtc}-${seg.endUtc}`}
                          className={`absolute left-1 right-1 rounded-lg px-2 py-1 text-white shadow-sm flex flex-col justify-between z-20 ${
                            outside ? 'ring-2 ring-amber-400' : ''
                          }`}
                          style={{
                            top: `${top}%`,
                            height: `${height}%`,
                            backgroundColor: myColor,
                          }}
                          onPointerDown={(e) => e.stopPropagation()}
                        >
                          <div
                            onPointerDown={(e) => handleResizeStart(e, 'resize-top', seg, idx)}
                            title="Arrastrar para cambiar hora de inicio"
                            className="absolute left-0 right-0 -top-1 h-3.5 cursor-ns-resize flex items-center justify-center touch-none"
                          >
                            <span className="h-1 w-7 rounded-full bg-white/70" />
                          </div>

                          <div className="flex items-start justify-between gap-1 pt-0.5 min-w-0">
                            <span className="text-[11px] font-semibold font-mono leading-tight truncate">
                              {formatMinutesHHMM(shownStart)}–{formatMinutesHHMM(shownEnd)}
                            </span>
                            <button
                              type="button"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={() => deleteBlock(seg.startUtc, seg.endUtc)}
                              aria-label="Eliminar bloque"
                              className="p-0.5 rounded bg-black/20 hover:bg-black/40 text-white shrink-0"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>

                          {outside && height > 6 && (
                            <div className="text-[9px] text-amber-100 flex items-center gap-0.5 truncate">
                              <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
                              Fuera horario
                            </div>
                          )}

                          <div
                            onPointerDown={(e) => handleResizeStart(e, 'resize-bottom', seg, idx)}
                            title="Arrastrar para cambiar hora de fin"
                            className="absolute left-0 right-0 -bottom-1 h-3.5 cursor-ns-resize flex items-center justify-center touch-none"
                          >
                            <span className="h-1 w-7 rounded-full bg-white/70" />
                          </div>
                        </div>
                      );
                    })}

                    {drag && drag.mode === 'create' && (
                      <div
                        className="absolute left-1 right-1 rounded-lg border-2 border-dashed border-indigo-600 bg-indigo-500/25 px-2 py-1 pointer-events-none z-30"
                        style={{
                          top: `${minuteToPct(drag.startMin)}%`,
                          height: `${Math.max(2.6, minuteToPct(drag.endMin) - minuteToPct(drag.startMin))}%`,
                        }}
                      >
                        <span className="text-[11px] font-mono font-bold text-indigo-800 dark:text-indigo-100">
                          {formatMinutesHHMM(drag.startMin)}–{formatMinutesHHMM(drag.endMin)}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Other chat participants' lanes */}
                {otherParticipants.map((p) => {
                  const segs = clipSlotsToLocalDay(p.slots, selectedDateKey, localTimezone);
                  const dimmed = highlightUserId && highlightUserId !== p.userId;
                  return (
                    <div
                      key={p.userId}
                      className={`flex-1 min-w-[82px] relative rounded-lg border transition-opacity z-10 ${
                        p.isRequired
                          ? 'border-[var(--border)]/70'
                          : 'border-dashed border-[var(--border)]/60'
                      } ${dimmed ? 'opacity-25' : ''}`}
                    >
                      {segs.map((seg, i) => {
                        const top = minuteToPct(seg.startMin);
                        const height = Math.max(2.6, minuteToPct(seg.endMin) - top);
                        return (
                          <div
                            key={`${p.userId}-${i}`}
                            className="absolute left-1 right-1 rounded-lg px-1.5 py-1 text-white/95 shadow-sm overflow-hidden"
                            style={{
                              top: `${top}%`,
                              height: `${height}%`,
                              backgroundColor: p.color,
                              opacity: p.isRequired ? 0.85 : 0.62,
                            }}
                            title={`${p.label} (${p.isRequired ? 'Obligatorio' : 'Opcional'}): ${formatSlotTimeInTimezone(seg.startUtc, seg.endUtc, p.timezone)} (${shortTzLabel(p.timezone)})`}
                          >
                            <div className="text-[10px] font-mono font-semibold leading-tight truncate">
                              {formatMinutesHHMM(seg.startMin)}–{formatMinutesHHMM(seg.endMin)}
                            </div>
                            {height > 6 && (
                              <div className="text-[9px] opacity-85 truncate">
                                {shortTzLabel(p.timezone)}: {formatSlotTimeInTimezone(seg.startUtc, seg.endUtc, p.timezone)}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Footer summary, US-05 alert, US-06 book button & Save */}
      <footer className="px-4 py-3 border-t border-[var(--border)] bg-[var(--surface)] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="min-w-0 text-xs space-y-0.5">
          {notice ? (
            <div
              className={`flex items-center gap-1.5 font-medium ${
                notice.kind === 'ok'
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : 'text-rose-700 dark:text-rose-300'
              }`}
            >
              {notice.kind === 'ok' ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              )}
              <span className="truncate">{notice.text}</span>
            </div>
          ) : liveOverlaps.length > 0 ? (
            <div className="text-emerald-700 dark:text-emerald-300 font-medium flex items-center gap-1.5 flex-wrap">
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span>
                Coinciden obligatorios:{' '}
                <strong className="font-mono">
                  {getDateKeyInTimezone(liveOverlaps[0].startUtc, localTimezone)} ·{' '}
                  {formatSlotTimeInTimezone(liveOverlaps[0].startUtc, liveOverlaps[0].endUtc, localTimezone)}
                </strong>{' '}
                ({shortTzLabel(localTimezone)})
              </span>
              {firstOverlapBonusNames.length > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-[10px] font-semibold">
                  Bonus +{firstOverlapBonusNames.length} opcional{firstOverlapBonusNames.length === 1 ? '' : 'es'}: {firstOverlapBonusNames.join(', ')}
                </span>
              )}
            </div>
          ) : missingRequiredNames.length > 0 ? (
            <div className="text-[var(--text-muted)] flex items-center gap-1.5 flex-wrap">
              <Clock className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
              <span>
                Falta disponibilidad de obligatorios: <strong>{missingRequiredNames.join(', ')}</strong>
              </span>
            </div>
          ) : overlapResult.requiredUserIds.length > 0 ? (
            <div className="text-amber-700 dark:text-amber-300 font-medium flex items-center gap-1.5 flex-wrap">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>
                No existe coincidencia entre todos los asistentes obligatorios. Agrega más bloques u otros días.
              </span>
            </div>
          ) : (
            <span className="text-[var(--text-muted)]">
              Desliza en &quot;Mi horario&quot; en pasos de 15 min (guardado en UTC).
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {canEditOwnSlots && mySlots.length > 0 && (
            <button
              type="button"
              disabled={saving || schedulingOverlap}
              onClick={() => {
                setMySlots([]);
                setDirty(true);
              }}
              className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--surface-muted)] text-xs font-medium text-[var(--text-muted)]"
            >
              Limpiar
            </button>
          )}
          {liveOverlaps.length > 0 && (
            <button
              type="button"
              disabled={saving || schedulingOverlap}
              onClick={handleScheduleOverlap}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-60 shadow-sm"
            >
              {schedulingOverlap && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Confirmar y agendar
            </button>
          )}
          {canEditOwnSlots && (
            <button
              type="button"
              disabled={saving || loading || schedulingOverlap}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-60 shadow-sm"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {dirty ? 'Guardar disponibilidad*' : 'Guardar disponibilidad'}
            </button>
          )}
        </div>
      </footer>
    </div>
  );

  if (embedded) return body;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2 sm:p-4 md:p-6"
      onClick={onClose}
    >
      {body}
    </div>
  );
}
