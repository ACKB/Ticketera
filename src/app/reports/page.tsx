'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { authFetch } from '@/lib/auth-client';
import {
  APPROVAL_STATUS_META,
  calculateTicketMargin,
  formatCurrency,
  formatSignedHours,
  type TicketMarginSummary,
} from '@/lib/hours';
import type { ApprovalStatus, ManagerTicketHoursRecord } from '@/lib/types';
import {
  BarChart3,
  Download,
  Building2,
  Users,
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  Pencil,
} from 'lucide-react';

interface MarginRow extends ManagerTicketHoursRecord {
  margin: TicketMarginSummary;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function ReportsPage() {
  const [tab, setTab] = useState<'margin' | 'client' | 'internal'>('margin');
  const [month, setMonth] = useState('2026-12');
  const [rows, setRows] = useState<MarginRow[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBillable, setEditBillable] = useState(0);
  const [editActual, setEditActual] = useState(0);
  const [editReason, setEditReason] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const loadRows = useCallback(async () => {
    const res = await authFetch('/api/time-entries');
    if (!res.ok) return;
    const data = await res.json();
    if (data?.tickets) {
      setRows(data.tickets as MarginRow[]);
    }
  }, []);

  useEffect(() => {
    loadRows();
  }, [loadRows]);

  const totals = rows.reduce(
    (acc, r) => ({
      estimated: acc.estimated + r.estimatedHours,
      actual: acc.actual + r.hoursActual,
      billable: acc.billable + r.hoursBillable,
      net: acc.net + r.margin.netMarginHours,
      alerts: acc.alerts + (r.margin.isMarginReduced ? 1 : 0),
    }),
    { estimated: 0, actual: 0, billable: 0, net: 0, alerts: 0 }
  );

  const handleReview = async (
    ticketId: string,
    status: ApprovalStatus,
    overrides?: { hoursActual?: number; hoursBillable?: number; adjustmentReason?: string }
  ) => {
    const res = await authFetch('/api/time-entries', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ticketId,
        approvalStatus: status,
        ...overrides,
      }),
    });
    const data = await res.json();
    if (res.ok && data?.ticket) {
      const updatedMargin = calculateTicketMargin({
        estimatedHours: data.ticket.estimatedHours,
        hoursActual: data.ticket.hoursActual,
        hoursBillable: data.ticket.hoursBillable,
        clientRate: data.ticket.clientRate,
        consultantRate: data.ticket.consultantRate,
        currency: data.ticket.currency,
      });
      setRows((prev) =>
        prev.map((r) =>
          r.id === data.ticket.id ? { ...data.ticket, margin: updatedMargin } : r
        )
      );
      setEditingId(null);
      setNotice(
        `${data.ticket.code} marcado como ${APPROVAL_STATUS_META[status].label}.`
      );
      setTimeout(() => setNotice(null), 3000);
    }
  };

  const handleExportCsv = () => {
    if (tab === 'margin') {
      downloadCsv(
        `ticketera-margen-${month}.csv`,
        [
          'Ticket',
          'Cartera',
          'Consultor',
          'Estimadas',
          'Reales Consultor',
          'Facturadas Cliente',
          'Ganancia Neta (h)',
          'Moneda',
          'Ganancia Neta ($)',
          'Estado',
          'Alerta',
        ],
        rows.map((r) => [
          r.code,
          r.org,
          r.consultantName,
          r.estimatedHours.toFixed(1),
          r.hoursActual.toFixed(1),
          r.hoursBillable.toFixed(1),
          r.margin.netMarginHours.toFixed(1),
          r.currency,
          (r.margin.netMarginAmount ?? 0).toFixed(2),
          APPROVAL_STATUS_META[r.approvalStatus].label,
          r.margin.status === 'loss'
            ? 'Pérdida'
            : r.margin.status === 'warning'
            ? 'Bajó vs estimado'
            : 'Saludable',
        ])
      );
      return;
    }

    if (tab === 'client') {
      downloadCsv(
        `ticketera-cliente-${month}.csv`,
        ['Ticket', 'Cartera', 'Descripción', 'Módulo', 'Horas facturadas', 'Moneda', 'Tarifa/h', 'Total'],
        rows.map((r) => [
          r.code,
          r.org,
          r.title,
          r.module,
          r.hoursBillable.toFixed(1),
          r.currency,
          r.clientRate,
          (r.hoursBillable * r.clientRate).toFixed(2),
        ])
      );
      return;
    }

    downloadCsv(
      `ticketera-interno-consultores-${month}.csv`,
      ['Consultor', 'Ticket', 'Módulo', 'Horas reales', 'Moneda', 'Tarifa/h', 'Pago estimado'],
      rows.map((r) => [
        r.consultantName,
        r.code,
        r.module,
        r.hoursActual.toFixed(1),
        r.currency,
        r.consultantRate,
        (r.hoursActual * r.consultantRate).toFixed(2),
      ])
    );
  };

  return (
    <AppShell>
      <div className="flex flex-col h-full overflow-hidden">
        <header className="px-4 md:px-6 h-14 border-b border-[var(--border)] bg-[var(--surface)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <BarChart3 className="h-5 w-5 text-indigo-600 shrink-0" />
            <h1 className="font-semibold text-sm sm:text-base truncate">
              Reportes Mensuales y Margen
            </h1>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-[var(--border)] bg-[var(--surface)]"
            />
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Exportar CSV/Excel</span>
              <span className="sm:hidden">CSV</span>
            </button>
          </div>
        </header>

        <div className="p-4 md:p-6 space-y-4 overflow-y-auto flex-1">
          {notice && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-[var(--surface-muted)] border border-[var(--border)] w-fit">
            <button
              type="button"
              onClick={() => setTab('margin')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                tab === 'margin'
                  ? 'bg-[var(--surface)] shadow-sm text-[var(--text)]'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              <TrendingUp className="h-3.5 w-3.5" />
              Control de Margen (Admin)
            </button>
            <button
              type="button"
              onClick={() => setTab('client')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                tab === 'client'
                  ? 'bg-[var(--surface)] shadow-sm text-[var(--text)]'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              <Building2 className="h-3.5 w-3.5" />
              Versión Cliente
            </button>
            <button
              type="button"
              onClick={() => setTab('internal')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                tab === 'internal'
                  ? 'bg-[var(--surface)] shadow-sm text-[var(--text)]'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Pago Consultores
            </button>
          </div>

          {tab === 'margin' && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5">
                  <div className="text-[11px] text-[var(--text-muted)]">Estimadas</div>
                  <div className="text-xl font-bold font-mono mt-0.5">
                    {totals.estimated.toFixed(1)} h
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5">
                  <div className="text-[11px] text-[var(--text-muted)]">Reales Consultor</div>
                  <div className="text-xl font-bold font-mono mt-0.5">
                    {totals.actual.toFixed(1)} h
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5">
                  <div className="text-[11px] text-[var(--text-muted)]">Facturadas Cliente</div>
                  <div className="text-xl font-bold font-mono mt-0.5">
                    {totals.billable.toFixed(1)} h
                  </div>
                </div>
                <div
                  className={`rounded-xl border p-3.5 ${
                    totals.net < 0
                      ? 'border-rose-500/40 bg-rose-500/10'
                      : totals.alerts > 0
                      ? 'border-amber-500/40 bg-amber-500/10'
                      : 'border-emerald-500/30 bg-emerald-500/10'
                  }`}
                >
                  <div className="text-[11px] text-[var(--text-muted)] flex items-center justify-between">
                    <span>Ganancia Neta (h)</span>
                    {totals.alerts > 0 && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                        <AlertTriangle className="h-3 w-3" />
                        {totals.alerts} alerta{totals.alerts === 1 ? '' : 's'}
                      </span>
                    )}
                  </div>
                  <div className="text-xl font-bold font-mono mt-0.5">
                    {formatSignedHours(totals.net)}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-x-auto">
                <table className="w-full text-xs sm:text-sm text-left">
                  <thead className="bg-[var(--surface-muted)] text-xs text-[var(--text-muted)]">
                    <tr>
                      <th className="px-4 py-3 font-medium">Ticket / Cartera</th>
                      <th className="px-3 py-3 font-medium text-right">Estimadas</th>
                      <th className="px-3 py-3 font-medium text-right">Reales Consultor</th>
                      <th className="px-3 py-3 font-medium text-right">Facturadas Cliente</th>
                      <th className="px-3 py-3 font-medium text-right">Ganancia Neta</th>
                      <th className="px-3 py-3 font-medium">Estado</th>
                      <th className="px-4 py-3 font-medium text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {rows.map((r) => {
                      const statusMeta = APPROVAL_STATUS_META[r.approvalStatus];
                      const isEditing = editingId === r.id;
                      const rowBg =
                        r.margin.status === 'loss'
                          ? 'bg-rose-500/5'
                          : r.margin.status === 'warning'
                          ? 'bg-amber-500/5'
                          : '';
                      return (
                        <tr key={r.id} className={`${rowBg} hover:bg-[var(--surface-muted)]/50`}>
                          <td className="px-4 py-3">
                            <Link
                              href={`/tickets/${r.id}`}
                              className="font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                            >
                              {r.code}
                            </Link>
                            <div className="text-xs font-medium">{r.title}</div>
                            <div className="text-[11px] text-[var(--text-muted)]">
                              {r.org} · {r.consultantName}
                            </div>
                            {r.adjustmentReason && (
                              <div className="text-[10px] text-sky-700 dark:text-sky-300 mt-0.5">
                                Ajuste: {r.adjustmentReason}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3 text-right font-mono">
                            {r.estimatedHours.toFixed(1)}h
                          </td>
                          <td className="px-3 py-3 text-right font-mono">
                            {isEditing ? (
                              <input
                                type="number"
                                step={0.25}
                                value={editActual}
                                onChange={(e) => setEditActual(Number(e.target.value))}
                                className="w-16 px-1.5 py-1 rounded border border-[var(--border)] bg-[var(--surface)] text-right text-xs"
                              />
                            ) : (
                              <span
                                className={
                                  r.margin.isOverEstimate
                                    ? 'text-amber-700 dark:text-amber-300 font-semibold'
                                    : ''
                                }
                              >
                                {r.hoursActual.toFixed(1)}h
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-3 text-right font-mono">
                            {isEditing ? (
                              <input
                                type="number"
                                step={0.5}
                                value={editBillable}
                                onChange={(e) => setEditBillable(Number(e.target.value))}
                                className="w-16 px-1.5 py-1 rounded border border-[var(--border)] bg-[var(--surface)] text-right text-xs"
                              />
                            ) : (
                              <span>{r.hoursBillable.toFixed(1)}h</span>
                            )}
                          </td>
                          <td className="px-3 py-3 text-right font-mono">
                            <div
                              className={`font-semibold ${
                                r.margin.status === 'loss'
                                  ? 'text-rose-700 dark:text-rose-300'
                                  : r.margin.status === 'warning'
                                  ? 'text-amber-700 dark:text-amber-300'
                                  : 'text-emerald-700 dark:text-emerald-300'
                              }`}
                            >
                              {formatSignedHours(r.margin.netMarginHours)}
                            </div>
                            {r.margin.netMarginAmount !== undefined && (
                              <div className="text-[11px] text-[var(--text-muted)]">
                                {formatCurrency(r.margin.netMarginAmount, r.currency)}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex flex-col gap-1 items-start">
                              <span
                                className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-medium ${statusMeta.badgeClass}`}
                              >
                                {statusMeta.label}
                              </span>
                              {r.margin.isMarginReduced && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                                  <AlertTriangle className="h-3 w-3" />
                                  {r.margin.status === 'loss' ? 'Pérdida' : 'Bajó vs est.'}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right">
                            {isEditing ? (
                              <div className="space-y-1.5 min-w-[160px]">
                                <input
                                  value={editReason}
                                  onChange={(e) => setEditReason(e.target.value)}
                                  placeholder="Motivo del ajuste..."
                                  className="w-full px-2 py-1 rounded border border-[var(--border)] bg-[var(--surface)] text-[11px]"
                                />
                                <div className="flex justify-end gap-1">
                                  <button
                                    type="button"
                                    onClick={() => setEditingId(null)}
                                    className="px-2 py-1 rounded border border-[var(--border)] text-[11px]"
                                  >
                                    Cancelar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleReview(r.id, 'adjusted', {
                                        hoursActual: editActual,
                                        hoursBillable: editBillable,
                                        adjustmentReason: editReason,
                                      })
                                    }
                                    className="px-2 py-1 rounded bg-indigo-600 text-white text-[11px] font-medium"
                                  >
                                    Guardar
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleReview(r.id, 'approved')}
                                  className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-medium"
                                >
                                  Aprobar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingId(r.id);
                                    setEditActual(r.hoursActual);
                                    setEditBillable(r.hoursBillable);
                                    setEditReason(r.adjustmentReason ?? '');
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--border)] hover:bg-[var(--surface-muted)] text-[11px] font-medium"
                                >
                                  <Pencil className="h-3 w-3" />
                                  Ajustar
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {tab === 'client' && (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[var(--surface-muted)] text-xs text-[var(--text-muted)]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Ticket</th>
                    <th className="px-4 py-3 font-medium">Cartera</th>
                    <th className="px-4 py-3 font-medium">Descripción</th>
                    <th className="px-4 py-3 font-medium">Módulo</th>
                    <th className="px-4 py-3 font-medium text-right">Horas facturadas</th>
                    <th className="px-4 py-3 font-medium text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {rows.map((r) => (
                    <tr key={r.id} className="hover:bg-[var(--surface-muted)]/50">
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400">{r.code}</td>
                      <td className="px-4 py-3 text-xs">{r.org}</td>
                      <td className="px-4 py-3 font-medium">{r.title}</td>
                      <td className="px-4 py-3">
                        <span className="text-[11px] px-1.5 py-0.5 rounded bg-[var(--surface-muted)] font-medium">{r.module}</span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono">{r.hoursBillable.toFixed(1)}h</td>
                      <td className="px-4 py-3 text-right font-medium">
                        {formatCurrency(r.hoursBillable * r.clientRate, r.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'internal' && (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[var(--surface-muted)] text-xs text-[var(--text-muted)]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Consultor</th>
                    <th className="px-4 py-3 font-medium">Ticket</th>
                    <th className="px-4 py-3 font-medium">Módulo</th>
                    <th className="px-4 py-3 font-medium text-right">Horas reales</th>
                    <th className="px-4 py-3 font-medium text-right">Tarifa/h</th>
                    <th className="px-4 py-3 font-medium text-right">Pago estimado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {rows.map((r) => (
                    <tr key={r.id} className="hover:bg-[var(--surface-muted)]/50">
                      <td className="px-4 py-3 font-medium">{r.consultantName}</td>
                      <td className="px-4 py-3 font-mono text-xs">{r.code}</td>
                      <td className="px-4 py-3">
                        <span className="text-[11px] px-1.5 py-0.5 rounded bg-[var(--surface-muted)] font-medium">{r.module}</span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono">{r.hoursActual.toFixed(1)}h</td>
                      <td className="px-4 py-3 text-right text-xs text-[var(--text-muted)]">
                        {formatCurrency(r.consultantRate, r.currency)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(r.hoursActual * r.consultantRate, r.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
