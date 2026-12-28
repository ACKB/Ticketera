'use client';

import { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { authFetch } from '@/lib/auth-client';
import { Settings, Plus, CheckCircle2, Trash2 } from 'lucide-react';

interface WorkflowStatusRow {
  id: string;
  code: string;
  label: string;
  color: string;
  is_closed: boolean;
  sort_order: number;
}

export default function AdminSettingsPage() {
  const [companyName, setCompanyName] = useState('');
  const [ticketPrefix, setTicketPrefix] = useState('TCK');
  const [primaryColor, setPrimaryColor] = useState('#4f46e5');
  const [statuses, setStatuses] = useState<WorkflowStatusRow[]>([]);
  const [newStatus, setNewStatus] = useState('');
  const [newColor, setNewColor] = useState('#6366f1');
  const [newIsClosed, setNewIsClosed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadSettings = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/settings');
      if (!res.ok) return;
      const data = await res.json();
      if (data?.settings) {
        setCompanyName(data.settings.company_name ?? '');
        setTicketPrefix(data.settings.ticket_prefix ?? 'TCK');
        setPrimaryColor(data.settings.primary_color ?? '#4f46e5');
      }
      setStatuses(data?.statuses ?? []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSettings();
  }, []);

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3500);
  };

  const saveBranding = async () => {
    const res = await authFetch('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        company_name: companyName,
        ticket_prefix: ticketPrefix,
        primary_color: primaryColor,
      }),
    });
    const data = await res.json();
    if (res.ok && data?.ok) flash('Ajustes guardados en Supabase.');
    else flash(data?.error ?? 'Error al guardar ajustes.');
  };

  const addStatus = async () => {
    const trimmed = newStatus.trim();
    if (!trimmed) return;
    const res = await authFetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        label: trimmed,
        color: newColor,
        is_closed: newIsClosed,
      }),
    });
    const data = await res.json();
    if (res.ok && data?.status) {
      setStatuses((prev) => [...prev, data.status]);
      setNewStatus('');
      setNewIsClosed(false);
      flash(`Estado "${data.status.label}" guardado en Supabase.`);
    } else {
      flash(data?.error ?? 'No se pudo agregar el estado.');
    }
  };

  const toggleClosed = async (row: WorkflowStatusRow) => {
    const res = await authFetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: row.id, is_closed: !row.is_closed }),
    });
    const data = await res.json();
    if (res.ok && data?.status) {
      setStatuses((prev) => prev.map((s) => (s.id === row.id ? data.status : s)));
      flash(`Estado "${row.label}" actualizado.`);
    }
  };

  const removeStatus = async (row: WorkflowStatusRow) => {
    const res = await authFetch(`/api/settings?id=${encodeURIComponent(row.id)}`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (res.ok && data?.ok) {
      setStatuses((prev) => prev.filter((s) => s.id !== row.id));
      flash(`Estado "${row.label}" eliminado.`);
    } else {
      flash(data?.error ?? 'No se pudo eliminar.');
    }
  };

  return (
    <AppShell>
      <div className="flex flex-col h-full overflow-hidden">
        <header className="px-4 md:px-6 h-14 border-b border-[var(--border)] bg-[var(--surface)] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Settings className="h-5 w-5 text-indigo-600 shrink-0" />
            <h1 className="font-semibold text-sm sm:text-base truncate">
              Ajustes y Estados (workflow_statuses)
            </h1>
          </div>
          <button
            type="button"
            onClick={saveBranding}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium shrink-0"
          >
            Guardar
          </button>
        </header>

        <div className="p-4 md:p-6 space-y-5 overflow-y-auto flex-1 max-w-3xl">
          {notice && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
            <h2 className="font-semibold text-sm">Marca de la instancia</h2>
            <div className="grid sm:grid-cols-3 gap-3">
              <label className="space-y-1 text-xs sm:col-span-2">
                <span className="font-medium text-[var(--text-muted)]">Nombre</span>
                <input
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-transparent text-sm"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-medium text-[var(--text-muted)]">Prefijo</span>
                <input
                  value={ticketPrefix}
                  onChange={(e) => setTicketPrefix(e.target.value.toUpperCase())}
                  maxLength={6}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-transparent text-sm font-mono"
                />
              </label>
            </div>
          </section>

          <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
            <div>
              <h2 className="font-semibold text-sm">Estados del flujo (persistidos en Supabase)</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Los estados marcados como <strong>cerrado</strong> se ocultan automáticamente de la bandeja y pasan a <code className="font-mono">/archived</code>.
              </p>
            </div>

            <div className="space-y-2">
              {loading ? (
                <div className="text-xs text-[var(--text-muted)] py-3">Cargando estados...</div>
              ) : (
                statuses.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/40 text-sm"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="h-3 w-3 rounded-full shrink-0"
                        style={{ backgroundColor: s.color }}
                      />
                      <span className="font-medium truncate">{s.label}</span>
                      <span className="text-[10px] font-mono text-[var(--text-muted)]">{s.code}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleClosed(s)}
                        className="text-[11px] px-2 py-1 rounded border border-[var(--border)] hover:bg-[var(--surface)] text-[var(--text-muted)]"
                      >
                        {s.is_closed ? 'Archiva ticket' : 'Activo'}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeStatus(s)}
                        aria-label={`Eliminar ${s.label}`}
                        className="p-1 rounded hover:bg-rose-500/15 text-[var(--text-muted)] hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <input
                type="color"
                value={newColor}
                onChange={(e) => setNewColor(e.target.value)}
                className="h-9 w-10 rounded border border-[var(--border)] cursor-pointer bg-transparent"
              />
              <input
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value)}
                placeholder="Nuevo estado (ej. Esperando cliente)"
                className="flex-1 min-w-[180px] px-3 py-2 rounded-lg border border-[var(--border)] bg-transparent text-sm"
              />
              <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)] px-2">
                <input
                  type="checkbox"
                  checked={newIsClosed}
                  onChange={(e) => setNewIsClosed(e.target.checked)}
                />
                Cierra
              </label>
              <button
                type="button"
                onClick={addStatus}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-[var(--border)] hover:bg-[var(--surface-muted)] text-sm font-medium"
              >
                <Plus className="h-4 w-4" />
                Agregar
              </button>
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
