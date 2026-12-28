'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Inbox,
  Clock,
  Archive,
  BarChart3,
  Users,
  Settings,
  Sparkles,
  LogIn,
  LogOut,
} from 'lucide-react';
import { PushButton } from '@/components/PushButton';
import { getSupabaseBrowserClient } from '@/lib/supabase';

const NAV_ITEMS = [
  { href: '/', label: 'Bandeja', mobileLabel: 'Bandeja', icon: Inbox },
  { href: '/consultant/hours', label: 'Mis Horas', mobileLabel: 'Horas', icon: Clock },
  { href: '/archived', label: 'Archivados', mobileLabel: 'Archivo', icon: Archive },
  { href: '/reports', label: 'Reportes', mobileLabel: 'Reportes', icon: BarChart3 },
  { href: '/admin/users', label: 'Usuarios', mobileLabel: 'Usuarios', icon: Users },
  { href: '/admin/settings', label: 'Ajustes', mobileLabel: 'Ajustes', icon: Settings },
  { href: '/setup', label: 'Setup', mobileLabel: 'Setup', icon: Sparkles },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [userName, setUserName] = useState<string | null>(null);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    supabase.auth.getUser().then(({ data }) => {
      if (data?.user) {
        setUserEmail(data.user.email ?? null);
        setUserName(
          (data.user.user_metadata?.full_name as string | undefined) ||
            (data.user.user_metadata?.name as string | undefined) ||
            null
        );
      }
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_evt, session) => {
      setUserEmail(session?.user?.email ?? null);
      setUserName(
        (session?.user?.user_metadata?.full_name as string | undefined) ||
          (session?.user?.user_metadata?.name as string | undefined) ||
          null
      );
    });
    return () => {
      sub.subscription.unsubscribe();
    };
  }, []);

  const handleSignOut = async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    await supabase.auth.signOut();
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem('ticketera_google_provider_token');
    }
    setUserEmail(null);
    setUserName(null);
  };

  const initials = (userName || userEmail || 'AG')
    .split(/\s+|@/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  return (
    <div className="fixed inset-0 flex w-full overflow-hidden bg-[var(--bg)] text-[var(--text)]">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-56 md:flex-col border-r border-[var(--border)] bg-[var(--surface)] shrink-0">
        <div className="flex items-center gap-2.5 px-4 h-14 border-b border-[var(--border)]">
          <div className="h-8 w-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white font-bold text-sm shadow-sm">
            T
          </div>
          <div className="leading-tight min-w-0">
            <div className="font-semibold text-sm truncate">Ticketera</div>
            <div className="text-[11px] text-[var(--text-muted)] truncate">
              SAP Support · White-Label
            </div>
          </div>
        </div>

        <nav className="flex-1 p-2.5 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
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
          {userEmail ? (
            <div className="space-y-1.5">
              <div className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg bg-[var(--surface-muted)]">
                <div className="h-7 w-7 rounded-full bg-emerald-600 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                  {initials}
                </div>
                <div className="min-w-0 leading-tight">
                  <div className="text-xs font-medium truncate">{userName || 'Usuario'}</div>
                  <div className="text-[10px] text-[var(--text-muted)] truncate">{userEmail}</div>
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
          ) : (
            <Link
              href="/login"
              className="w-full flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium transition-colors"
            >
              <LogIn className="h-3.5 w-3.5" />
              Iniciar sesión
            </Link>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden pb-14 md:pb-0">
        {children}
      </main>

      {/* Mobile Bottom Nav (PWA) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 h-14 border-t border-[var(--border)] bg-[var(--surface)] flex items-center justify-around z-50 px-0.5">
        {NAV_ITEMS.slice(0, 6).map(({ href, mobileLabel, icon: Icon }) => {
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
      </nav>
    </div>
  );
}
