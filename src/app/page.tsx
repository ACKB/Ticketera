'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { FileViewerModal, type ChatAttachment } from '@/components/FileViewerModal';
import { DriveAttachmentThumb } from '@/components/DriveAttachmentThumb';
import { ReunionScheduler } from '@/components/ReunionScheduler';
import { authFetch, getAccessToken, type ClientUserProfile } from '@/lib/auth-client';
import {
  formatBytes,
  isImageAttachment,
  isOwnMessage,
  isTextAttachment,
} from '@/lib/chat-helpers';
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
  Plus,
  X,
  CheckCircle2,
  Loader2,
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
  senderId?: string;
  senderEmail?: string;
  sender: string;
  role: 'client' | 'consultant' | 'system';
  messageType?: string;
  text: string;
  time: string;
  attachments?: ChatAttachment[];
}

interface PendingAttachment {
  id: string;
  file: File;
  name: string;
  size: number;
  mimeType: string;
  previewUrl?: string;
  status: 'pending' | 'uploading' | 'done' | 'error';
  progress: number;
  loadedBytes: number;
  totalBytes: number;
  error?: string;
}

interface InboxTicket {
  id: string;
  code: string;
  orgId: string;
  org: string;
  title: string;
  module: string;
  type: 'REQ' | 'FUNC' | 'GUIA';
  priority: Priority;
  statusId: string;
  status: string;
  statusColor: string;
  assignedTo: string | null;
  consultant: string;
  updatedAt: string;
  estimatedHours?: number;
  billableHours?: number;
  realHours?: number;
  currency: string;
  messages: InboxMessage[];
}

interface StatusOption {
  id: string;
  code: string;
  label: string;
  color: string;
  is_closed: boolean;
}

interface OrgOption {
  id: string;
  name: string;
}

interface UserOption {
  id: string;
  label: string;
  role: string;
}

interface ModuleOption {
  code: string;
  name: string;
}

