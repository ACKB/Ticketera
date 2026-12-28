'use client';

import { useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { authFetch } from '@/lib/auth-client';
import { Sparkles, CheckCircle2 } from 'lucide-react';

export default function SetupPage() {
  const [companyName, setCompanyName] = useState('Ticketera Consultoría SAP');
  const [prefix, setPrefix] = useState('TCK');
  const [primaryColor, setPrimaryColor] = useState('#4f46e5');
  const [defaultCurrency, setDefaultCurrency] = useState('PEN');
  const [defaultTimezone, setDefaultTimezone] = useState('America/Lima');
  const [workStart, setWorkStart] = useState('09:00');
  const [workEnd, setWorkEnd] = useState('18:00');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    authFetch('/api/settings')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data?.settings) return;
        const s = data.settings;
        setCompanyName(s.company_name ?? 'Ticketera Consultoría SAP');
        setPrefix(s.ticket_prefix ?? 'TCK');
        setPrimaryColor(s.primary_color ?? '#4f46e5');
        setDefaultCurrency(s.default_currency ?? 'PEN');
        setDefaultTimezone(s.default_timezone ?? 'America/Lima');
        setWorkStart(String(s.default_work_start_time ?? '09:00').slice(0, 5));
        setWorkEnd(String(s.default_work_end_time ?? '18:00').slice(0, 5));
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await authFetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          company_name: companyName,
          ticket_prefix: prefix,
          primary_color: primaryColor,
          default_currency: defaultCurrency,
          default_timezone: defaultTimezone,
          default_work_start_time: workStart,
          default_work_end_time: workEnd,
          setup_completed: true,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setError(data?.error ?? 'No se pudo guardar en Supabase.');
      } else {
        setSaved(true);
        setTimeout(() => setSaved(false), 3500);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell>
      <div className="flex flex-col h-full overflow-hidden">
        <header className="px-4 md:px-6 h-14 border-b border-[var(--border)] bg-[var(--surface)] flex items-center gap-2 shrink-0">
          <Sparkles className="h-5 w-5 text-indigo-600" />
          <h1 className="font-semibold text-base">
            Asistente Inicial White-Label (/setup)
          </h1>
        </header>

        <div className="p-4 md:p-6 overflow-y-auto flex-1">
          <form
            onSubmit={handleSubmit}
            className="max-w-2xl mx-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 md:p-6 space-y-5"
          >
            <div>
              <h2 className="text-base font-semibold">Configuración de tu instancia</h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Personaliza branding, moneda base, prefijo de tickets, zona horaria y preset de estados SAP. Los cambios se guardan directo en Supabase.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <label className="space-y-1 text-sm">
                <span className="font-medium">Nombre de empresa</span>
                <input
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-transparent text-sm"
                />
              </label>

              <label className="space-y-1 text-sm">
                <span className="font-medium">Prefijo de tickets</span>
                <input
                  value={prefix}
                  onChange={(e) => setPrefix(e.target.value.toUpperCase())}
                  maxLength={6}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-transparent text-sm font-mono"
                />
              </label>

              <label className="space-y-1 text-sm">
                <span className="font-medium">Color de marca</span>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={primaryColor}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    className="h-9 w-12 rounded border border-[var(--border)] cursor-pointer bg-transparent"
                  />
                  <input
                    value={primaryColor}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-lg border border-[var(--border)] bg-transparent text-sm font-mono"
                  />
                </div>
              </label>

              <label className="space-y-1 text-sm">
                <span className="font-medium">Moneda por defecto</span>
                <select
                  value={defaultCurrency}
                  onChange={(e) => setDefaultCurrency(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
                >
                  <option value="PEN">PEN (S/) — Sol peruano</option>
                  <option value="USD">USD ($) — Dólar estadounidense</option>
                  <option value="CLP">CLP ($) — Peso chileno</option>
                </select>
              </label>

              <label className="space-y-1 text-sm">
                <span className="font-medium">Zona horaria base</span>
                <select
                  value={defaultTimezone}
                  onChange={(e) => setDefaultTimezone(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm"
                >
                  <option value="America/Lima">America/Lima (PET)</option>
                  <option value="America/Santiago">America/Santiago (CLT/CLST)</option>
                  <option value="America/Bogota">America/Bogota (COT)</option>
                  <option value="America/Mexico_City">America/Mexico_City (CST)</option>
                </select>
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1 text-sm">
                  <span className="font-medium">Inicio</span>
                  <input
                    type="time"
                    value={workStart}
                    onChange={(e) => setWorkStart(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-[var(--border)] bg-transparent text-sm"
                  />
                </label>
                <label className="space-y-1 text-sm">
                  <span className="font-medium">Fin</span>
                  <input
                    type="time"
                    value={workEnd}
                    onChange={(e) => setWorkEnd(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg border border-[var(--border)] bg-transparent text-sm"
                  />
                </label>
              </div>
            </div>

            <div className="rounded-lg bg-[var(--surface-muted)] p-3 text-xs space-y-1">
              <div className="font-semibold">Preset de flujo SAP incluido</div>
              <div className="text-[var(--text-muted)]">
                Abierto → En desarrollo → Pruebas → Producción → Cerrado (editable en <code className="font-mono">/admin/settings</code>)
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2">
              {error ? (
                <span className="text-xs text-rose-600">{error}</span>
              ) : saved ? (
                <span className="inline-flex items-center gap-1.5 text-sm text-emerald-600 dark:text-emerald-400 font-medium">
                  <CheckCircle2 className="h-4 w-4" />
                  Guardado en Supabase
                </span>
              ) : (
                <span className="text-xs text-[var(--text-muted)]">
                  Conectado a <code className="font-mono">app_settings</code>
                </span>
              )}
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium transition-colors disabled:opacity-60"
              >
                {saving ? 'Guardando...' : 'Guardar configuración'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </AppShell>
  );
}
