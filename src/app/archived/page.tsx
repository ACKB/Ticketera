'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { authFetch } from '@/lib/auth-client';
import { Archive, Search, GitBranch, Clock, ExternalLink } from 'lucide-react';

interface ArchivedTicket {
  id: string;
  code: string;
  title: string;
  org: string;
  module: string;
  type: 'REQ' | 'FUNC' | 'GUIA';
  updatedAt: string;
  billableHours?: number;
  realHours?: number;
}

export default function ArchivedPage() {
  const [role, setRole] = useState<'admin' | 'dispatcher' | 'consultant' | 'client'>('client');
  const [tickets, setTickets] = useState<ArchivedTicket[]>([]);
  const [orgs, setOrgs] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [orgFilter, setOrgFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    authFetch('/api/tickets?archived=true')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        if (data?.currentUser?.role) setRole(data.currentUser.role);
        setTickets(data?.tickets ?? []);
        setOrgs((data?.organizations ?? []).map((o: { name: string }) => o.name));
      })
      .finally(() => setLoading(false));
  }, []);

  const isManager = role === 'admin' || role === 'dispatcher';

  const filtered = tickets.filter((t) => {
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
            {orgs.length > 1 && (
              <select
                value={orgFilter}
                onChange={(e) => setOrgFilter(e.target.value)}
                className="px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--surface)]"
              >
                <option value="ALL">Todas las carteras</option>
                {orgs.map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
            )}
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden divide-y divide-[var(--border)]">
            {loading ? (
              <div className="p-8 text-center text-sm text-[var(--text-muted)]">
                Cargando tickets archivados...
              </div>
            ) : (
              filtered.map((t) => (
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
                        {t.org} · {t.updatedAt ? t.updatedAt.slice(0, 10) : ''}
                      </span>
                    </div>
                    <div className="text-sm font-medium truncate">{t.title}</div>
                  </div>
                  <div className="flex items-center gap-4 shrink-0 text-xs">
                    <div className="flex items-center gap-1 text-[var(--text-muted)]">
                      <Clock className="h-3.5 w-3.5" />
                      {isManager && (
                        <>
                          <span>Fact: <strong>{(t.billableHours ?? 0).toFixed(1)}h</strong></span>
                          <span className="opacity-60">/ Real: {(t.realHours ?? 0).toFixed(1)}h</span>
                        </>
                      )}
                      {role === 'consultant' && (
                        <span>Real: <strong>{(t.realHours ?? 0).toFixed(1)}h</strong></span>
                      )}
                      {role === 'client' && (
                        <span>Facturable: <strong>{(t.billableHours ?? 0).toFixed(1)}h</strong></span>
                      )}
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
              ))
            )}
            {!loading && filtered.length === 0 && (
              <div className="p-8 text-center text-sm text-[var(--text-muted)]">
                No tienes tickets archivados en tu cartera.
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