export default function InboxPage() {
  const [currentUser, setCurrentUser] = useState<ClientUserProfile | null>(null);
  const [tickets, setTickets] = useState<InboxTicket[]>([]);
  const [statuses, setStatuses] = useState<StatusOption[]>([]);
  const [orgs, setOrgs] = useState<OrgOption[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [modules, setModules] = useState<ModuleOption[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedId, setSelectedId] = useState<string>('');
  const [mobileChatOpen, setMobileChatOpen] = useState<boolean>(false);
  const [orgFilter, setOrgFilter] = useState<string>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [pendingFiles, setPendingFiles] = useState<PendingAttachment[]>([]);
  const [viewerFile, setViewerFile] = useState<ChatAttachment | null>(null);
  const [reunionModal, setReunionModal] = useState<{
    ticketId: string;
    messageId: string | null;
  } | null>(null);
  const [newReunionModal, setNewReunionModal] = useState<{
    ticketId: string;
    participants: Array<{
      userId: string;
      fullName: string;
      label: string;
      timezone: string;
    }>;
    requiredIds: string[];
    loading: boolean;
    creating: boolean;
    error: string | null;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingFilesRef = useRef<PendingAttachment[]>([]);
  pendingFilesRef.current = pendingFiles;

  useEffect(() => {
    return () => {
      for (const item of pendingFilesRef.current) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  // Modal de nuevo ticket
  const [showNewModal, setShowNewModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newOrgId, setNewOrgId] = useState('');
  const [newModule, setNewModule] = useState('CO');
  const [newType, setNewType] = useState<'REQ' | 'FUNC' | 'GUIA'>('REQ');
  const [newPriority, setNewPriority] = useState<Priority>('MEDIUM');
  const [newAssignedTo, setNewAssignedTo] = useState('');
  const [newEstimated, setNewEstimated] = useState('2.0');
  const [creating, setCreating] = useState(false);

  const loadInbox = useCallback(async (preserveId?: string) => {
    setLoading(true);
    try {
      const res = await authFetch('/api/tickets?archived=false');
      if (!res.ok) return;
      const data = await res.json();
      if (data?.currentUser) setCurrentUser(data.currentUser);
      const loadedTickets: InboxTicket[] = data?.tickets ?? [];
      setTickets(loadedTickets);
      setStatuses(data?.statuses ?? []);
      setOrgs(data?.organizations ?? []);
      setUsers(data?.users ?? []);
      setModules(data?.modules ?? []);
      if (data?.organizations?.[0]?.id && !newOrgId) {
        setNewOrgId(data.organizations[0].id);
      }
      setSelectedId((prev) => {
        const candidate = preserveId || prev;
        if (candidate && loadedTickets.some((t) => t.id === candidate)) return candidate;
        return loadedTickets[0]?.id ?? '';
      });
    } finally {
      setLoading(false);
    }
  }, [newOrgId]);

  useEffect(() => {
    loadInbox();
  }, [loadInbox]);

  const role = currentUser?.role ?? 'client';
  const isManager = role === 'admin' || role === 'dispatcher';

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

  const consultants = users.filter((u) => ['consultant', 'admin', 'dispatcher'].includes(u.role));

  const resolveMimeType = (file: File): string => {
    if (file.type && file.type.trim()) return file.type;
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'text/markdown';
    if (lower.endsWith('.pdf')) return 'application/pdf';
    if (lower.endsWith('.csv')) return 'text/csv';
    if (lower.endsWith('.json')) return 'application/json';
    if (lower.endsWith('.xml')) return 'application/xml';
    if (/\.(txt|sql|abap|ts|tsx|js|jsx|py|sh|yml|yaml|env|log)$/.test(lower)) return 'text/plain';
    return 'application/octet-stream';
  };

  const updatePendingFile = (id: string, patch: Partial<PendingAttachment>) => {
    setPendingFiles((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  };

  const removePendingFile = (id: string) => {
    setPendingFiles((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  };

  const clearAllPendingFiles = () => {
    setPendingFiles((prev) => {
      for (const item of prev) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      }
      return [];
    });
  };

  const xhrUpload = (params: {
    url: string;
    method: 'POST' | 'PUT';
    body: FormData;
    headers?: Record<string, string>;
    fallbackTotal: number;
    onProgress: (loaded: number, total: number, pct: number) => void;
  }): Promise<{ status: number; responseText: string }> =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open(params.method, params.url, true);
      if (params.headers) {
        for (const [k, v] of Object.entries(params.headers)) {
          if (v) xhr.setRequestHeader(k, v);
        }
      }
      xhr.upload.onprogress = (evt) => {
        const total = evt.lengthComputable && evt.total > 0 ? evt.total : params.fallbackTotal;
        const loaded = Math.min(evt.loaded, total || evt.loaded);
        const pct = total > 0 ? Math.min(99, Math.round((loaded / total) * 100)) : 50;
        params.onProgress(loaded, total, pct);
      };
      xhr.onload = () => {
        resolve({ status: xhr.status, responseText: xhr.responseText || '' });
      };
      xhr.onerror = () => {
        reject(new Error('Error de red durante la subida del archivo.'));
      };
      xhr.onabort = () => {
        reject(new Error('Subida cancelada.'));
      };
      xhr.send(params.body);
    });

  // Al seleccionar archivos, SOLO se preparan en la vista previa (NO se envían automáticamente)
  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0 || !activeTicket) return;

    setUploadError(null);
    const staged: PendingAttachment[] = files.map((f) => {
      const mimeType = resolveMimeType(f);
      const isImg = isImageAttachment({ name: f.name, type: mimeType });
      return {
        id: `pending-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file: f,
        name: f.name,
        size: f.size,
        mimeType,
        previewUrl: isImg ? URL.createObjectURL(f) : undefined,
        status: 'pending',
        progress: 0,
        loadedBytes: 0,
        totalBytes: f.size,
      };
    });

    setPendingFiles((prev) => [...prev, ...staged]);
    e.target.value = '';
  };

  const handleSend = async () => {
    if (!activeTicket || sending || uploading) return;
    if (!draft.trim() && pendingFiles.length === 0) return;

    if (pendingFiles.length === 0 && draft.trim().startsWith('/reunion')) {
      setDraft('');
      await openNewReunionSetup(activeTicket.id);
      return;
    }

    setSending(true);
    setUploadError(null);
    const uploadedAttachments: Array<
      ChatAttachment & {
        storageProvider?: string;
        storagePath?: string;
        externalItemId?: string;
        webUrl?: string;
      }
    > = [];

    try {
      if (pendingFiles.length > 0) {
        setUploading(true);
        const accessToken = await getAccessToken();
        const googleProviderToken =
          typeof window !== 'undefined'
            ? sessionStorage.getItem('ticketera_google_provider_token')?.trim() || ''
            : '';
        const googleHeaders: Record<string, string> = googleProviderToken
          ? { 'x-google-provider-token': googleProviderToken }
          : {};

        for (const item of pendingFiles) {
          const f = item.file;
          updatePendingFile(item.id, {
            status: 'uploading',
            progress: 0,
            loadedBytes: 0,
            totalBytes: f.size,
            error: undefined,
          });

          try {
            let textContent: string | undefined;
            if (isTextAttachment({ name: f.name, type: item.mimeType }) && f.size <= 100_000) {
              textContent = await f.text().catch(() => undefined);
            }

            const signRes = await authFetch('/api/attachments/sign-upload', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', ...googleHeaders },
              body: JSON.stringify({
                ticketId: activeTicket.id,
                fileName: f.name,
                mimeType: item.mimeType,
                sizeBytes: f.size,
              }),
            });
            const signData = await signRes.json().catch(() => null);
            if (!signRes.ok || !signData?.ok) {
              throw new Error(
                signData?.error || `No se pudo preparar la subida (HTTP ${signRes.status}).`
              );
            }

            if (signData.mode === 'direct_supabase') {
              const supaFd = new FormData();
              supaFd.append('cacheControl', '3600');
              supaFd.append('', f);

              const xhrRes = await xhrUpload({
                url: signData.signedUrl,
                method: 'PUT',
                body: supaFd,
                headers: { 'x-upsert': 'true' },
                fallbackTotal: f.size,
                onProgress: (loaded, total, pct) => {
                  updatePendingFile(item.id, {
                    status: 'uploading',
                    loadedBytes: loaded,
                    totalBytes: total,
                    progress: pct,
                  });
                },
              });

              if (xhrRes.status < 200 || xhrRes.status >= 300) {
                let errMsg = `HTTP ${xhrRes.status}`;
                try {
                  const parsed = JSON.parse(xhrRes.responseText) as { message?: string; error?: string };
                  if (parsed.message || parsed.error) errMsg = parsed.message || parsed.error || errMsg;
                } catch {
                  // keep HTTP code
                }
                throw new Error(`Error al subir "${f.name}": ${errMsg}`);
              }

              updatePendingFile(item.id, {
                status: 'done',
                progress: 100,
                loadedBytes: f.size,
                totalBytes: f.size,
              });

              uploadedAttachments.push({
                id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                name: signData.fileName || f.name,
                size: f.size,
                type: item.mimeType,
                url: '',
                textContent,
                storageProvider: 'supabase',
                storagePath: signData.storagePath,
                externalItemId: signData.objectKey,
              });
            } else {
              const fd = new FormData();
              fd.append('file', f);
              fd.append('ticketId', activeTicket.id);
              fd.append('org', signData.org || activeTicket.org);
              fd.append('ticketNumber', signData.ticketCode || activeTicket.code);
              if (textContent) fd.append('extractedText', textContent);

              const headers: Record<string, string> = { ...googleHeaders };
              if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

              const xhrRes = await xhrUpload({
                url: '/api/attachments/upload',
                method: 'POST',
                body: fd,
                headers,
                fallbackTotal: f.size,
                onProgress: (loaded, total, pct) => {
                  updatePendingFile(item.id, {
                    status: 'uploading',
                    loadedBytes: loaded,
                    totalBytes: total,
                    progress: pct,
                  });
                },
              });

              let upData: {
                ok?: boolean;
                error?: string;
                upload?: {
                  fileName?: string;
                  webUrl?: string;
                  storageProvider?: string;
                  storagePath?: string;
                  externalItemId?: string;
                };
              } | null = null;
              try {
                upData = JSON.parse(xhrRes.responseText);
              } catch {
                upData = null;
              }

              if (xhrRes.status < 200 || xhrRes.status >= 300 || !upData?.ok || !upData?.upload) {
                throw new Error(
                  upData?.error || `Error al subir "${f.name}" (HTTP ${xhrRes.status}).`
                );
              }

              updatePendingFile(item.id, {
                status: 'done',
                progress: 100,
                loadedBytes: f.size,
                totalBytes: f.size,
              });

              uploadedAttachments.push({
                id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                name: upData.upload.fileName || f.name,
                size: f.size,
                type: item.mimeType,
                url: upData.upload.webUrl || '',
                textContent,
                storageProvider: upData.upload.storageProvider || 'onedrive',
                storagePath: upData.upload.storagePath,
                externalItemId: upData.upload.externalItemId,
                webUrl: upData.upload.webUrl,
              });
            }
          } catch (fileErr) {
            const msg = fileErr instanceof Error ? fileErr.message : 'Error al subir el archivo.';
            updatePendingFile(item.id, { status: 'error', error: msg });
            throw fileErr;
          }
        }
        setUploading(false);
      }

      const isMeetingCmd = draft.trim().startsWith('/reunion');
      const textToSend = isMeetingCmd
        ? 'Encuesta /reunion abierta — desliza en el calendario vertical para marcar tus horas disponibles.'
        : draft.trim() || `Archivo adjunto: ${uploadedAttachments.map((a) => a.name).join(', ')}`;

      const res = await authFetch(`/api/tickets/${encodeURIComponent(activeTicket.id)}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: textToSend,
          messageType: isMeetingCmd ? 'meeting_poll' : 'text',
          attachments: uploadedAttachments.length > 0 ? uploadedAttachments : undefined,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.error || 'No se pudo guardar el mensaje.');
      }
      const msgData = await res.json().catch(() => null);

      setDraft('');
      clearAllPendingFiles();
      await loadInbox(activeTicket.id);
      if (isMeetingCmd && msgData?.message?.id) {
        setReunionModal({
          ticketId: activeTicket.id,
          messageId: String(msgData.message.id),
        });
      }
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'No se pudo enviar el mensaje o archivo.'
      );
    } finally {
      setUploading(false);
      setSending(false);
    }
  };

  const openNewReunionSetup = async (ticketId: string) => {
    setUploadError(null);
    setNewReunionModal({
      ticketId,
      participants: [],
      requiredIds: [],
      loading: true,
      creating: false,
      error: null,
    });
    try {
      const res = await authFetch(
        `/api/meetings/availability?ticketId=${encodeURIComponent(ticketId)}&previewParticipants=1`
      );
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'No se pudieron cargar los participantes del chat.');
      }
      const list: Array<{
        userId: string;
        fullName: string;
        label: string;
        timezone: string;
      }> = Array.isArray(data.participants)
        ? data.participants.map((p: Record<string, unknown>) => ({
            userId: String(p.userId ?? ''),
            fullName: String(p.fullName ?? 'Participante'),
            label: String(p.label ?? p.fullName ?? 'Participante'),
            timezone: String(p.timezone ?? 'America/Lima'),
          }))
        : [];
      setNewReunionModal({
        ticketId,
        participants: list.filter((p) => p.userId),
        requiredIds: list.map((p) => p.userId).filter(Boolean),
        loading: false,
        creating: false,
        error: null,
      });
    } catch (err) {
      setNewReunionModal((prev) =>
        prev && prev.ticketId === ticketId
          ? {
              ...prev,
              loading: false,
              error:
                err instanceof Error
                  ? err.message
                  : 'No se pudieron cargar los participantes del ticket.',
            }
          : prev
      );
    }
  };

  const toggleNewReunionRequired = (userId: string) => {
    setNewReunionModal((prev) => {
      if (!prev) return prev;
      const exists = prev.requiredIds.includes(userId);
      const next = exists
        ? prev.requiredIds.filter((id) => id !== userId)
        : [...prev.requiredIds, userId];
      return { ...prev, requiredIds: next, error: null };
    });
  };

  const handleConfirmNewReunion = async () => {
    if (!newReunionModal || newReunionModal.creating || newReunionModal.loading) return;
    if (newReunionModal.requiredIds.length === 0) {
      setNewReunionModal((prev) =>
        prev ? { ...prev, error: 'Selecciona al menos 1 asistente obligatorio.' } : prev
      );
      return;
    }

    const { ticketId, requiredIds } = newReunionModal;
    setNewReunionModal((prev) => (prev ? { ...prev, creating: true, error: null } : prev));
    try {
      const res = await authFetch(`/api/tickets/${encodeURIComponent(ticketId)}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: 'Encuesta /reunion abierta — desliza en el calendario vertical para marcar tus horas disponibles.',
          messageType: 'meeting_poll',
          metadata: { requiredUserIds: requiredIds },
        }),
      });
      const msgData = await res.json().catch(() => null);
      if (!res.ok || !msgData?.message?.id) {
        throw new Error(msgData?.error || 'No se pudo abrir el coordinador /reunion.');
      }
      await loadInbox(ticketId);
      setNewReunionModal(null);
      setReunionModal({
        ticketId,
        messageId: String(msgData.message.id),
      });
    } catch (err) {
      setNewReunionModal((prev) =>
        prev
          ? {
              ...prev,
              creating: false,
              error:
                err instanceof Error ? err.message : 'No se pudo crear la encuesta /reunion.',
            }
          : prev
      );
    }
  };

  const handleOpenReunion = async () => {
    if (!activeTicket || sending || uploading) return;
    await openNewReunionSetup(activeTicket.id);
  };

  const handlePriorityChange = async (next: Priority) => {
    if (!activeTicket) return;
    const res = await authFetch(`/api/tickets/${encodeURIComponent(activeTicket.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ priority: next }),
    });
    if (res.ok) {
      setTickets((prev) =>
        prev.map((t) => (t.id === activeTicket.id ? { ...t, priority: next } : t))
      );
    }
  };

  const handleStatusChange = async (statusId: string) => {
    if (!activeTicket || role === 'client') return;
    const res = await authFetch(`/api/tickets/${encodeURIComponent(activeTicket.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ statusId }),
    });
    if (res.ok) {
      await loadInbox(activeTicket.id);
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setCreating(true);
    try {
      const res = await authFetch('/api/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newTitle.trim(),
          description: newDesc.trim(),
          organizationId: newOrgId || orgs[0]?.id,
          moduleCode: newModule,
          ticketType: newType,
          priority: newPriority,
          ...(isManager ? { assignedTo: newAssignedTo || null, estimatedHours: Number(newEstimated) || 0 } : {}),
        }),
      });
      const data = await res.json();
      if (res.ok && data?.ticket?.id) {
        setShowNewModal(false);
        setNewTitle('');
        setNewDesc('');
        await loadInbox(data.ticket.id);
        setMobileChatOpen(true);
      }
    } finally {
      setCreating(false);
    }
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
              <div className="min-w-0">
                <h1 className="font-semibold text-sm truncate">Bandeja Activa</h1>
                {!isManager && orgs.length === 1 && (
                  <div className="text-[11px] text-[var(--text-muted)] truncate">
                    Cartera: <strong>{orgs[0].name}</strong>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowNewModal(true)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-medium shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Nuevo
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                className="flex-1 text-[11px] px-1.5 py-1 rounded-md border border-[var(--border)] bg-[var(--surface-muted)]"
              >
                <option value="ALL">Todas prioridades</option>
                <option value="CRITICAL">Crítica</option>
                <option value="HIGH">Alta</option>
                <option value="MEDIUM">Media</option>
                <option value="LOW">Baja</option>
              </select>
              {orgs.length > 1 && (
                <select
                  value={orgFilter}
                  onChange={(e) => setOrgFilter(e.target.value)}
                  className="flex-1 text-[11px] px-1.5 py-1 rounded-md border border-[var(--border)] bg-[var(--surface-muted)]"
                >
                  <option value="ALL">Todas carteras</option>
                  {orgs.map((o) => (
                    <option key={o.id} value={o.name}>{o.name}</option>
                  ))}
                </select>
              )}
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
            {loading && tickets.length === 0 ? (
              <div className="p-6 text-center text-xs text-[var(--text-muted)]">
                Cargando tickets...
              </div>
            ) : (
              filtered.map((t) => {
                const isSelected = activeTicket?.id === t.id;
                const pMeta = PRIORITY_META[t.priority] ?? PRIORITY_META.MEDIUM;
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
                        {t.updatedAt ? t.updatedAt.slice(5, 10) : ''}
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
                    </div>
                  </button>
                );
              })
            )}
            {!loading && filtered.length === 0 && (
              <div className="p-6 text-center text-xs text-[var(--text-muted)]">
                No tienes tickets activos asignados.
              </div>
            )}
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
                {role !== 'client' ? (
                  <select
                    value={activeTicket.statusId}
                    onChange={(e) => handleStatusChange(e.target.value)}
                    aria-label="Estado del ticket"
                    className="hidden sm:block text-[11px] px-1.5 py-1 rounded-md border border-[var(--border)] bg-[var(--surface-muted)] font-medium"
                  >
                    {statuses.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] px-2 py-1 rounded-md bg-[var(--surface-muted)] font-medium">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: activeTicket.statusColor }}
                    />
                    {activeTicket.status}
                  </span>
                )}
                <select
                  value={activeTicket.priority}
                  onChange={(e) => handlePriorityChange(e.target.value as Priority)}
                  aria-label="Prioridad del ticket"
                  className={`text-[10px] sm:text-[11px] px-1.5 py-1 rounded-md border font-medium ${(PRIORITY_META[activeTicket.priority] ?? PRIORITY_META.MEDIUM).className}`}
                >
                  <option value="CRITICAL">Crítica</option>
                  <option value="HIGH">Alta</option>
                  <option value="MEDIUM">Media</option>
                  <option value="LOW">Baja</option>
                </select>
                <div className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--surface-muted)] text-xs whitespace-nowrap">
                  <Clock className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  {isManager && (
                    <>
                      <span>Fact: <strong>{(activeTicket.billableHours ?? 0).toFixed(1)}h</strong></span>
                      <span className="opacity-60">/ Real: {(activeTicket.realHours ?? 0).toFixed(1)}h</span>
                    </>
                  )}
                  {role === 'consultant' && (
                    <span>Mis hrs: <strong>{(activeTicket.realHours ?? 0).toFixed(1)}h</strong></span>
                  )}
                  {role === 'client' && (
                    <span>Facturable: <strong>{(activeTicket.billableHours ?? 0).toFixed(1)}h</strong></span>
                  )}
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
              {activeTicket.messages.map((m) => {
                const isMine = isOwnMessage(m, currentUser);
                return (
                  <div
                    key={m.id}
                    className={`flex ${
                      m.role === 'system'
                        ? 'justify-center'
                        : isMine
                        ? 'justify-end'
                        : 'justify-start'
                    }`}
                  >
                    {m.messageType === 'meeting_poll' ? (
                      <div className="w-full max-w-sm rounded-xl border border-indigo-500/35 bg-indigo-500/10 p-3 text-xs space-y-2 shadow-sm">
                        <div className="flex items-center gap-2 font-semibold text-indigo-800 dark:text-indigo-200">
                          <Calendar className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                          <span>Coordinador de reunión (/reunion)</span>
                        </div>
                        <p className="text-[var(--text)]/90 leading-relaxed">{m.text}</p>
                        <button
                          type="button"
                          onClick={() =>
                            setReunionModal({
                              ticketId: activeTicket.id,
                              messageId: m.id,
                            })
                          }
                          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors"
                        >
                          <Calendar className="h-3.5 w-3.5" />
                          Abrir calendario de disponibilidad
                        </button>
                      </div>
                    ) : m.role === 'system' ? (
                      <div className="max-w-lg rounded-lg border border-indigo-500/20 bg-indigo-500/10 px-3.5 py-2 text-xs text-indigo-800 dark:text-indigo-200 flex items-center gap-2">
                        <Sparkles className="h-3.5 w-3.5 shrink-0" />
                        <span>{m.text}</span>
                      </div>
                    ) : (
                      <div
                        className={`max-w-[85%] md:max-w-md rounded-2xl px-3.5 py-2.5 text-sm shadow-sm space-y-2 ${
                          isMine
                            ? 'bg-indigo-600 text-white rounded-br-sm'
                            : 'bg-[var(--surface)] border border-[var(--border)] rounded-bl-sm'
                        }`}
                      >
                        <div className="text-[10px] opacity-80 font-medium">
                          {m.sender} · {m.time}
                        </div>
                        <p className="leading-relaxed whitespace-pre-wrap break-words">{m.text}</p>
                        {m.attachments && m.attachments.length > 0 && (
                          <div className="space-y-1.5 pt-0.5">
                            {m.attachments.map((att) => (
                              <div key={att.id} className="space-y-1">
                                {isImageAttachment(att) && (!att.unavailable || att.storageProvider === 'gdrive') && (
                                  <DriveAttachmentThumb
                                    file={att}
                                    onClick={() => setViewerFile(att)}
                                  />
                                )}
                                <button
                                  type="button"
                                  onClick={() => setViewerFile(att)}
                                  className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-left transition-colors ${
                                    isMine
                                      ? 'bg-white/15 hover:bg-white/25 text-white'
                                      : 'bg-[var(--surface-muted)] hover:bg-[var(--border)]/60 text-[var(--text)]'
                                  }`}
                                >
                                  <FileText className="h-3.5 w-3.5 shrink-0" />
                                  <span className="truncate flex-1">{att.name}</span>
                                  <span className="text-[10px] opacity-80 shrink-0">
                                    {att.unavailable && !att.textContent ? 'Sin respaldo' : 'Ver'}
                                  </span>
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="p-2.5 md:p-3 border-t border-[var(--border)] bg-[var(--surface)] shrink-0 space-y-2">
              {uploadError && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-700 dark:text-rose-300">
                  <span className="truncate">{uploadError}</span>
                  <button
                    type="button"
                    onClick={() => setUploadError(null)}
                    aria-label="Cerrar error"
                    className="shrink-0 p-0.5 hover:bg-rose-500/20 rounded"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {pendingFiles.length > 0 && (
                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                  {pendingFiles.map((item) => {
                    const statusLabel =
                      item.status === 'uploading'
                        ? 'Subiendo...'
                        : item.status === 'done'
                        ? 'Subido'
                        : item.status === 'error'
                        ? 'Error'
                        : 'Listo para enviar';
                    const barColor =
                      item.status === 'done'
                        ? 'bg-emerald-500'
                        : item.status === 'error'
                        ? 'bg-rose-500'
                        : 'bg-indigo-600';
                    const total = item.totalBytes || item.size;

                    return (
                      <div
                        key={item.id}
                        className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/60 p-2 space-y-1.5"
                      >
                        <div className="flex items-center gap-2.5">
                          {item.previewUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={item.previewUrl}
                              alt={item.name}
                              className="h-10 w-10 rounded-md object-cover border border-[var(--border)] shrink-0"
                            />
                          ) : (
                            <div className="h-10 w-10 rounded-md bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                              <FileText className="h-4 w-4" />
                            </div>
                          )}

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-medium truncate">{item.name}</span>
                              <span
                                className={`inline-flex items-center gap-1 text-[10px] font-medium shrink-0 ${
                                  item.status === 'done'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : item.status === 'error'
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : item.status === 'uploading'
                                    ? 'text-indigo-600 dark:text-indigo-400'
                                    : 'text-[var(--text-muted)]'
                                }`}
                              >
                                {item.status === 'uploading' && (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                )}
                                {item.status === 'done' && (
                                  <CheckCircle2 className="h-3 w-3" />
                                )}
                                {statusLabel}
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)] font-mono mt-0.5">
                              <span>
                                {item.status === 'uploading' || item.status === 'done'
                                  ? `${formatBytes(item.loadedBytes)} / ${formatBytes(total)}`
                                  : formatBytes(item.size)}
                              </span>
                              {(item.status === 'uploading' || item.status === 'done') && (
                                <span>{item.progress}%</span>
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={uploading || sending}
                            onClick={() => removePendingFile(item.id)}
                            aria-label={`Quitar ${item.name}`}
                            className="p-1 rounded-md hover:bg-[var(--border)]/60 text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-40 shrink-0"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        {(item.status === 'uploading' || item.status === 'done' || item.status === 'error') && (
                          <div className="h-1.5 w-full rounded-full bg-[var(--border)]/60 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-150 ${barColor}`}
                              style={{ width: `${item.status === 'error' ? 100 : item.progress}%` }}
                            />
                          </div>
                        )}
                        {item.error && (
                          <div className="text-[10px] text-rose-600 dark:text-rose-400 truncate">
                            {item.error}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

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
                  disabled={uploading || sending}
                  onClick={() => fileInputRef.current?.click()}
                  title="Adjuntar archivos (hasta 50 MB)"
                  className="p-2 rounded-lg border border-[var(--border)] hover:bg-[var(--surface-muted)] disabled:opacity-50 shrink-0"
                >
                  <Paperclip className="h-4 w-4 text-[var(--text-muted)]" />
                </button>
                <button
                  type="button"
                  disabled={sending || uploading}
                  onClick={handleOpenReunion}
                  title="Abrir calendario de disponibilidad /reunion"
                  className="inline-flex items-center gap-1 px-2 py-2 rounded-lg border border-[var(--border)] text-xs font-medium hover:bg-[var(--surface-muted)] disabled:opacity-50 shrink-0"
                >
                  <Calendar className="h-3.5 w-3.5 text-indigo-600" />
                  <span className="hidden sm:inline">/reunion</span>
                </button>
                <input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && handleSend()}
                  placeholder={
                    pendingFiles.length > 0
                      ? 'Añade un comentario o caption...'
                      : 'Mensaje o /reunion...'
                  }
                  className="flex-1 min-w-0 px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="button"
                  disabled={sending || uploading || (!draft.trim() && pendingFiles.length === 0)}
                  onClick={() => handleSend()}
                  aria-label="Enviar mensaje"
                  className="p-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white transition-colors shrink-0 disabled:opacity-50"
                >
                  {sending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>
          </section>
        ) : (
          <div className="hidden lg:flex flex-1 items-center justify-center text-sm text-[var(--text-muted)]">
            <AlertCircle className="h-4 w-4 mr-2" />
            Selecciona o crea un ticket para ver la conversación.
          </div>
        )}
      </div>

      {/* Modal Nuevo Ticket */}
      {showNewModal && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setShowNewModal(false)}
        >
          <form
            onSubmit={handleCreateTicket}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-base">Crear nuevo ticket</h2>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="p-1 rounded hover:bg-[var(--surface-muted)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3">
              <label className="block space-y-1 text-xs">
                <span className="font-medium">Título *</span>
                <input required value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Ej. Error en liquidación CO..." className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-transparent text-sm" />
              </label>
              <label className="block space-y-1 text-xs">
                <span className="font-medium">Descripción inicial</span>
                <textarea rows={3} value={newDesc} onChange={(e) => setNewDesc(e.target.value)} placeholder="Describe el problema o requerimiento..." className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-transparent text-sm resize-none" />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1 text-xs">
                  <span className="font-medium">Cartera / Cliente</span>
                  <select
                    value={newOrgId || orgs[0]?.id || ''}
                    onChange={(e) => setNewOrgId(e.target.value)}
                    disabled={orgs.length <= 1}
                    className="w-full px-2.5 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm disabled:opacity-75"
                  >
                    {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </select>
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="font-medium">Módulo SAP</span>
                  <select value={newModule} onChange={(e) => setNewModule(e.target.value)} className="w-full px-2.5 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm">
                    {(modules.length > 0 ? modules : [{ code: 'CO', name: 'CO' }, { code: 'FI', name: 'FI' }, { code: 'MM', name: 'MM' }]).map((m) => (
                      <option key={m.code} value={m.code}>{m.code}</option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="font-medium">Tipo</span>
                  <select value={newType} onChange={(e) => setNewType(e.target.value as 'REQ' | 'FUNC' | 'GUIA')} className="w-full px-2.5 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm">
                    <option value="REQ">REQ</option>
                    <option value="FUNC">FUNC</option>
                    <option value="GUIA">GUIA</option>
                  </select>
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="font-medium">Prioridad</span>
                  <select value={newPriority} onChange={(e) => setNewPriority(e.target.value as Priority)} className="w-full px-2.5 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm">
                    <option value="LOW">Baja</option>
                    <option value="MEDIUM">Media</option>
                    <option value="HIGH">Alta</option>
                    <option value="CRITICAL">Crítica</option>
                  </select>
                </label>
                {isManager && (
                  <>
                    <label className="block space-y-1 text-xs">
                      <span className="font-medium">Consultor asignado</span>
                      <select value={newAssignedTo} onChange={(e) => setNewAssignedTo(e.target.value)} className="w-full px-2.5 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-sm">
                        <option value="">Sin asignar</option>
                        {consultants.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                      </select>
                    </label>
                    <label className="block space-y-1 text-xs">
                      <span className="font-medium">Horas estimadas</span>
                      <input type="number" min={0} step={0.5} value={newEstimated} onChange={(e) => setNewEstimated(e.target.value)} className="w-full px-2.5 py-2 rounded-lg border border-[var(--border)] bg-transparent text-sm font-mono" />
                    </label>
                  </>
                )}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setShowNewModal(false)} className="px-3 py-2 rounded-lg border border-[var(--border)] text-xs font-medium">
                Cancelar
              </button>
              <button type="submit" disabled={creating} className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium disabled:opacity-60">
                {creating ? 'Creando...' : 'Crear ticket'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Nueva reunión — Asistentes obligatorios vs. opcionales */}
      {newReunionModal && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => !newReunionModal.creating && setNewReunionModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-indigo-600 shrink-0" />
                <h2 className="font-semibold text-base">Nueva reunión — Asistentes</h2>
              </div>
              <button
                type="button"
                disabled={newReunionModal.creating}
                onClick={() => setNewReunionModal(null)}
                aria-label="Cerrar selector de asistentes"
                className="p-1 rounded hover:bg-[var(--surface-muted)] disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              Solo se muestran los participantes incluidos en este ticket/chat. La coincidencia
              exigirá que estén disponibles todos los <strong>obligatorios</strong> y marcará como{' '}
              <strong>bonus</strong> si también coinciden los opcionales.
            </p>

            {newReunionModal.loading ? (
              <div className="flex items-center justify-center gap-2 py-6 text-xs text-[var(--text-muted)]">
                <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                Cargando participantes del chat...
              </div>
            ) : newReunionModal.participants.length === 0 ? (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
                No hay participantes registrados en este ticket todavía.
              </div>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
                {newReunionModal.participants.map((p) => {
                  const isReq = newReunionModal.requiredIds.includes(p.userId);
                  return (
                    <button
                      key={p.userId}
                      type="button"
                      disabled={newReunionModal.creating}
                      onClick={() => toggleNewReunionRequired(p.userId)}
                      className={`w-full flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                        isReq
                          ? 'border-indigo-500/50 bg-indigo-500/10'
                          : 'border-[var(--border)] bg-[var(--surface-muted)]/40 hover:bg-[var(--surface-muted)]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium truncate">{p.label}</div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate">
                          Zona horaria: {p.timezone}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                          isReq
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-transparent text-[var(--text-muted)] border-[var(--border)]'
                        }`}
                      >
                        {isReq ? 'Obligatorio' : 'Opcional'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {newReunionModal.error && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                {newReunionModal.error}
              </div>
            )}

            {!newReunionModal.loading &&
              newReunionModal.participants.length > 0 &&
              newReunionModal.requiredIds.length === 0 && (
                <div className="text-[11px] text-amber-700 dark:text-amber-300">
                  Debes marcar al menos 1 asistente obligatorio para calcular coincidencias.
                </div>
              )}

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-[var(--text-muted)]">
                {newReunionModal.requiredIds.length} oblig. ·{' '}
                {Math.max(0, newReunionModal.participants.length - newReunionModal.requiredIds.length)} opc.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={newReunionModal.creating}
                  onClick={() => setNewReunionModal(null)}
                  className="px-3 py-2 rounded-lg border border-[var(--border)] text-xs font-medium disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={
                    newReunionModal.loading ||
                    newReunionModal.creating ||
                    newReunionModal.requiredIds.length === 0
                  }
                  onClick={handleConfirmNewReunion}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {newReunionModal.creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {newReunionModal.creating ? 'Creando...' : 'Crear y abrir calendario'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <FileViewerModal file={viewerFile} onClose={() => setViewerFile(null)} />

      {reunionModal && (
        <ReunionScheduler
          ticketId={reunionModal.ticketId}
          messageId={reunionModal.messageId}
          currentUser={currentUser}
          onClose={() => setReunionModal(null)}
          onSaved={() => {
            if (activeTicket) loadInbox(activeTicket.id);
          }}
        />
      )}
    </AppShell>
  );
}
