'use client';

import { useState, use } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { roundMeetingMinutesToHalfHour } from '@/lib/hours';
import {
  ArrowLeft,
  Calendar,
  Clock,
  ShieldCheck,
  Users,
  Video,
  CheckCircle2,
} from 'lucide-react';

interface ScheduledInfo {
  mode: 'live' | 'simulated';
  joinUrl: string;
  roundedHours: number;
}

interface EndedInfo {
  recordingUrl: string;
  transcriptText: string;
  roundedHours: number;
  title: string;
}

export default function TicketDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [meetingMinutes, setMeetingMinutes] = useState(75);
  const [billableHours, setBillableHours] = useState(1.5);
  const [realHours, setRealHours] = useState(1.5);
  const [scheduling, setScheduling] = useState(false);
  const [scheduled, setScheduled] = useState<ScheduledInfo | null>(null);
  const [ended, setEnded] = useState<EndedInfo | null>(null);
  const rounded = roundMeetingMinutesToHalfHour(meetingMinutes);

  const handleScheduleTeams = async () => {
    setScheduling(true);
    try {
      const start = new Date(Date.now() + 86400_000);
      const end = new Date(start.getTime() + meetingMinutes * 60_000);
      const res = await fetch('/api/ms-graph/meetings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ticketId: id,
          ticketCode: id.toUpperCase(),
          subject: `[${id.toUpperCase()}] Revisión soporte SAP`,
          startUtc: start.toISOString(),
          endUtc: end.toISOString(),
          attendeeEmails: ['ana@empresa.com', 'carlos@empresa.com', 'cliente@metalpren.pe'],
        }),
      });
      const data = await res.json();
      if (data?.meeting) {
        setScheduled({
          mode: data.meeting.mode,
          joinUrl: data.meeting.joinUrl,
          roundedHours: data.meeting.roundedHours,
        });
      }
    } finally {
      setScheduling(false);
    }
  };

  const handleSimulateEnd = async () => {
    const res = await fetch('/api/ms-graph/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ticketId: id,
        durationMinutes: meetingMinutes,
      }),
    });
    const data = await res.json();
    if (data?.ok) {
      setEnded({
        recordingUrl: data.recordingUrl,
        transcriptText: data.transcriptText,
        roundedHours: data.roundedHours,
        title: data.chatCard?.title ?? 'Reunión finalizada',
      });
      setBillableHours(data.roundedHours);
      setRealHours(data.roundedHours);
    }
  };

  return (
    <AppShell>
      <div className="flex flex-col h-full overflow-hidden">
        <header className="px-4 md:px-6 h-14 border-b border-[var(--border)] bg-[var(--surface)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Link
              href="/"
              className="p-1.5 rounded-md hover:bg-[var(--surface-muted)]"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <span className="font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400">
              {id.toUpperCase()}
            </span>
            <h1 className="font-semibold text-sm truncate">
              Detalle del Ticket
            </h1>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-medium">
            <ShieldCheck className="h-3.5 w-3.5" />
            Solo Gestor edita horas
          </span>
        </header>

        <div className="p-4 md:p-6 overflow-y-auto flex-1 grid md:grid-cols-3 gap-4 max-w-5xl w-full mx-auto">
          <div className="md:col-span-2 space-y-4">
            <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Calendar className="h-4 w-4 text-indigo-600" />
                  Coordinador `/reunion` (Perú ↔ Chile)
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={scheduling}
                    onClick={handleScheduleTeams}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium disabled:opacity-60"
                  >
                    <Video className="h-3.5 w-3.5" />
                    {scheduling ? 'Agendando...' : 'Agendar Teams'}
                  </button>
                  <button
                    type="button"
                    onClick={handleSimulateEnd}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--surface-muted)] text-xs font-medium"
                  >
                    Simular fin
                  </button>
                </div>
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                Coincidencia detectada dentro del horario laboral personal (aviso suave si hay bloques fuera de rango):
              </p>
              <div className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 p-3 text-xs font-medium text-indigo-800 dark:text-indigo-200">
                Jueves 24 — 11:00–12:00 Perú (America/Lima) / 13:00–14:00 Chile (America/Santiago)
              </div>

              {scheduled && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs space-y-1 text-emerald-800 dark:text-emerald-200">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Reunión agendada ({scheduled.mode === 'live' ? 'Microsoft Graph' : 'modo simulado'}) — {scheduled.roundedHours.toFixed(1)}h estimadas
                  </div>
                  <div className="font-mono break-all opacity-80">{scheduled.joinUrl}</div>
                </div>
              )}

              {ended && (
                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-xs space-y-1.5">
                  <div className="font-semibold">{ended.title}</div>
                  <p className="text-[var(--text-muted)]">{ended.transcriptText}</p>
                  <div className="font-mono text-[11px] opacity-75 break-all">
                    Grabación: {ended.recordingUrl}
                  </div>
                </div>
              )}
            </section>

            <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Clock className="h-4 w-4 text-indigo-600" />
                Cálculo automático de reunión (múltiplo de 0.5h)
              </div>
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <label className="flex items-center gap-2">
                  <span className="text-xs text-[var(--text-muted)]">Minutos:</span>
                  <input
                    type="number"
                    min={0}
                    step={5}
                    value={meetingMinutes}
                    onChange={(e) => setMeetingMinutes(Number(e.target.value))}
                    className="w-24 px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-transparent font-mono text-sm"
                  />
                </label>
                <span className="text-xs text-[var(--text-muted)]">→ Redondeado:</span>
                <span className="px-2.5 py-1 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-mono font-semibold">
                  {rounded.toFixed(1)}h
                </span>
              </div>
            </section>
          </div>

          <aside className="space-y-4">
            <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Users className="h-4 w-4 text-indigo-600" />
                Participantes
              </div>
              <ul className="text-xs space-y-2 text-[var(--text-muted)]">
                <li>• Ana Torres (CO · America/Lima)</li>
                <li>• Carlos Vega (FI · America/Santiago)</li>
                <li>• Cliente (Metalpren PE · America/Lima)</li>
              </ul>
            </section>

            <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
              <div className="text-sm font-semibold">Control de horas (Gestor)</div>
              <label className="block space-y-1 text-xs">
                <span className="text-[var(--text-muted)]">Horas facturables</span>
                <input
                  type="number"
                  step={0.5}
                  value={billableHours}
                  onChange={(e) => setBillableHours(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-transparent font-mono"
                />
              </label>
              <label className="block space-y-1 text-xs">
                <span className="text-[var(--text-muted)]">Horas reales</span>
                <input
                  type="number"
                  step={0.5}
                  value={realHours}
                  onChange={(e) => setRealHours(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-transparent font-mono"
                />
              </label>
            </section>
          </aside>
        </div>
      </div>
    </AppShell>
  );
}
