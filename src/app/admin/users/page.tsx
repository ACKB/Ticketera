'use client';

import { useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { Users, KeyRound, Link2, CheckCircle2 } from 'lucide-react';

interface DemoUser {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'dispatcher' | 'consultant' | 'client';
  modules: string[];
  currency: 'PEN' | 'USD' | 'CLP';
  hourlyRate: number;
  timezone: string;
  workHours: string;
}

const USERS_MOCK: DemoUser[] = [
  { id: 'u1', name: 'Admin Gestor', email: 'admin@empresa.com', role: 'admin', modules: ['ALL'], currency: 'PEN', hourlyRate: 0, timezone: 'America/Lima', workHours: '09:00–18:00' },
  { id: 'u2', name: 'Ana Torres', email: 'ana.torres@empresa.com', role: 'consultant', modules: ['CO', 'FI'], currency: 'PEN', hourlyRate: 95, timezone: 'America/Lima', workHours: '09:00–18:00' },
  { id: 'u3', name: 'Carlos Vega', email: 'carlos.vega@empresa.com', role: 'consultant', modules: ['FI', 'SD'], currency: 'CLP', hourlyRate: 24000, timezone: 'America/Santiago', workHours: '09:00–17:30' },
  { id: 'u4', name: 'Luis Ramos', email: 'luis.ramos@empresa.com', role: 'consultant', modules: ['MM', 'ABAP'], currency: 'USD', hourlyRate: 38, timezone: 'America/Lima', workHours: '08:30–17:30' },
];

export default function AdminUsersPage() {
  const [notice, setNotice] = useState<string | null>(null);

  const triggerAccess = (userName: string, mode: 'temp' | 'link') => {
    setNotice(
      mode === 'temp'
        ? `Clave temporal generada para ${userName} (demo local).`
        : `Enlace directo de acceso copiado para ${userName} (demo local).`
    );
    setTimeout(() => setNotice(null), 3500);
  };

  return (
    <AppShell>
      <div className="flex flex-col h-full overflow-hidden">
        <header className="px-4 md:px-6 h-14 border-b border-[var(--border)] bg-[var(--surface)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-indigo-600" />
            <h1 className="font-semibold text-base">Usuarios y Acceso sin Correo</h1>
          </div>
        </header>

        <div className="p-4 md:p-6 space-y-4 overflow-y-auto flex-1">
          {notice && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[var(--surface-muted)] text-xs text-[var(--text-muted)]">
                <tr>
                  <th className="px-4 py-3 font-medium">Usuario</th>
                  <th className="px-4 py-3 font-medium">Rol</th>
                  <th className="px-4 py-3 font-medium">Módulos</th>
                  <th className="px-4 py-3 font-medium">Tarifa / Moneda</th>
                  <th className="px-4 py-3 font-medium">Zona y Horario</th>
                  <th className="px-4 py-3 font-medium text-right">Acceso sin correo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {USERS_MOCK.map((u) => (
                  <tr key={u.id} className="hover:bg-[var(--surface-muted)]/50">
                    <td className="px-4 py-3">
                      <div className="font-medium">{u.name}</div>
                      <div className="text-xs text-[var(--text-muted)]">{u.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-medium capitalize">
                        {u.role}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex gap-1 flex-wrap">
                        {u.modules.map((m) => (
                          <span key={m} className="text-[11px] px-1.5 py-0.5 rounded bg-[var(--surface-muted)] font-mono">
                            {m}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs font-mono">
                      {u.hourlyRate > 0 ? `${u.currency} ${u.hourlyRate}/h` : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--text-muted)]">
                      <div>{u.timezone}</div>
                      <div>{u.workHours}</div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => triggerAccess(u.name, 'temp')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[var(--border)] hover:bg-[var(--surface-muted)] text-xs font-medium"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          Clave
                        </button>
                        <button
                          type="button"
                          onClick={() => triggerAccess(u.name, 'link')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[var(--border)] hover:bg-[var(--surface-muted)] text-xs font-medium"
                        >
                          <Link2 className="h-3.5 w-3.5" />
                          Enlace
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
