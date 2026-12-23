'use client';

import { useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { Users, KeyRound, Link2, CheckCircle2, UserPlus, X } from 'lucide-react';

interface DemoUser {
  id: string;
  name: string;
  company: string;
  jobTitle: string;
  email: string;
  role: 'admin' | 'dispatcher' | 'consultant' | 'client';
  modules: string[];
  currency: 'PEN' | 'USD' | 'CLP';
  hourlyRate: number;
  timezone: string;
  workHours: string;
}

const USERS_INITIAL: DemoUser[] = [
  { id: 'u1', name: 'Armando Koo', company: 'Soindus', jobTitle: 'Consultor', email: 'armando.koo@soindus.com', role: 'consultant', modules: ['CO', 'FI'], currency: 'PEN', hourlyRate: 95, timezone: 'America/Lima', workHours: '09:00–18:00' },
  { id: 'u2', name: 'Rudi Ulloa', company: 'Metalpren', jobTitle: 'Jefe TI', email: 'rudi.ulloa@metalpren.pe', role: 'client', modules: ['CO', 'FI', 'MM'], currency: 'PEN', hourlyRate: 0, timezone: 'America/Lima', workHours: '09:00–18:00' },
  { id: 'u3', name: 'Carlos Vega', company: 'Soindus', jobTitle: 'Consultor FI', email: 'carlos.vega@soindus.com', role: 'consultant', modules: ['FI', 'SD'], currency: 'CLP', hourlyRate: 24000, timezone: 'America/Santiago', workHours: '09:00–17:30' },
  { id: 'u4', name: 'Luis Ramos', company: 'Soindus', jobTitle: 'Consultor MM', email: 'luis.ramos@soindus.com', role: 'consultant', modules: ['MM', 'ABAP'], currency: 'USD', hourlyRate: 38, timezone: 'America/Lima', workHours: '08:30–17:30' },
];

export default function AdminUsersPage() {
  const [users, setUsers] = useState<DemoUser[]>(USERS_INITIAL);
  const [notice, setNotice] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<DemoUser['role']>('client');
  const [modules, setModules] = useState('CO, FI');
  const [currency, setCurrency] = useState<DemoUser['currency']>('PEN');
  const [hourlyRate, setHourlyRate] = useState(0);
  const [timezone, setTimezone] = useState('America/Lima');

  const triggerAccess = (userName: string, mode: 'temp' | 'link') => {
    setNotice(
      mode === 'temp'
        ? `Clave temporal generada para ${userName} (demo local).`
        : `Enlace directo de acceso copiado para ${userName} (demo local).`
    );
    setTimeout(() => setNotice(null), 3500);
  };

  const handleAddUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !company.trim()) return;
    const newUser: DemoUser = {
      id: `u-${Date.now()}`,
      name: name.trim(),
      company: company.trim(),
      jobTitle: jobTitle.trim() || (role === 'consultant' ? 'Consultor' : 'Cliente'),
      email: email.trim() || 'sin-correo@empresa.com',
      role,
      modules: modules
        .split(',')
        .map((m) => m.trim().toUpperCase())
        .filter(Boolean),
      currency,
      hourlyRate: Number(hourlyRate) || 0,
      timezone,
      workHours: '09:00–18:00',
    };
    setUsers((prev) => [newUser, ...prev]);
    setNotice(`Creado: ${newUser.name} - ${newUser.company} - ${newUser.jobTitle}`);
    setTimeout(() => setNotice(null), 3500);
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
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {showForm && (
            <form
              onSubmit={handleAddUser}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 md:p-5 space-y-4"
            >
              <div className="text-sm font-semibold">Registrar nuevo usuario / cliente / empleado</div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <label className="space-y-1 text-xs">
                  <span className="font-medium">Nombre completo *</span>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ej. Armando Koo"
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-transparent text-sm"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-medium">Empresa *</span>
                  <input
                    required
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    placeholder="Ej. Soindus / Metalpren"
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-transparent text-sm"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-medium">Cargo visible</span>
                  <input
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    placeholder="Ej. Consultor / Jefe TI"
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-transparent text-sm"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-medium">Correo</span>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nombre@empresa.com"
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-transparent text-sm"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-medium">Rol en sistema</span>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as DemoUser['role'])}
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
                  >
                    <option value="client">Cliente</option>
                    <option value="consultant">Consultor</option>
                    <option value="dispatcher">Gestor (Dispatcher)</option>
                    <option value="admin">Admin</option>
                  </select>
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-medium">Módulos SAP</span>
                  <input
                    value={modules}
                    onChange={(e) => setModules(e.target.value)}
                    placeholder="CO, FI, MM"
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-transparent text-sm font-mono"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-medium">Moneda</span>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as DemoUser['currency'])}
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
                  >
                    <option value="PEN">PEN (S/)</option>
                    <option value="USD">USD ($)</option>
                    <option value="CLP">CLP ($)</option>
                  </select>
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-medium">Tarifa / hora</span>
                  <input
                    type="number"
                    min={0}
                    value={hourlyRate}
                    onChange={(e) => setHourlyRate(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-transparent text-sm font-mono"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-medium">Zona horaria</span>
                  <select
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
                  >
                    <option value="America/Lima">America/Lima</option>
                    <option value="America/Santiago">America/Santiago</option>
                    <option value="America/Bogota">America/Bogota</option>
                  </select>
                </label>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium"
                >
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
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-[var(--surface-muted)]/50">
                    <td className="px-4 py-3">
                      <div className="font-medium">
                        {u.name} - {u.company} - {u.jobTitle}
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
