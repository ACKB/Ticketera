'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { Archive, Search, GitBranch, Clock, ExternalLink } from 'lucide-react';

interface ArchivedTicket {
  id: string;
  code: string;
  title: string;
  org: string;
  module: string;
  type: 'REQ' | 'FUNC' | 'GUIA';
  closedAt: string;
  billableHours: number;
  realHours: number;
  currency: 'PEN' | 'USD' | 'CLP';
}

const ARCHIVED_MOCK: ArchivedTicket[] = [
  {
    id: 't-closed-101',
    code: 'TCK-101',
    title: 'Cierre de orden interna CO período 11',
    org: 'Metalpren PE',
    module: 'CO',
    type: 'FUNC',
    closedAt: '2026-12-10',
    billableHours: 2.5,
    realHours: 2.0,
    currency: 'PEN',
  },
  {
    id: 't-closed-098',
    code: 'TCK-098',
    title: 'Guía de usuario para carga masiva FI-GL',
    org: 'Metalpren CL',
    module: 'FI',
    type: 'GUIA',
    closedAt: '2026-12-04',
    billableHours: 1.5,
    realHours: 1.5,
    currency: 'CLP',
  },
  {
    id: 't-closed-094',
    code: 'TCK-094',
    title: 'Ajuste de estrategia de liberación MM pedidos',
    org: 'NGR',
    module: 'MM',
    type: 'REQ',
    closedAt: '2026-11-28',
    billableHours: 4.0,
    realHours: 3.5,
    currency: 'USD',
  },
];

export default function ArchivedPage() {
  const [query, setQuery] = useState('');
  const [orgFilter, setOrgFilter] = useState('ALL');

  const filtered = ARCHIVED_MOCK.filter((t) => {
    const matchesOrg = orgFilter === 'ALL' || t.org === orgFilter;
    const q = query.trim().toLowerCase();
    const matchesQ =
      !q ||
      t.code.toLowerCase().includes(q) ||
      t.title.toLowerCase().includes(q) ||
      t.module.toLowerCase().includes(q);
    return matchesOrg && matchesQ;
  });

  return (
    <AppShell>
      <div className="flex flex-col h-full overflow-hidden">
        <header className="px-4 md:px-6 h-14 border-b border-[var(--border)] bg-[var(--surface)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Archive className="h-5 w-5 text-indigo-600 shrink-0" />
            <h1 className="font-semibold text-base truncate">
              Tickets Archivados
            </h1>
            <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--surface-muted)] text-[var(--text-muted)]">
              {filtered.length}
            </span>
          </div>
          <p className="hidden sm:block text-xs text-[var(--text-muted)]">
            Los tickets cerrados se ocultan de la bandeja y del buscador global.
          </p>
        </header>

        <div className="p-4 md:p-6 space-y-4 overflow-y-auto flex-1">
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
            <GitBranch className="h-4 w-4 shrink-0" />
            <span>
              Si un cliente responde a un ticket cerrado, el sistema crea automáticamente un{' '}
              <strong>ticket nuevo vinculado</strong> (<code className="font-mono">parent_ticket_id</code>).
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar en tickets archivados (código, título, módulo)..."
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--surface)] focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <select
              value={orgFilter}
              onChange={(e) => setOrgFilter(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--surface)]"
            >
              <option value="ALL">Todas las carteras</option>
              <option value="Metalpren PE">Metalpren PE</option>
              <option value="Metalpren CL">Metalpren CL</option>
              <option value="NGR">NGR</option>
            </select>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden divide-y divide-[var(--border)]">
            {filtered.map((t) => (
              <div
                key={t.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[var(--surface-muted)]/60 transition-colors"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                      {t.code}
                    </span>
                    <span className="text-[11px] px-1.5 py-0.5 rounded bg-[var(--surface-muted)] font-medium">
                      {t.module}
                    </span>
                    <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-medium">
                      {t.type}
                    </span>
                    <span className="text-xs text-[var(--text-muted)]">
                      {t.org} · Cerrado {t.closedAt}
                    </span>
                  </div>
                  <div className="text-sm font-medium truncate">{t.title}</div>
                </div>
                <div className="flex items-center gap-4 shrink-0 text-xs">
                  <div className="flex items-center gap-1 text-[var(--text-muted)]">
                    <Clock className="h-3.5 w-3.5" />
                    <span>Fact: <strong>{t.billableHours.toFixed(1)}h</strong></span>
                    <span className="opacity-60">/ Real: {t.realHours.toFixed(1)}h</span>
                  </div>
                  <Link
                    href={`/tickets/${t.id}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[var(--border)] hover:bg-[var(--surface)] font-medium"
                  >
                    Ver
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            ))}
            {filtered.length === 0 && (
              <div className="p-8 text-center text-sm text-[var(--text-muted)]">
                No se encontraron tickets archivados con ese filtro.
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
