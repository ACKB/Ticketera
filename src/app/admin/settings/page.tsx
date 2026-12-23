'use client';

import { useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { Settings, Plus, CheckCircle2 } from 'lucide-react';

const DEFAULT_STATUSES = [
  { id: '1', name: 'Abierto', color: '#3b82f6', isClosed: false },
  { id: '2', name: 'En desarrollo', color: '#f59e0b', isClosed: false },
  { id: '3', name: 'Pruebas', color: '#8b5cf6', isClosed: false },
  { id: '4', name: 'Producción', color: '#10b981', isClosed: false },
  { id: '5', name: 'Cerrado', color: '#64748b', isClosed: true },
];

export default function AdminSettingsPage() {
  const [statuses, setStatuses] = useState(DEFAULT_STATUSES);
  const [newStatus, setNewStatus] = useState('');
  const [saved, setSaved] = useState(false);

  const addStatus = () => {
    const trimmed = newStatus.trim();
    if (!trimmed) return;
    setStatuses([
      ...statuses,
      { id: String(Date.now()), name: trimmed, color: '#6366f1', isClosed: false },
    ]);
    setNewStatus('');
  };

  return (
    <AppShell>
      <div className="flex flex-col h-full overflow-hidden">
        <header className="px-4 md:px-6 h-14 border-b border-[var(--border)] bg-[var(--surface)] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Settings className="h-5 w-5 text-indigo-600" />
            <h1 className="font-semibold text-base">Ajustes y Estados (workflow_statuses)</h1>
          </div>
          <button
            type="button"
            onClick={() => {
              setSaved(true);
              setTimeout(() => setSaved(false), 2500);
            }}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium"
          >
            Guardar
          </button>
        </header>

        <div className="p-4 md:p-6 space-y-5 overflow-y-auto flex-1 max-w-3xl">
          {saved && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4" />
              Ajustes guardados (demo local).
            </div>
          )}

          <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
            <div>
              <h2 className="font-semibold text-sm">Estados del flujo (SAP Preset)</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Los estados marcados como <strong>cerrado</strong> se ocultan automáticamente de la bandeja y pasan a <code className="font-mono">/archived</code>.
              </p>
            </div>

            <div className="space-y-2">
              {statuses.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/40 text-sm"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="h-3 w-3 rounded-full shrink-0"
                      style={{ backgroundColor: s.color }}
                    />
                    <span className="font-medium">{s.name}</span>
                  </div>
                  <span className="text-xs text-[var(--text-muted)]">
                    {s.isClosed ? 'Archiva ticket' : 'Activo en bandeja'}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex gap-2 pt-1">
              <input
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value)}
                placeholder="Nuevo estado (ej. Esperando cliente)"
                className="flex-1 px-3 py-2 rounded-lg border border-[var(--border)] bg-transparent text-sm"
              />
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
