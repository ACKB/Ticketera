'use client';

import { useEffect, useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { getSupabaseBrowserClient } from '@/lib/supabase';
import { AlertCircle, Loader2 } from 'lucide-react';

function AuthCallbackInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function completeAuth() {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        if (active) setError('Supabase no está configurado en este entorno.');
        return;
      }

      const authError = searchParams.get('error_description') || searchParams.get('error');
      if (authError) {
        if (active) setError(authError);
        return;
      }

      const code = searchParams.get('code');
      if (code) {
        const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
        if (exchangeError) {
          if (active) setError(exchangeError.message);
          return;
        }
      }

      const { data, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !data.session) {
        if (active) {
          setError(sessionError?.message || 'No se pudo completar la sesión con Google.');
        }
        return;
      }

      if (data.session.provider_token && typeof window !== 'undefined') {
        sessionStorage.setItem('ticketera_google_provider_token', data.session.provider_token);
      }

      // Sincroniza el usuario autenticado en public.users (sin sobrescribir roles existentes)
      await fetch('/api/auth/sync-profile', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${data.session.access_token}`,
        },
      }).catch(() => {});

      const nextPath = searchParams.get('next');
      const safeNext = nextPath && nextPath.startsWith('/') ? nextPath : '/';
      router.replace(safeNext);
    }

    completeAuth();
    return () => {
      active = false;
    };
  }, [router, searchParams]);

  return (
    <div className="min-h-[100dvh] w-full flex items-center justify-center bg-[var(--bg)] text-[var(--text)] p-4">
      <div className="w-full max-w-sm rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-center space-y-4">
        {error ? (
          <>
            <div className="mx-auto h-10 w-10 rounded-full bg-rose-500/15 text-rose-600 flex items-center justify-center">
              <AlertCircle className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <h1 className="font-semibold text-base">Error de autenticación</h1>
              <p className="text-xs text-[var(--text-muted)] break-words">{error}</p>
            </div>
            <Link
              href="/login"
              className="inline-flex justify-center w-full py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium"
            >
              Volver a intentar
            </Link>
          </>
        ) : (
          <>
            <Loader2 className="h-7 w-7 animate-spin text-indigo-600 mx-auto" />
            <div className="space-y-1">
              <h1 className="font-semibold text-base">Completando inicio de sesión</h1>
              <p className="text-xs text-[var(--text-muted)]">
                Sincronizando tu cuenta de Google con Supabase...
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function AuthCallbackPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[100dvh] w-full flex items-center justify-center bg-[var(--bg)] text-[var(--text)]">
          <Loader2 className="h-7 w-7 animate-spin text-indigo-600" />
        </div>
      }
    >
      <AuthCallbackInner />
    </Suspense>
  );
}
