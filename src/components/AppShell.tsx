'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Inbox,
  Clock,
  Archive,
  BarChart3,
  Users,
  Settings,
  Sparkles,
  LogOut,
  ShieldAlert,
  Loader2,
} from 'lucide-react';
import { PushButton } from '@/components/PushButton';
import { getSupabaseBrowserClient } from '@/lib/supabase';
import { authFetch, type ClientUserProfile } from '@/lib/auth-client';
import { canAccessRoute } from '@/lib/rbac';

const NAV_ITEMS = [
  { href: '/', label: 'Bandeja', mobileLabel: 'Bandeja', icon: Inbox },
  { href: '/consultant/hours', label: 'Mis Horas', mobileLabel: 'Horas', icon: Clock },
  { href: '/archived', label: 'Archivados', mobileLabel: 'Archivo', icon: Archive },
  { href: '/reports', label: 'Reportes', mobileLabel: 'Reportes', icon: BarChart3 },
  { href: '/admin/users', label: 'Usuarios', mobileLabel: 'Usuarios', icon: Users },
  { href: '/admin/settings', label: 'Ajustes', mobileLabel: 'Ajustes', icon: Settings },
  { href: '/setup', label: 'Setup', mobileLabel: 'Setup', icon: Sparkles },
];

const ROLE_LABELS: Record<string, string> = {
  admin: 'Admin',
  dispatcher: 'Dispatcher',
  consultant: 'Consultor',
  client: 'Cliente',
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [profile, setProfile] = useState<ClientUserProfile | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;

    async function loadProfile() {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        if (active) setChecking(false);
        return;
      }

      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        if (active) {
          setProfile(null);
          setChecking(false);
          router.replace('/login');
        }
        return;
      }

      const res = await authFetch('/api/auth/me');
      if (!res.ok) {
        if (active) {
          setProfile(null);
          setChecking(false);
          router.replace('/login');
        }
        return;
      }

      const data = await res.json();
      if (active) {
        setProfile(data?.user ?? null);
        setChecking(false);
      }
    }

    loadProfile();

    const supabase = getSupabaseBrowserClient();
    const sub = supabase?.auth.onAuthStateChange((evt) => {
      if (evt === 'SIGNED_OUT') {
        setProfile(null);
        router.replace('/login');
      } else if (evt === 'SIGNED_IN') {
        loadProfile();
      }
    });

    return () => {
      active = false;
      sub?.data.subscription.unsubscribe();
    };
  }, [router]);

  const handleSignOut = async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    await supabase.auth.signOut();
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem('ticketera_google_provider_token');
    }
    setProfile(null);
    router.replace('/login');
  };

  if (checking) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-[var(--bg)] text-[var(--text)]">
        <div className="flex items-center gap-2 text-sm text-[var(--text-muted)]">
          <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
          <span>Verificando sesión...</span>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-[var(--bg)] text-[var(--text)] p-4">
        <Link
          href="/login"
          className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium"
        >
          Ir a iniciar sesión
        </Link>
      </div>
    );
  }

  const visibleNav = NAV_ITEMS.filter((item) =>
    canAccessRoute(profile.role, item.href)
  );
  const allowedHere = canAccessRoute(profile.role, pathname);

  const initials = (profile.fullName || profile.email || 'U')
    .split(/\s+|@/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  return (
    <div className="fixed inset-0 flex w-full overflow-hidden bg-[var(--bg)] text-[var(--text)]">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-60 md:flex-col border-r border-[var(--border)] bg-[var(--surface)] shrink-0">
        <div className="flex items-center gap-2.5 px-4 h-14 border-b border-[var(--border)]">
          <div className="h-8 w-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white font-bold text-sm shadow-sm">
            T
          </div>
          <div className="leading-tight min-w-0">
            <div className="font-semibold text-sm truncate">Ticketera</div>
            <div className="text-[11px] text-[var(--text-muted)] truncate">
              SAP Support · {ROLE_LABELS[profile.role] ?? profile.role}
            </div>
          </div>
        </div>

        <nav className="flex-1 p-2.5 space-y-1 overflow-y-auto">
          {visibleNav.map(({ href, label, icon: Icon }) => {
            const active =
              href === '/' ? pathname === '/' : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? 'bg-indigo-600/10 text-indigo-600 dark:text-indigo-400'
                    : 'text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[var(--border)] space-y-2">
          <PushButton />
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg bg-[var(--surface-muted)]">
              <div className="h-7 w-7 rounded-full bg-emerald-600 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                {initials}
              </div>
              <div className="min-w-0 leading-tight">
                <div className="text-[11px] font-medium truncate" title={profile.displayLabel}>
                  {profile.displayLabel}
                </div>
                <div className="text-[10px] text-[var(--text-muted)] truncate">
                  {profile.email}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="w-full flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--surface-muted)] text-[11px] font-medium text-[var(--text-muted)]"
            >
              <LogOut className="h-3.5 w-3.5" />
              Cerrar sesión
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden pb-14 md:pb-0">
        {allowedHere ? (
          children
        ) : (
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="max-w-sm w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-center space-y-3">
              <div className="mx-auto h-10 w-10 rounded-full bg-amber-500/15 text-amber-600 flex items-center justify-center">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <h1 className="font-semibold text-base">Acceso restringido</h1>
              <p className="text-xs text-[var(--text-muted)]">
                Tu rol actual (<strong>{ROLE_LABELS[profile.role] ?? profile.role}</strong>) no tiene permisos para abrir <code className="font-mono">{pathname}</code>.
              </p>
              <Link
                href="/"
                className="inline-flex justify-center px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium"
              >
                Volver a mi bandeja
              </Link>
            </div>
          </div>
        )}
      </main>

      {/* Mobile Bottom Nav (PWA) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 h-14 border-t border-[var(--border)] bg-[var(--surface)] flex items-center justify-around z-50 px-0.5">
        {visibleNav.slice(0, 6).map(({ href, mobileLabel, icon: Icon }) => {
          const active =
            href === '/' ? pathname === '/' : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              className={`flex flex-col items-center justify-center gap-0.5 px-1.5 py-1 rounded-md text-[10px] font-medium ${
                active
                  ? 'text-indigo-600 dark:text-indigo-400'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{mobileLabel}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={handleSignOut}
          aria-label="Cerrar sesión"
          className="flex flex-col items-center justify-center gap-0.5 px-1.5 py-1 rounded-md text-[10px] font-medium text-[var(--text-muted)]"
        >
          <LogOut className="h-4 w-4" />
          <span>Salir</span>
        </button>
      </nav>
    </div>
  );
}
