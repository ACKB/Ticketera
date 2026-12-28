'use client';

import { useEffect, useState, useCallback } from 'react';
import { AppShell } from '@/components/AppShell';
import { authFetch } from '@/lib/auth-client';
import { APPROVAL_STATUS_META, WORK_TYPE_LABELS, formatHours } from '@/lib/hours';
import type {
  ConsultantTicketSummary,
  ConsultantTimeEntryView,
  WorkType,
} from '@/lib/types';
import {
  Clock,
  CheckCircle2,
  ClipboardList,
  Plus,
  Lock,
} from 'lucide-react';

interface ConsultantOption {
  id: string;
  label: string;
  modules: string[];
}

export default function ConsultantHoursPage() {
  const [consultants, setConsultants] = useState<ConsultantOption[]>([]);
  const [consultantId, setConsultantId] = useState('');
  const [tickets, setTickets] = useState<ConsultantTicketSummary[]>([]);
  const [entries, setEntries] = useState<ConsultantTimeEntryView[]>([]);
  const [loading, setLoading] = useState(true);

  const [ticketId, setTicketId] = useState('');
  const [workDate, setWorkDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [workType, setWorkType] = useState<WorkType>('development');
  const [hoursActual, setHoursActual] = useState('1.5');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const loadData = useCallback(async (activeId?: string) => {
    setLoading(true);
    try {
      const qs = activeId ? `?consultantId=${encodeURIComponent(activeId)}` : '';
      const res = await authFetch(`/api/consultant/hours${qs}`);
      if (!res.ok) return;
      const data = await res.json();
      setConsultants(data.consultants ?? []);
      if (data.consultantId && data.consultantId !== activeId) {
        setConsultantId(data.consultantId);
      }
      const nextTickets: ConsultantTicketSummary[] = data.tickets ?? [];
      setTickets(nextTickets);
      setEntries(data.entries ?? []);
      setTicketId((prev) =>
        nextTickets.some((t) => t.id === prev) ? prev : nextTickets[0]?.id ?? ''
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(consultantId || undefined);
  }, [consultantId, loadData]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericHours = Number(hoursActual);
    if (!ticketId || !Number.isFinite(numericHours) || numericHours <= 0) {
      setFeedback({ kind: 'err', text: 'Selecciona un ticket e ingresa horas mayores a 0.' });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await authFetch('/api/consultant/hours', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          consultantId,
          ticketId,
          workDate,
          workType,
          hoursActual: numericHours,
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setFeedback({ kind: 'err', text: data?.error ?? 'No se pudo registrar las horas.' });
        return;
      }

      setNotes('');
      setFeedback({
        kind: 'ok',
        text: `Registro guardado en revisión (pending_review): ${numericHours.toFixed(1)} h.`,
      });
      await loadData(consultantId);
    } finally {
      setSubmitting(false);
    }
  };

  const totalReported = entries.reduce((sum, e) => sum + e.hoursActual, 0);
  const pendingCount = entries.filter((e) => e.approvalStatus === 'pending_review').length;

  return (
    <AppShell>
      <div className="flex flex-col h-full overflow-hidden">
        <header className="px-4 md:px-6 h-14 border-b border-[var(--border)] bg-[var(--surface)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Clock className="h-5 w-5 text-indigo-600 shrink-0" />
            <h1 className="font-semibold text-sm sm:text-base truncate">
              Mis Horas Reportadas
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {consultants.length > 1 ? (
              <select
                value={consultantId}
                onChange={(e) => setConsultantId(e.target.value)}
                aria-label="Seleccionar consultor"
                className="text-xs px-2 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] max-w-[180px] sm:max-w-[260px]"
              >
                {consultants.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            ) : consultants[0] ? (
              <span className="text-xs px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] max-w-[180px] sm:max-w-[280px] truncate text-[var(--text-muted)]">
                {consultants[0].label}
              </span>
            ) : null}
          </div>
        </header>

        <div className="p-4 md:p-6 space-y-5 overflow-y-auto flex-1 max-w-5xl w-full mx-auto">
          <div className="rounded-lg border border-indigo-500/25 bg-indigo-500/10 px-3.5 py-2.5 text-xs text-indigo-800 dark:text-indigo-200 flex items-center gap-2">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              Vista exclusiva de consultor: solo ves tus tickets asignados o atendidos. Todo registro queda en{' '}
              <code className="font-mono font-semibold">pending_review</code> para validación del gestor.
            </span>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5">
              <div className="text-[11px] text-[var(--text-muted)]">Tickets asignados</div>
              <div className="text-xl font-bold mt-1">{tickets.length}</div>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5">
              <div className="text-[11px] text-[var(--text-muted)]">Horas reportadas</div>
              <div className="text-xl font-bold mt-1 font-mono">{formatHours(totalReported)}</div>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5">
              <div className="text-[11px] text-[var(--text-muted)]">En revisión</div>
              <div className="text-xl font-bold mt-1 text-amber-600 dark:text-amber-400">
                {pendingCount}
              </div>
            </div>
          </div>

          <div className="grid lg:grid-cols-5 gap-5">
            {/* Registration form */}
            <form
              onSubmit={handleSubmit}
              className="lg:col-span-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 md:p-5 space-y-3.5 h-fit"
            >
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Plus className="h-4 w-4 text-indigo-600" />
                Registrar horas trabajadas
              </div>

              {feedback && (
                <div
                  className={`rounded-lg border px-3 py-2 text-xs flex items-center gap-2 ${
                    feedback.kind === 'ok'
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span>{feedback.text}</span>
                </div>
              )}

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-[var(--text-muted)]">Ticket asignado</span>
                <select
                  required
                  value={ticketId}
                  onChange={(e) => setTicketId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
                >
                  {tickets.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.code} · {t.title}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1 text-xs">
                  <span className="font-medium text-[var(--text-muted)]">Fecha</span>
                  <input
                    type="date"
                    required
                    value={workDate}
                    onChange={(e) => setWorkDate(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-[var(--border)] bg-transparent text-sm"
                  />
                </label>

                <label className="block space-y-1 text-xs">
                  <span className="font-medium text-[var(--text-muted)]">Horas reales</span>
                  <input
                    type="number"
                    required
                    min={0.25}
                    max={24}
                    step={0.25}
                    value={hoursActual}
                    onChange={(e) => setHoursActual(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-[var(--border)] bg-transparent text-sm font-mono"
                  />
                </label>
              </div>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-[var(--text-muted)]">Tipo de trabajo</span>
                <select
                  value={workType}
                  onChange={(e) => setWorkType(e.target.value as WorkType)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
                >
                  {(Object.entries(WORK_TYPE_LABELS) as Array<[WorkType, string]>).map(
                    ([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    )
                  )}
                </select>
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-[var(--text-muted)]">Detalle / actividad</span>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ej. Configuración OKB9, pruebas unitarias en QA..."
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-transparent text-sm resize-none"
                />
              </label>

              <button
                type="submit"
                disabled={submitting || tickets.length === 0}
                className="w-full py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium transition-colors disabled:opacity-60"
              >
                {submitting ? 'Enviando...' : 'Enviar a revisión'}
              </button>
            </form>

            {/* Assigned tickets & submitted entries */}
            <div className="lg:col-span-3 space-y-4">
              <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
                <div className="px-4 py-3 border-b border-[var(--border)] flex items-center gap-2 text-sm font-semibold">
                  <ClipboardList className="h-4 w-4 text-indigo-600" />
                  Tickets asignados / atendidos
                </div>
                <div className="divide-y divide-[var(--border)]">
                  {tickets.map((t) => (
                    <div
                      key={t.id}
                      className="p-3.5 flex items-center justify-between gap-3 text-sm"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                            {t.code}
                          </span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--surface-muted)] font-medium">
                            {t.module}
                          </span>
                          <span className="text-[11px] text-[var(--text-muted)]">
                            {t.org}
                          </span>
                        </div>
                        <div className="font-medium truncate mt-0.5">{t.title}</div>
                      </div>
                      <div className="text-right shrink-0 text-xs space-y-0.5">
                        <div className="font-mono font-semibold">
                          {formatHours(t.hoursActualReported)}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          Est: {t.estimatedHours.toFixed(1)}h
                        </div>
                      </div>
                    </div>
                  ))}
                  {!loading && tickets.length === 0 && (
                    <div className="p-6 text-center text-xs text-[var(--text-muted)]">
                      No tienes tickets asignados actualmente.
                    </div>
                  )}
                </div>
              </section>

              <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
                <div className="px-4 py-3 border-b border-[var(--border)] text-sm font-semibold">
                  Historial de horas registradas
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[var(--surface-muted)] text-[var(--text-muted)]">
                      <tr>
                        <th className="px-3.5 py-2.5 font-medium">Fecha</th>
                        <th className="px-3.5 py-2.5 font-medium">Ticket</th>
                        <th className="px-3.5 py-2.5 font-medium">Tipo</th>
                        <th className="px-3.5 py-2.5 font-medium text-right">Horas</th>
                        <th className="px-3.5 py-2.5 font-medium">Estado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {entries.map((e) => {
                        const meta = APPROVAL_STATUS_META[e.approvalStatus];
                        return (
                          <tr key={e.id} className="hover:bg-[var(--surface-muted)]/40">
                            <td className="px-3.5 py-2.5 font-mono whitespace-nowrap">
                              {e.workDate}
                            </td>
                            <td className="px-3.5 py-2.5">
                              <div className="font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                                {e.ticketCode}
                              </div>
                              {e.notes && (
                                <div className="text-[11px] text-[var(--text-muted)] line-clamp-1">
                                  {e.notes}
                                </div>
                              )}
                            </td>
                            <td className="px-3.5 py-2.5 whitespace-nowrap">
                              {WORK_TYPE_LABELS[e.workType]}
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono font-semibold whitespace-nowrap">
                              {e.hoursActual.toFixed(1)}h
                            </td>
                            <td className="px-3.5 py-2.5 whitespace-nowrap">
                              <span
                                className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-medium ${meta.badgeClass}`}
                              >
                                {meta.label}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                      {!loading && entries.length === 0 && (
                        <tr>
                          <td
                            colSpan={5}
                            className="px-4 py-6 text-center text-[var(--text-muted)]"
                          >
                            Aún no hay registros para este consultor.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
