'use client';

import { useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { BarChart3, Download, Building2, Users } from 'lucide-react';

const CLIENT_ROWS = [
  { code: 'TCK-142', org: 'Metalpren PE', title: 'Error de imputación centro de costo CO', module: 'CO', billableHours: 2.5, currency: 'PEN', rate: 180 },
  { code: 'TCK-141', org: 'Metalpren CL', title: 'Diferencia tipo cambio cierre FI', module: 'FI', billableHours: 1.5, currency: 'CLP', rate: 45000 },
  { code: 'TCK-139', org: 'NGR', title: 'Nuevo reporte de stock valorizado MM', module: 'MM', billableHours: 4.0, currency: 'USD', rate: 65 },
];

const CONSULTANT_ROWS = [
  { name: 'Ana Torres', module: 'CO', tickets: 3, realHours: 5.5, currency: 'PEN', hourlyRate: 95 },
  { name: 'Carlos Vega', module: 'FI', tickets: 2, realHours: 3.0, currency: 'CLP', hourlyRate: 24000 },
  { name: 'Luis Ramos', module: 'MM', tickets: 2, realHours: 4.5, currency: 'USD', hourlyRate: 38 },
];

function fmt(amount: number, currency: string) {
  const locale = currency === 'PEN' ? 'es-PE' : currency === 'CLP' ? 'es-CL' : 'en-US';
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(amount);
}

export default function ReportsPage() {
  const [tab, setTab] = useState<'client' | 'internal'>('client');
  const [month, setMonth] = useState('2026-12');

  return (
    <AppShell>
      <div className="flex flex-col h-full overflow-hidden">
        <header className="px-4 md:px-6 h-14 border-b border-[var(--border)] bg-[var(--surface)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-indigo-600" />
            <h1 className="font-semibold text-base">Reportes Mensuales</h1>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-[var(--border)] bg-[var(--surface)]"
            />
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[var(--border)] hover:bg-[var(--surface-muted)]"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Exportar</span>
            </button>
          </div>
        </header>

        <div className="p-4 md:p-6 space-y-4 overflow-y-auto flex-1">
          <div className="inline-flex p-1 rounded-lg bg-[var(--surface-muted)] border border-[var(--border)]">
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
              Versión Cliente (Facturables)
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
              Versión Interna (Pago Consultores)
            </button>
          </div>

          {tab === 'client' ? (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[var(--surface-muted)] text-xs text-[var(--text-muted)]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Ticket</th>
                    <th className="px-4 py-3 font-medium">Cartera</th>
                    <th className="px-4 py-3 font-medium">Descripción</th>
                    <th className="px-4 py-3 font-medium">Módulo</th>
                    <th className="px-4 py-3 font-medium text-right">Horas aprobadas</th>
                    <th className="px-4 py-3 font-medium text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {CLIENT_ROWS.map((r) => (
                    <tr key={r.code} className="hover:bg-[var(--surface-muted)]/50">
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400">{r.code}</td>
                      <td className="px-4 py-3 text-xs">{r.org}</td>
                      <td className="px-4 py-3 font-medium">{r.title}</td>
                      <td className="px-4 py-3">
                        <span className="text-[11px] px-1.5 py-0.5 rounded bg-[var(--surface-muted)] font-medium">{r.module}</span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono">{r.billableHours.toFixed(1)}h</td>
                      <td className="px-4 py-3 text-right font-medium">{fmt(r.billableHours * r.rate, r.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[var(--surface-muted)] text-xs text-[var(--text-muted)]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Consultor</th>
                    <th className="px-4 py-3 font-medium">Módulo</th>
                    <th className="px-4 py-3 font-medium text-right">Tickets</th>
                    <th className="px-4 py-3 font-medium text-right">Horas reales</th>
                    <th className="px-4 py-3 font-medium text-right">Tarifa/h</th>
                    <th className="px-4 py-3 font-medium text-right">Pago estimado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {CONSULTANT_ROWS.map((c) => (
                    <tr key={c.name} className="hover:bg-[var(--surface-muted)]/50">
                      <td className="px-4 py-3 font-medium">{c.name}</td>
                      <td className="px-4 py-3">
                        <span className="text-[11px] px-1.5 py-0.5 rounded bg-[var(--surface-muted)] font-medium">{c.module}</span>
                      </td>
                      <td className="px-4 py-3 text-right">{c.tickets}</td>
                      <td className="px-4 py-3 text-right font-mono">{c.realHours.toFixed(1)}h</td>
                      <td className="px-4 py-3 text-right text-xs text-[var(--text-muted)]">{fmt(c.hourlyRate, c.currency)}</td>
                      <td className="px-4 py-3 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                        {fmt(c.realHours * c.hourlyRate, c.currency)}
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
