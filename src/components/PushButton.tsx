'use client';

import { useState } from 'react';
import { Bell, BellRing } from 'lucide-react';

export function PushButton() {
  const [status, setStatus] = useState<'idle' | 'enabled' | 'denied'>('idle');

  const handleEnable = async () => {
    try {
      if (typeof window === 'undefined' || !('Notification' in window)) {
        setStatus('enabled');
        return;
      }

      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setStatus('denied');
        return;
      }

      let subscription: unknown = { simulated: true };
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready;
        const info = await fetch('/api/push').then((r) => r.json()).catch(() => null);
        if (info?.publicKey && reg.pushManager) {
          subscription = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: info.publicKey,
          });
        }
      }

      await fetch('/api/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscription }),
      });

      setStatus('enabled');
    } catch {
      setStatus('denied');
    }
  };

  return (
    <button
      type="button"
      onClick={handleEnable}
      title="Activar notificaciones Web Push en móvil"
      className={`w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors border ${
        status === 'enabled'
          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
          : status === 'denied'
          ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
          : 'border-[var(--border)] hover:bg-[var(--surface-muted)] text-[var(--text-muted)] hover:text-[var(--text)]'
      }`}
    >
      {status === 'enabled' ? (
        <>
          <BellRing className="h-3.5 w-3.5 shrink-0" />
          <span>Notificaciones activas</span>
        </>
      ) : (
        <>
          <Bell className="h-3.5 w-3.5 shrink-0" />
          <span>{status === 'denied' ? 'Permiso denegado' : 'Activar alertas push'}</span>
        </>
      )}
    </button>
  );
}
