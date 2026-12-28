'use client';

import { useState, use, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { ReunionScheduler } from '@/components/ReunionScheduler';
import { authFetch, type ClientUserProfile } from '@/lib/auth-client';
import {
  APPROVAL_STATUS_META,
  WORK_TYPE_LABELS,
  calculateTicketMargin,
  formatCurrency,
  formatSignedHours,
  roundMeetingMinutesToHalfHour,
} from '@/lib/hours';
import type { ApprovalStatus, ManagerTicketHoursRecord } from '@/lib/types';
import type { DbRole } from '@/lib/rbac';
import {
  ArrowLeft,
  Calendar,
  Clock,
  ShieldCheck,
  Users,
  Video,
  CheckCircle2,
  AlertTriangle,
  TrendingUp,
  TrendingDown,
} from 'lucide-react';

interface ScheduledInfo {
  mode: 'live' | 'simulated';
  joinUrl: string;
  roundedHours: number;
}

interface EndedInfo {
  recordingUrl: string;
  transcriptText: string;
  roundedHours: number;
  title: string;
}

interface BasicTicketInfo {
  id: string;
  code: string;
  title: string;
  org: string;
  module: string;
  status: string;
  consultant: string;
  billableHours?: number;
  realHours?: number;
  estimatedHours?: number;
}

export default function TicketDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [currentUser, setCurrentUser] = useState<ClientUserProfile | null>(null);
  const [role, setRole] = useState<DbRole | null>(null);
  const [basic, setBasic] = useState<BasicTicketInfo | null>(null);
  const [accessDenied, setAccessDenied] = useState(false);

  const [meetingMinutes, setMeetingMinutes] = useState(75);
  const [estimatedHours, setEstimatedHours] = useState(3.0);
  const [hoursActual, setHoursActual] = useState(3.5);
  const [hoursBillable, setHoursBillable] = useState(3.0);
  const [approvalStatus, setApprovalStatus] = useState<ApprovalStatus>('pending_review');
  const [adjustmentReason, setAdjustmentReason] = useState('');
  const [record, setRecord] = useState<ManagerTicketHoursRecord | null>(null);
  const [savingHours, setSavingHours] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const [scheduling, setScheduling] = useState(false);
  const [scheduled, setScheduled] = useState<ScheduledInfo | null>(null);
  const [ended, setEnded] = useState<EndedInfo | null>(null);

  const rounded = roundMeetingMinutesToHalfHour(meetingMinutes);

  const loadTicket = useCallback(async () => {
    const [res, meRes] = await Promise.all([
      authFetch(`/api/tickets/${encodeURIComponent(id)}`),
      authFetch('/api/auth/me'),
    ]);
    if (meRes.ok) {
      const meData = await meRes.json().catch(() => null);
      if (meData?.user) setCurrentUser(meData.user as ClientUserProfile);
    }
    if (res.status === 403 || res.status === 404) {
      setAccessDenied(true);
      return;
    }
    if (!res.ok) return;
    const data = await res.json();
    const userRole = data.role as DbRole;
    setRole(userRole);
    setBasic(data.ticket);

    if (userRole === 'admin' || userRole === 'dispatcher') {
      const mRes = await authFetch(`/api/time-entries?ticketId=${encodeURIComponent(id)}`);
      if (!mRes.ok) return;
      const mData = await mRes.json();
      if (mData?.ticket) {
        const t = mData.ticket as ManagerTicketHoursRecord;
        setRecord(t);
        setEstimatedHours(t.estimatedHours);
        setHoursActual(t.hoursActual);
        setHoursBillable(t.hoursBillable);
        setApprovalStatus(t.approvalStatus);
        setAdjustmentReason(t.adjustmentReason ?? '');
      }
    }
  }, [id]);

  useEffect(() => {
    loadTicket();
  }, [loadTicket]);

  const isManager = role === 'admin' || role === 'dispatcher';

  const margin = calculateTicketMargin({
    estimatedHours,
    hoursActual,
    hoursBillable,
    clientRate: record?.clientRate,
    consultantRate: record?.consultantRate,
    currency: record?.currency,
  });

  const handleReviewHours = async (nextStatus: ApprovalStatus) => {
    if (!isManager) return;
    setSavingHours(true);
    setSaveNotice(null);
    try {
      const res = await authFetch('/api/time-entries', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ticketId: id,
          estimatedHours,
          hoursActual,
          hoursBillable,
          approvalStatus: nextStatus,
          adjustmentReason,
        }),
      });
      const data = await res.json();
      if (res.ok && data?.ticket) {
        setRecord(data.ticket);
        setApprovalStatus(data.ticket.approvalStatus);
        setSaveNotice(
          nextStatus === 'approved'
            ? 'Horas aprobadas para el cierre mensual.'
            : 'Ajuste de horas guardado correctamente.'
        );
      } else {
        setSaveNotice(data?.error ?? 'No se pudo guardar.');
      }
      setTimeout(() => setSaveNotice(null), 3500);
    } finally {
      setSavingHours(false);
    }
  };

  const handleScheduleTeams = async () => {
    setScheduling(true);
    try {
      const start = new Date(Date.now() + 86400_000);
      const end = new Date(start.getTime() + meetingMinutes * 60_000);
      const googleAccessToken =
        typeof window !== 'undefined'
          ? sessionStorage.getItem('ticketera_google_provider_token') || undefined
          : undefined;
      const res = await fetch('/api/ms-graph/meetings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ticketId: id,
          ticketCode: basic?.code ?? record?.code ?? id.toUpperCase(),
          subject: `[${basic?.code ?? record?.code ?? id.toUpperCase()}] Revisión soporte SAP`,
          startUtc: start.toISOString(),
          endUtc: end.toISOString(),
          attendeeEmails: ['armando.koo@soindus.com', 'carlos.vega@soindus.com', 'rudi.ulloa@metalpren.pe'],
          googleAccessToken,
        }),
      });
      const data = await res.json();
      if (data?.meeting) {
        setScheduled({
          mode: data.meeting.mode,
          joinUrl: data.meeting.joinUrl,
          roundedHours: data.meeting.roundedHours,
        });
      }
    } finally {
      setScheduling(false);
    }
  };

  const handleSimulateEnd = async () => {
    const res = await fetch('/api/ms-graph/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ticketId: id,
        durationMinutes: meetingMinutes,
      }),
    });
    const data = await res.json();
    if (data?.ok) {
      setEnded({
        recordingUrl: data.recordingUrl,
        transcriptText: data.transcriptText,
        roundedHours: data.roundedHours,
        title: data.chatCard?.title ?? 'Reunión finalizada',
      });
      if (isManager) {
        setHoursBillable(data.roundedHours);
        setHoursActual(data.roundedHours);
      }
    }
  };

  const statusMeta = APPROVAL_STATUS_META[approvalStatus];

  if (accessDenied) {
    return (
      <AppShell>
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-sm rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 text-center space-y-3">
            <h1 className="font-semibold text-base">Sin acceso al ticket</h1>
            <p className="text-xs text-[var(--text-muted)]">
              Este ticket no pertenece a tu cartera o asignación.
            </p>
            <Link
              href="/"
              className="inline-flex px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium"
            >
              Volver a bandeja
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="flex flex-col h-full overflow-hidden">
        <header className="px-4 md:px-6 h-14 border-b border-[var(--border)] bg-[var(--surface)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Link href="/" className="p-1.5 rounded-md hover:bg-[var(--surface-muted)] shrink-0">
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <span className="font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400 whitespace-nowrap">
              {basic?.code ?? record?.code ?? id.toUpperCase()}
            </span>
            <h1 className="font-semibold text-sm truncate">
              {basic?.title ?? record?.title ?? 'Detalle del Ticket'}
            </h1>
          </div>
          {isManager && (
            <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-medium shrink-0">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Vista Admin / Gestor</span>
              <span className="sm:hidden">Gestor</span>
            </span>
          )}
        </header>

        <div className="p-4 md:p-6 overflow-y-auto flex-1 space-y-4 max-w-6xl w-full mx-auto">
          {!isManager && basic && (
            <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <div className="text-[var(--text-muted)]">{basic.org} · Módulo {basic.module} · {basic.status}</div>
                <div className="font-medium mt-0.5">{basic.consultant}</div>
              </div>
              {role === 'client' ? (
                <div className="px-3 py-1.5 rounded-lg bg-[var(--surface-muted)] font-mono">
                  Horas facturables aprobadas: <strong>{(basic.billableHours ?? 0).toFixed(1)} h</strong>
                </div>
              ) : (
                <div className="px-3 py-1.5 rounded-lg bg-[var(--surface-muted)] font-mono">
                  Horas reportadas: <strong>{(basic.realHours ?? 0).toFixed(1)} h</strong> · Est: {(basic.estimatedHours ?? 0).toFixed(1)} h
                </div>
              )}
            </section>
          )}

          {isManager && (
            <section
              className={`rounded-xl border p-4 space-y-3 ${
                margin.status === 'loss'
                  ? 'border-rose-500/40 bg-rose-500/5'
                  : margin.status === 'warning'
                  ? 'border-amber-500/40 bg-amber-500/5'
                  : 'border-[var(--border)] bg-[var(--surface)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  {margin.isMarginReduced ? (
                    <AlertTriangle className={`h-4 w-4 ${margin.status === 'loss' ? 'text-rose-600' : 'text-amber-600'}`} />
                  ) : (
                    <TrendingUp className="h-4 w-4 text-emerald-600" />
                  )}
                  <span>Control de Margen (Estimadas vs Reales vs Facturadas)</span>
                </div>
                <span className={`inline-flex px-2.5 py-0.5 rounded-full border text-[11px] font-medium ${statusMeta.badgeClass}`}>
                  {statusMeta.label}
                </span>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3">
                  <div className="text-[11px] text-[var(--text-muted)]">Estimadas</div>
                  <div className="text-lg font-bold font-mono mt-0.5">{estimatedHours.toFixed(1)} h</div>
                </div>
                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3">
                  <div className="text-[11px] text-[var(--text-muted)]">Reales Consultor</div>
                  <div className={`text-lg font-bold font-mono mt-0.5 ${margin.isOverEstimate ? 'text-amber-600 dark:text-amber-400' : ''}`}>
                    {hoursActual.toFixed(1)} h
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3">
                  <div className="text-[11px] text-[var(--text-muted)]">Facturadas Cliente</div>
                  <div className="text-lg font-bold font-mono mt-0.5">{hoursBillable.toFixed(1)} h</div>
                </div>
                <div className={`rounded-lg border p-3 ${margin.status === 'loss' ? 'border-rose-500/40 bg-rose-500/10' : margin.status === 'warning' ? 'border-amber-500/40 bg-amber-500/10' : 'border-emerald-500/30 bg-emerald-500/10'}`}>
                  <div className="text-[11px] text-[var(--text-muted)] flex items-center justify-between">
                    <span>Ganancia Neta</span>
                    {margin.status === 'loss' ? <TrendingDown className="h-3.5 w-3.5 text-rose-600" /> : null}
                  </div>
                  <div className="text-lg font-bold font-mono mt-0.5">{formatSignedHours(margin.netMarginHours)}</div>
                  {margin.netMarginAmount !== undefined && margin.currency && (
                    <div className="text-[11px] font-medium">{formatCurrency(margin.netMarginAmount, margin.currency)}</div>
                  )}
                </div>
              </div>
            </section>
          )}

          <div className="grid md:grid-cols-3 gap-4">
            <div className="md:col-span-2 space-y-4">
              {isManager && record && record.entries.length > 0 && (
                <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
                  <div className="px-4 py-3 border-b border-[var(--border)] text-sm font-semibold">
                    Horas reportadas en este ticket
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-[var(--surface-muted)] text-[var(--text-muted)]">
                        <tr>
                          <th className="px-3.5 py-2 font-medium">Fecha</th>
                          <th className="px-3.5 py-2 font-medium">Tipo</th>
                          <th className="px-3.5 py-2 font-medium text-right">Reales</th>
                          <th className="px-3.5 py-2 font-medium text-right">Facturadas</th>
                          <th className="px-3.5 py-2 font-medium">Estado</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)]">
                        {record.entries.map((entry) => {
                          const em = APPROVAL_STATUS_META[entry.approvalStatus];
                          return (
                            <tr key={entry.id}>
                              <td className="px-3.5 py-2 font-mono">{entry.workDate}</td>
                              <td className="px-3.5 py-2">
                                <div>{WORK_TYPE_LABELS[entry.workType]}</div>
                                {entry.notes && <div className="text-[11px] text-[var(--text-muted)]">{entry.notes}</div>}
                              </td>
                              <td className="px-3.5 py-2 text-right font-mono">{entry.hoursActual.toFixed(1)}h</td>
                              <td className="px-3.5 py-2 text-right font-mono">{entry.hoursBillable.toFixed(1)}h</td>
                              <td className="px-3.5 py-2">
                                <span className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-medium ${em.badgeClass}`}>{em.label}</span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <Calendar className="h-4 w-4 text-indigo-600" />
                    Coordinador `/reunion` (Perú ↔ Chile)
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={scheduling}
                      onClick={handleScheduleTeams}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium disabled:opacity-60"
                    >
                      <Video className="h-3.5 w-3.5" />
                      {scheduling ? 'Agendando...' : 'Agendar reunión'}
                    </button>
                    {isManager && (
                      <button
                        type="button"
                        onClick={handleSimulateEnd}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--surface-muted)] text-xs font-medium"
                      >
                        Simular fin
                      </button>
                    )}
                  </div>
                </div>
                {basic?.id && (
                  <ReunionScheduler
                    embedded
                    ticketId={basic.id}
                    messageId={null}
                    currentUser={currentUser}
                  />
                )}

                {scheduled && (
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs space-y-1 text-emerald-800 dark:text-emerald-200">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Reunión agendada ({scheduled.mode === 'live' ? 'en vivo' : 'modo simulado'}) — {scheduled.roundedHours.toFixed(1)}h estimadas
                    </div>
                    <div className="font-mono break-all opacity-80">{scheduled.joinUrl}</div>
                  </div>
                )}

                {ended && (
                  <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-xs space-y-1.5">
                    <div className="font-semibold">{ended.title}</div>
                    <p className="text-[var(--text-muted)]">{ended.transcriptText}</p>
                  </div>
                )}
              </section>

              <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Clock className="h-4 w-4 text-indigo-600" />
                  Cálculo automático de reunión (múltiplo de 0.5h)
                </div>
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <label className="flex items-center gap-2">
                    <span className="text-xs text-[var(--text-muted)]">Minutos:</span>
                    <input
                      type="number"
                      min={0}
                      step={5}
                      value={meetingMinutes}
                      onChange={(e) => setMeetingMinutes(Number(e.target.value))}
                      className="w-24 px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-transparent font-mono text-sm"
                    />
                  </label>
                  <span className="text-xs text-[var(--text-muted)]">→ Redondeado:</span>
                  <span className="px-2.5 py-1 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-mono font-semibold">
                    {rounded.toFixed(1)}h
                  </span>
                </div>
              </section>
            </div>

            <aside className="space-y-4">
              {isManager && (
                <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
                  <div className="text-sm font-semibold">Aprobar / Ajustar horas (Gestor)</div>
                  {saveNotice && (
                    <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
                      {saveNotice}
                    </div>
                  )}
                  <label className="block space-y-1 text-xs">
                    <span className="text-[var(--text-muted)]">Estimadas</span>
                    <input type="number" min={0} step={0.5} value={estimatedHours} onChange={(e) => setEstimatedHours(Number(e.target.value))} className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-transparent font-mono" />
                  </label>
                  <label className="block space-y-1 text-xs">
                    <span className="text-[var(--text-muted)]">Reales consultor</span>
                    <input type="number" min={0} step={0.25} value={hoursActual} onChange={(e) => setHoursActual(Number(e.target.value))} className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-transparent font-mono" />
                  </label>
                  <label className="block space-y-1 text-xs">
                    <span className="text-[var(--text-muted)]">Facturadas cliente</span>
                    <input type="number" min={0} step={0.5} value={hoursBillable} onChange={(e) => setHoursBillable(Number(e.target.value))} className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-transparent font-mono" />
                  </label>
                  <label className="block space-y-1 text-xs">
                    <span className="text-[var(--text-muted)]">Motivo de ajuste</span>
                    <textarea rows={2} value={adjustmentReason} onChange={(e) => setAdjustmentReason(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-transparent text-xs resize-none" />
                  </label>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button type="button" disabled={savingHours} onClick={() => handleReviewHours('approved')} className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium disabled:opacity-60">Aprobar</button>
                    <button type="button" disabled={savingHours} onClick={() => handleReviewHours('adjusted')} className="px-3 py-2 rounded-lg border border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-xs font-medium disabled:opacity-60">Ajustar</button>
                  </div>
                </section>
              )}

              <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Users className="h-4 w-4 text-indigo-600" />
                  Cartera / Responsable
                </div>
                <div className="text-xs text-[var(--text-muted)] space-y-1">
                  <div>• Cartera: {basic?.org ?? record?.org ?? '—'}</div>
                  <div>• Asignado: {basic?.consultant ?? record?.consultantName ?? '—'}</div>
                </div>
              </section>
            </aside>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
