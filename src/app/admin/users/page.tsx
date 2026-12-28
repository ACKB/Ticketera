'use client';

import { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { authFetch } from '@/lib/auth-client';
import { Users, KeyRound, Link2, CheckCircle2, UserPlus, X } from 'lucide-react';

interface UserRow {
  id: string;
  full_name: string;
  company: string | null;
  job_title: string | null;
  email: string;
  role: 'admin' | 'dispatcher' | 'consultant' | 'client';
  modules: string[];
  currency: string;
  hourly_rate: number;
  timezone: string;
  work_start_time?: string;
  work_end_time?: string;
}

export default function AdminUsersPage() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRow['role']>('client');
  const [modules, setModules] = useState('CO, FI');
  const [currency, setCurrency] = useState<'PEN' | 'USD' | 'CLP'>('PEN');
  const [hourlyRate, setHourlyRate] = useState(0);
  const [timezone, setTimezone] = useState('America/Lima');

  const loadUsers = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/users');
      if (!res.ok) return;
      const data = await res.json();
      setUsers(data?.users ?? []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 5000);
  };

  const triggerAccess = async (userId: string, userName: string, mode: 'temp' | 'link') => {
    const res = await authFetch('/api/users', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, mode }),
    });
    const data = await res.json();
    if (!res.ok || !data?.ok) {
      flash(data?.error ?? 'Error al generar acceso.');
      return;
    }
    if (mode === 'temp') {
      flash(`Clave temporal guardada para ${userName}: ${data.tempPassword}`);
    } else {
      flash(`Enlace directo generado para ${userName} (token válido 24h): /login?access=${data.token}`);
    }
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !company.trim()) return;
    const res = await authFetch('/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name.trim(),
        company: company.trim(),
        jobTitle: jobTitle.trim(),
        email: email.trim(),
        role,
        modules: modules.split(',').map((m) => m.trim().toUpperCase()).filter(Boolean),
        currency,
        hourlyRate: Number(hourlyRate) || 0,
        timezone,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data?.user) {
      flash(data?.error ?? 'Error al crear usuario.');
      return;
    }
    setUsers((prev) => [data.user, ...prev]);
    flash(`Guardado en Supabase: ${data.user.full_name} - ${data.user.company} - ${data.user.job_title}`);
    setShowForm(false);
    setName('');
    setCompany('');
    setJobTitle('');
    setEmail('');
  };

  return (
    <AppShell>
      <div className="flex flex-col h-full overflow-hidden">
        <header className="px-4 md:px-6 h-14 border-b border-[var(--border)] bg-[var(--surface)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Users className="h-5 w-5 text-indigo-600 shrink-0" />
            <h1 className="font-semibold text-sm sm:text-base truncate">
              Usuarios, Clientes y Empleados
            </h1>
          </div>
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium shrink-0"
          >
            {showForm ? <X className="h-3.5 w-3.5" /> : <UserPlus className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{showForm ? 'Cancelar' : 'Nuevo usuario / cliente'}</span>
            <span className="sm:hidden">{showForm ? 'Cerrar' : 'Nuevo'}</span>
          </button>
        </header>

        <div className="p-4 md:p-6 space-y-4 overflow-y-auto flex-1">
          {notice && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2 break-all">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {showForm && (
            <form
              onSubmit={handleAddUser}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 md:p-5 space-y-4"
            >
              <div className="text-sm font-semibold">Registrar nuevo usuario / cliente / empleado (Supabase)</div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <label className="space-y-1 text-xs">
                  <span className="font-medium">Nombre completo *</span>
                  <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej. Armando Koo" className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-transparent text-sm" />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-medium">Empresa *</span>
                  <input required value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Ej. Soindus / Metalpren" className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-transparent text-sm" />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-medium">Cargo visible</span>
                  <input value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} placeholder="Ej. Consultor / Jefe TI" className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-transparent text-sm" />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-medium">Correo</span>
                  <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nombre@empresa.com" className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-transparent text-sm" />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-medium">Rol en sistema</span>
                  <select value={role} onChange={(e) => setRole(e.target.value as UserRow['role'])} className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm">
                    <option value="client">Cliente</option>
                    <option value="consultant">Consultor</option>
                    <option value="dispatcher">Gestor (Dispatcher)</option>
                    <option value="admin">Admin</option>
                  </select>
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-medium">Módulos SAP</span>
                  <input value={modules} onChange={(e) => setModules(e.target.value)} placeholder="CO, FI, MM" className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-transparent text-sm font-mono" />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-medium">Moneda</span>
                  <select value={currency} onChange={(e) => setCurrency(e.target.value as 'PEN' | 'USD' | 'CLP')} className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm">
                    <option value="PEN">PEN (S/)</option>
                    <option value="USD">USD ($)</option>
                    <option value="CLP">CLP ($)</option>
                  </select>
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-medium">Tarifa / hora</span>
                  <input type="number" min={0} value={hourlyRate} onChange={(e) => setHourlyRate(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-transparent text-sm font-mono" />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-medium">Zona horaria</span>
                  <select value={timezone} onChange={(e) => setTimezone(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm">
                    <option value="America/Lima">America/Lima</option>
                    <option value="America/Santiago">America/Santiago</option>
                    <option value="America/Bogota">America/Bogota</option>
                  </select>
                </label>
              </div>
              <div className="flex justify-end">
                <button type="submit" className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium">
                  Guardar usuario
                </button>
              </div>
            </form>
          )}

          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[var(--surface-muted)] text-xs text-[var(--text-muted)]">
                <tr>
                  <th className="px-4 py-3 font-medium">Nombre - Empresa - Rol</th>
                  <th className="px-4 py-3 font-medium">Sistema</th>
                  <th className="px-4 py-3 font-medium">Módulos</th>
                  <th className="px-4 py-3 font-medium">Tarifa / Moneda</th>
                  <th className="px-4 py-3 font-medium">Zona y Horario</th>
                  <th className="px-4 py-3 font-medium text-right">Acceso sin correo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-xs text-[var(--text-muted)]">
                      Cargando usuarios desde Supabase...
                    </td>
                  </tr>
                ) : (
                  users.map((u) => (
                    <tr key={u.id} className="hover:bg-[var(--surface-muted)]/50">
                      <td className="px-4 py-3">
                        <div className="font-medium">
                          {[u.full_name, u.company, u.job_title || u.role].filter(Boolean).join(' - ')}
                        </div>
                        <div className="text-xs text-[var(--text-muted)]">{u.email}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-medium capitalize">
                          {u.role}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex gap-1 flex-wrap">
                          {(u.modules ?? []).map((m) => (
                            <span key={m} className="text-[11px] px-1.5 py-0.5 rounded bg-[var(--surface-muted)] font-mono">
                              {m}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs font-mono">
                        {Number(u.hourly_rate) > 0 ? `${u.currency} ${u.hourly_rate}/h` : '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--text-muted)]">
                        <div>{u.timezone}</div>
                        <div>
                          {String(u.work_start_time ?? '09:00').slice(0, 5)}–{String(u.work_end_time ?? '18:00').slice(0, 5)}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => triggerAccess(u.id, u.full_name, 'temp')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[var(--border)] hover:bg-[var(--surface-muted)] text-xs font-medium"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            Clave
                          </button>
                          <button
                            type="button"
                            onClick={() => triggerAccess(u.id, u.full_name, 'link')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[var(--border)] hover:bg-[var(--surface-muted)] text-xs font-medium"
                          >
                            <Link2 className="h-3.5 w-3.5" />
                            Enlace
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
