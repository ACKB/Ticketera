'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { FileViewerModal, type ChatAttachment } from '@/components/FileViewerModal';
import {
  Search,
  Send,
  Calendar,
  Clock,
  Sparkles,
  ExternalLink,
  AlertCircle,
  ArrowLeft,
  Paperclip,
  FileText,
} from 'lucide-react';

type Priority = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

const PRIORITY_META: Record<Priority, { label: string; className: string }> = {
  CRITICAL: { label: 'Crítica', className: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30' },
  HIGH: { label: 'Alta', className: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30' },
  MEDIUM: { label: 'Media', className: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30' },
  LOW: { label: 'Baja', className: 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30' },
};

interface InboxMessage {
  id: string;
  sender: string;
  role: 'client' | 'consultant' | 'system';
  text: string;
  time: string;
  attachments?: ChatAttachment[];
}

interface InboxTicket {
  id: string;
  code: string;
  org: 'Metalpren PE' | 'Metalpren CL' | 'NGR';
  title: string;
  module: string;
  type: 'REQ' | 'FUNC' | 'GUIA';
  priority: Priority;
  status: string;
  statusColor: string;
  consultant: string;
  updatedAt: string;
  billableHours: number;
  realHours: number;
  currency: 'PEN' | 'USD' | 'CLP';
  unread: number;
  messages: InboxMessage[];
}

const INITIAL_TICKETS: InboxTicket[] = [
  {
    id: 't-142',
    code: 'TCK-142',
    org: 'Metalpren PE',
    title: 'Error de imputación en centro de costo 4100',
    module: 'CO',
    type: 'FUNC',
    priority: 'HIGH',
    status: 'En desarrollo',
    statusColor: '#f59e0b',
    consultant: 'Armando Koo - Soindus - Consultor',
    updatedAt: '10:42',
    billableHours: 1.5,
    realHours: 1.0,
    currency: 'PEN',
    unread: 2,
    messages: [
      {
        id: 'm1',
        sender: 'Rudi Ulloa - Metalpren - Jefe TI',
        role: 'client',
        text: 'Al ejecutar la liquidación de orden interna en CO aparece el error KI235 para el centro de costo 4100.',
        time: '09:15',
      },
      {
        id: 'm2',
        sender: 'Laya AI',
        role: 'system',
        text: 'Sugerencia: FUNC · Módulo CO · Consultores por menor carga: Armando Koo (2), Diego Salas (5).',
        time: '09:15',
      },
      {
        id: 'm3',
        sender: 'Armando Koo - Soindus - Consultor',
        role: 'consultant',
        text: 'Revisé la configuración en OKB9. Podemos revisar juntos en una reunión breve.',
        time: '10:42',
        attachments: [
          {
            id: 'att-demo-1',
            name: 'check_okb9_4100.sql',
            size: 384,
            type: 'text/plain',
            url: 'data:text/plain;charset=utf-8,' + encodeURIComponent("-- Validación centro de costo 4100\nSELECT * FROM csks WHERE kostl = '0000004100';"),
            textContent: "-- Validación centro de costo 4100\nSELECT kokrs, kostl, bukrs, kosar\nFROM csks\nWHERE kostl = '0000004100';",
          },
        ],
      },
    ],
  },
  {
    id: 't-141',
    code: 'TCK-141',
    org: 'Metalpren CL',
    title: 'Diferencia tipo de cambio en cierre mensual',
    module: 'FI',
    type: 'REQ',
    priority: 'CRITICAL',
    status: 'Pruebas',
    statusColor: '#8b5cf6',
    consultant: 'Carlos Vega - Soindus - Consultor FI',
    updatedAt: '09:20',
    billableHours: 2.0,
    realHours: 1.5,
    currency: 'CLP',
    unread: 0,
    messages: [
      {
        id: 'm4',
        sender: 'María Soto - Metalpren CL - Contadora',
        role: 'client',
        text: 'Requerimos ajustar el método de valoración FAGL_FCV para el cierre de diciembre.',
        time: 'Ayer',
      },
      {
        id: 'm5',
        sender: 'Carlos Vega - Soindus - Consultor FI',
        role: 'consultant',
        text: 'Orden transportada a QA. Favor validar en su horario 09:00–17:30 Chile.',
        time: '09:20',
      },
    ],
  },
  {
    id: 't-139',
    code: 'TCK-139',
    org: 'NGR',
    title: 'Guía para liberación masiva de pedidos ME28',
    module: 'MM',
    type: 'GUIA',
    priority: 'LOW',
    status: 'Abierto',
    statusColor: '#3b82f6',
    consultant: 'Luis Ramos - Soindus - Consultor MM',
    updatedAt: 'Ayer',
    billableHours: 0.5,
    realHours: 0.5,
    currency: 'USD',
    unread: 1,
    messages: [
      {
        id: 'm6',
        sender: 'Jorge Díaz - NGR - Jefe Compras',
        role: 'client',
        text: 'Necesitamos una guía paso a paso para los nuevos aprobadores de ME28.',
        time: 'Ayer',
      },
    ],
  },
];

export default function InboxPage() {
  const [tickets, setTickets] = useState<InboxTicket[]>(INITIAL_TICKETS);
  const [selectedId, setSelectedId] = useState<string>(INITIAL_TICKETS[0].id);
  const [mobileChatOpen, setMobileChatOpen] = useState<boolean>(false);
  const [orgFilter, setOrgFilter] = useState<string>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [viewerFile, setViewerFile] = useState<ChatAttachment | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filtered = tickets.filter((t) => {
    const matchesOrg = orgFilter === 'ALL' || t.org === orgFilter;
    const matchesPriority = priorityFilter === 'ALL' || t.priority === priorityFilter;
    const q = search.trim().toLowerCase();
    const matchesQ =
      !q ||
      t.code.toLowerCase().includes(q) ||
      t.title.toLowerCase().includes(q) ||
      t.module.toLowerCase().includes(q) ||
      t.consultant.toLowerCase().includes(q);
    return matchesOrg && matchesPriority && matchesQ;
  });

  const activeTicket =
    filtered.find((t) => t.id === selectedId) ?? filtered[0] ?? null;

  const handleSend = (attachments?: ChatAttachment[]) => {
    if (!activeTicket) return;
    if (!draft.trim() && (!attachments || attachments.length === 0)) return;
    const isMeetingCmd = draft.trim().startsWith('/reunion');
    const newMsg: InboxMessage = {
      id: `m-${Date.now()}`,
      sender: isMeetingCmd
        ? 'Coordinador /reunion'
        : 'Armando Koo - Soindus - Consultor',
      role: isMeetingCmd ? 'system' : 'consultant',
      text: isMeetingCmd
        ? 'Tarjeta multi-país creada: Jueves 24 — Coincidencia detectada: 11:00–12:00 Perú / 13:00–14:00 Chile (dentro de horario laboral).'
        : draft.trim() || `Archivo adjunto: ${attachments?.map((a) => a.name).join(', ')}`,
      time: 'Ahora',
      attachments,
    };
    setTickets((prev) =>
      prev.map((t) =>
        t.id === activeTicket.id
          ? { ...t, messages: [...t.messages, newMsg], updatedAt: 'Ahora' }
          : t
      )
    );
    setDraft('');
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    const mapped: ChatAttachment[] = files.map((f, idx) => ({
      id: `att-${Date.now()}-${idx}`,
      name: f.name,
      size: f.size,
      type: f.type || 'application/octet-stream',
      url: URL.createObjectURL(f),
    }));
    handleSend(mapped);
    e.target.value = '';
  };

  const handlePriorityChange = (next: Priority) => {
    if (!activeTicket) return;
    setTickets((prev) =>
      prev.map((t) => (t.id === activeTicket.id ? { ...t, priority: next } : t))
    );
  };

  return (
    <AppShell>
      <div className="flex h-full overflow-hidden">
        {/* Left: Ticket List */}
        <section
          className={`${
            mobileChatOpen ? 'hidden lg:flex' : 'flex'
          } w-full lg:w-[360px] border-r border-[var(--border)] bg-[var(--surface)] flex-col shrink-0`}
        >
          <div className="p-3 border-b border-[var(--border)] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h1 className="font-semibold text-sm">Bandeja Activa</h1>
              <div className="flex items-center gap-1.5">
                <select
                  value={priorityFilter}
                  onChange={(e) => setPriorityFilter(e.target.value)}
                  className="text-[11px] px-1.5 py-1 rounded-md border border-[var(--border)] bg-[var(--surface-muted)]"
                >
                  <option value="ALL">Prioridad</option>
                  <option value="CRITICAL">Crítica</option>
                  <option value="HIGH">Alta</option>
                  <option value="MEDIUM">Media</option>
                  <option value="LOW">Baja</option>
                </select>
                <select
                  value={orgFilter}
                  onChange={(e) => setOrgFilter(e.target.value)}
                  className="text-[11px] px-1.5 py-1 rounded-md border border-[var(--border)] bg-[var(--surface-muted)]"
                >
                  <option value="ALL">Carteras</option>
                  <option value="Metalpren PE">Metalpren PE</option>
                  <option value="Metalpren CL">Metalpren CL</option>
                  <option value="NGR">NGR</option>
                </select>
              </div>
            </div>
            <div className="relative">
              <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar tickets activos..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/60 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[var(--border)]">
            {filtered.map((t) => {
              const isSelected = activeTicket?.id === t.id;
              const pMeta = PRIORITY_META[t.priority];
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(t.id);
                    setMobileChatOpen(true);
                  }}
                  className={`w-full text-left p-3.5 transition-colors hover:bg-[var(--surface-muted)]/70 ${
                    isSelected ? 'bg-indigo-600/5 border-l-2 border-l-indigo-600' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                        {t.code}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--surface-muted)] font-medium">
                        {t.module}
                      </span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded border font-medium ${pMeta.className}`}
                      >
                        {pMeta.label}
                      </span>
                    </div>
                    <span className="text-[10px] text-[var(--text-muted)] shrink-0">
                      {t.updatedAt}
                    </span>
                  </div>
                  <div className="text-sm font-medium line-clamp-1 mb-1">
                    {t.title}
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                    <span className="flex items-center gap-1.5 truncate">
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: t.statusColor }}
                      />
                      <span className="truncate">{t.org} · {t.status}</span>
                    </span>
                    {t.unread > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-semibold shrink-0">
                        {t.unread}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Right: Chat Split-View / Mobile Full Screen */}
        {activeTicket ? (
          <section
            className={`${
              mobileChatOpen ? 'flex' : 'hidden lg:flex'
            } flex-1 flex-col min-w-0 bg-[var(--bg)]`}
          >
            <header className="h-14 px-2.5 md:px-5 border-b border-[var(--border)] bg-[var(--surface)] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => setMobileChatOpen(false)}
                  aria-label="Volver a la bandeja"
                  className="lg:hidden p-1.5 rounded-md hover:bg-[var(--surface-muted)] shrink-0"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400 whitespace-nowrap shrink-0">
                      {activeTicket.code}
                    </span>
                    <h2 className="font-semibold text-xs sm:text-sm truncate">
                      {activeTicket.title}
                    </h2>
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] truncate">
                    {activeTicket.consultant}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <select
                  value={activeTicket.priority}
                  onChange={(e) => handlePriorityChange(e.target.value as Priority)}
                  aria-label="Prioridad del ticket"
                  className={`text-[10px] sm:text-[11px] px-1.5 py-1 rounded-md border font-medium ${PRIORITY_META[activeTicket.priority].className}`}
                >
                  <option value="CRITICAL">Crítica</option>
                  <option value="HIGH">Alta</option>
                  <option value="MEDIUM">Media</option>
                  <option value="LOW">Baja</option>
                </select>
                <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--surface-muted)] text-xs whitespace-nowrap">
                  <Clock className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  <span>Fact: <strong>{activeTicket.billableHours.toFixed(1)}h</strong></span>
                  <span className="opacity-60">/ Real: {activeTicket.realHours.toFixed(1)}h</span>
                </div>
                <Link
                  href={`/tickets/${activeTicket.id}`}
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md border border-[var(--border)] text-xs font-medium hover:bg-[var(--surface-muted)] whitespace-nowrap"
                >
                  <span className="hidden sm:inline">Detalle</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              </div>
            </header>

            <div className="flex-1 overflow-y-auto p-3.5 md:p-5 space-y-3">
              {activeTicket.messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${
                    m.role === 'consultant'
                      ? 'justify-end'
                      : m.role === 'system'
                      ? 'justify-center'
                      : 'justify-start'
                  }`}
                >
                  {m.role === 'system' ? (
                    <div className="max-w-lg rounded-lg border border-indigo-500/20 bg-indigo-500/10 px-3.5 py-2 text-xs text-indigo-800 dark:text-indigo-200 flex items-center gap-2">
                      <Sparkles className="h-3.5 w-3.5 shrink-0" />
                      <span>{m.text}</span>
                    </div>
                  ) : (
                    <div
                      className={`max-w-[85%] md:max-w-md rounded-2xl px-3.5 py-2.5 text-sm shadow-sm space-y-2 ${
                        m.role === 'consultant'
                          ? 'bg-indigo-600 text-white rounded-br-sm'
                          : 'bg-[var(--surface)] border border-[var(--border)] rounded-bl-sm'
                      }`}
                    >
                      <div className="text-[10px] opacity-80 font-medium">
                        {m.sender} · {m.time}
                      </div>
                      <p className="leading-relaxed">{m.text}</p>
                      {m.attachments && m.attachments.length > 0 && (
                        <div className="space-y-1 pt-0.5">
                          {m.attachments.map((att) => (
                            <button
                              key={att.id}
                              type="button"
                              onClick={() => setViewerFile(att)}
                              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-left transition-colors ${
                                m.role === 'consultant'
                                  ? 'bg-white/15 hover:bg-white/25 text-white'
                                  : 'bg-[var(--surface-muted)] hover:bg-[var(--border)]/60 text-[var(--text)]'
                              }`}
                            >
                              <FileText className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate flex-1">{att.name}</span>
                              <span className="text-[10px] opacity-80 shrink-0">Ver</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="p-2.5 md:p-3 border-t border-[var(--border)] bg-[var(--surface)] shrink-0">
              <div className="flex items-center gap-1.5 md:gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  onChange={handleFileSelected}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Adjuntar archivos (scripts, Excel, PPT, PDF, imágenes...)"
                  className="p-2 rounded-lg border border-[var(--border)] hover:bg-[var(--surface-muted)] shrink-0"
                >
                  <Paperclip className="h-4 w-4 text-[var(--text-muted)]" />
                </button>
                <button
                  type="button"
                  onClick={() => setDraft('/reunion')}
                  title="Insertar comando /reunion"
                  className="inline-flex items-center gap-1 px-2 py-2 rounded-lg border border-[var(--border)] text-xs font-medium hover:bg-[var(--surface-muted)] shrink-0"
                >
                  <Calendar className="h-3.5 w-3.5 text-indigo-600" />
                  <span className="hidden sm:inline">/reunion</span>
                </button>
                <input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                  placeholder="Mensaje o /reunion..."
                  className="flex-1 min-w-0 px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="button"
                  onClick={() => handleSend()}
                  className="p-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white transition-colors shrink-0"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
            </div>
          </section>
        ) : (
          <div className="hidden lg:flex flex-1 items-center justify-center text-sm text-[var(--text-muted)]">
            <AlertCircle className="h-4 w-4 mr-2" />
            Selecciona un ticket para ver la conversación.
          </div>
        )}
      </div>

      <FileViewerModal file={viewerFile} onClose={() => setViewerFile(null)} />
    </AppShell>
  );
}
