import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase';
import {
  forbiddenResponse,
  getAuthenticatedUser,
  getParticipantTicketIds,
  unauthorizedResponse,
} from '@/lib/auth-server';
import {
  canAccessOrganization,
  canAccessTicket,
  isManagerRole,
  sanitizeTicketHoursForRole,
} from '@/lib/rbac';
import {
  createSupabaseSignedDownloadUrls,
  isSimulatedUrl,
  stripLeadingSlash,
} from '@/lib/storage';
import {
  extractGoogleDriveFileId,
  getGoogleDrivePreviewUrls,
} from '@/lib/chat-helpers';

function formatUserLabel(u: {
  full_name?: string | null;
  company?: string | null;
  job_title?: string | null;
  role?: string | null;
} | null): string {
  if (!u?.full_name) return 'Sin asignar';
  const company = u.company?.trim();
  const job = u.job_title?.trim() || u.role?.trim();
  return [u.full_name, company, job].filter(Boolean).join(' - ');
}

export async function GET(req: Request) {
  const user = await getAuthenticatedUser(req);
  if (!user) return unauthorizedResponse();

  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Supabase no configurado' }, { status: 500 });
  }

  const { searchParams } = new URL(req.url);
  const archivedParam = searchParams.get('archived');
  const orgFilter = searchParams.get('org') ?? 'ALL';
  const priorityFilter = searchParams.get('priority') ?? 'ALL';
  const q = (searchParams.get('q') ?? '').trim().toLowerCase();

  let query = supabase
    .from('tickets')
    .select(
      `
      id, code, title, description, ticket_type, module_code, priority,
      status_id, organization_id, assigned_to, created_by, parent_ticket_id,
      estimated_hours, hours_actual, hours_billable, approval_status,
      is_archived, created_at, updated_at,
      organizations(id, code, name, currency, timezone),
      workflow_statuses(id, code, label, color, is_closed, sort_order),
      assignee:users!tickets_assigned_to_fkey(id, full_name, company, job_title, role, email),
      creator:users!tickets_created_by_fkey(id, full_name, company, job_title, role, email),
      ticket_messages(
        id, body, message_type, created_at, sender_id,
        sender:users!ticket_messages_sender_id_fkey(id, full_name, company, job_title, role, email),
        ticket_attachments(id, file_name, storage_path, storage_provider, external_item_id, web_url, mime_type, size_bytes, extracted_text)
      )
      `
    )
    .order('updated_at', { ascending: false });

  if (archivedParam === 'true') query = query.eq('is_archived', true);
  if (archivedParam === 'false') query = query.eq('is_archived', false);
  if (priorityFilter !== 'ALL') query = query.eq('priority', priorityFilter);

  const [
    { data: rows, error },
    { data: statuses },
    { data: orgs },
    { data: users },
    { data: modules },
    participantTicketIds,
  ] = await Promise.all([
    query,
    supabase.from('workflow_statuses').select('id, code, label, color, sort_order, is_default, is_closed').order('sort_order'),
    supabase.from('organizations').select('id, code, name, currency, timezone').eq('is_active', true).order('name'),
    supabase.from('users').select('id, full_name, company, job_title, role, email, modules').eq('is_active', true).order('full_name'),
    supabase.from('sap_modules').select('code, name').eq('is_active', true).order('sort_order'),
    getParticipantTicketIds(user.id),
  ]);

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  const accessibleRows = (rows ?? []).filter((row: Record<string, unknown>) =>
    canAccessTicket(
      user,
      {
        id: String(row.id),
        organization_id: row.organization_id ? String(row.organization_id) : null,
        assigned_to: row.assigned_to ? String(row.assigned_to) : null,
      },
      participantTicketIds
    )
  );

  // Firmar en lote las URLs privadas de Supabase Storage solo para tickets accesibles
  const supabaseKeysToSign: string[] = [];
  for (const row of accessibleRows as Array<Record<string, unknown>>) {
    const rawMessages = (Array.isArray(row.ticket_messages) ? row.ticket_messages : []) as Array<Record<string, unknown>>;
    for (const m of rawMessages) {
      const rawAtts = (Array.isArray(m.ticket_attachments) ? m.ticket_attachments : []) as Array<Record<string, unknown>>;
      for (const a of rawAtts) {
        const provider = String(a.storage_provider ?? '');
        const extId = String(a.external_item_id ?? '');
        const rawPath = String(a.storage_path ?? '');
        if (provider === 'supabase' && !extId.startsWith('sim-') && rawPath) {
          supabaseKeysToSign.push(stripLeadingSlash(rawPath));
        }
      }
    }
  }
  const signedUrls = await createSupabaseSignedDownloadUrls(supabaseKeysToSign, 3600);

  const tickets = accessibleRows
    .map((row: Record<string, unknown>) => {
      const org = row.organizations as { id?: string; name?: string; currency?: string } | null;
      const st = row.workflow_statuses as { id?: string; code?: string; label?: string; color?: string; is_closed?: boolean } | null;
      const assignee = row.assignee as { id?: string; full_name?: string; company?: string; job_title?: string; role?: string } | null;
      const rawMessages = (Array.isArray(row.ticket_messages) ? row.ticket_messages : []) as Array<Record<string, unknown>>;
      rawMessages.sort((a, b) => String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')));

      const messages = rawMessages.map((m) => {
        const sender = m.sender as {
          id?: string;
          full_name?: string;
          company?: string;
          job_title?: string;
          role?: string;
          email?: string;
        } | null;
        const msgType = String(m.message_type ?? 'text');
        const senderRole: 'client' | 'consultant' | 'system' =
          msgType === 'system' || msgType === 'meeting_poll'
            ? 'system'
            : sender?.role === 'client'
            ? 'client'
            : 'consultant';
        const rawAtts = (Array.isArray(m.ticket_attachments) ? m.ticket_attachments : []) as Array<Record<string, unknown>>;
        return {
          id: String(m.id),
          senderId: String(m.sender_id ?? sender?.id ?? ''),
          senderEmail: String(sender?.email ?? '').trim().toLowerCase(),
          sender: msgType === 'system' ? 'Sistema / Laya AI' : formatUserLabel(sender),
          role: senderRole,
          messageType: msgType,
          text: String(m.body ?? ''),
          time: m.created_at
            ? new Date(String(m.created_at)).toLocaleTimeString('es-PE', {
                hour: '2-digit',
                minute: '2-digit',
                timeZone: 'America/Lima',
              })
            : '',
          createdAt: String(m.created_at ?? ''),
          attachments: rawAtts.map((a) => {
            const attId = String(a.id);
            const storageProvider = String(a.storage_provider ?? 'onedrive');
            const storagePath = String(a.storage_path ?? '');
            const extId = String(a.external_item_id ?? '');
            const rawWebUrl = typeof a.web_url === 'string' ? a.web_url : '';
            const extractedText = typeof a.extracted_text === 'string' ? a.extracted_text : '';

            const driveFileId =
              storageProvider === 'gdrive' || /drive\.google\.com/i.test(rawWebUrl)
                ? extractGoogleDriveFileId({ externalItemId: extId, webUrl: rawWebUrl })
                : null;
            const driveUrls = driveFileId ? getGoogleDrivePreviewUrls(driveFileId) : null;

            const signedUrl =
              storageProvider === 'supabase' && !extId.startsWith('sim-') && storagePath
                ? signedUrls.get(stripLeadingSlash(storagePath)) ?? ''
                : '';
            const validWebUrl = rawWebUrl && !isSimulatedUrl(rawWebUrl) ? rawWebUrl : '';
            const dataUrl = extractedText
              ? 'data:text/plain;charset=utf-8,' + encodeURIComponent(extractedText)
              : '';
            const resolvedUrl = signedUrl || validWebUrl || driveUrls?.viewUrl || dataUrl;

            return {
              id: attId,
              name: String(a.file_name ?? 'archivo'),
              size: Number(a.size_bytes ?? 0),
              type: String(a.mime_type ?? 'application/octet-stream'),
              url: resolvedUrl,
              textContent: extractedText || undefined,
              storageProvider,
              storagePath,
              externalItemId: extId || undefined,
              ...(driveFileId && driveUrls
                ? {
                    proxyUrl: `/api/attachments/${encodeURIComponent(attId)}/content`,
                    thumbnailUrl: driveUrls.thumbnailUrl,
                    embedUrl: driveUrls.embedPreviewUrl,
                    downloadUrl: driveUrls.downloadUrl,
                  }
                : {}),
              unavailable: !resolvedUrl,
            };
          }),
        };
      });

      const baseTicket = {
        id: String(row.id),
        code: String(row.code ?? ''),
        orgId: String(row.organization_id ?? ''),
        org: org?.name ?? 'Sin cartera',
        title: String(row.title ?? ''),
        description: String(row.description ?? ''),
        module: String(row.module_code ?? 'CO'),
        type: String(row.ticket_type ?? 'REQ') as 'REQ' | 'FUNC' | 'GUIA',
        priority: String(row.priority ?? 'MEDIUM') as 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL',
        statusId: String(row.status_id ?? ''),
        status: st?.label ?? 'Abierto',
        statusCode: st?.code ?? 'OPEN',
        statusColor: st?.color ?? '#3b82f6',
        isArchived: Boolean(row.is_archived),
        assignedTo: row.assigned_to ? String(row.assigned_to) : null,
        consultant: formatUserLabel(assignee),
        updatedAt: String(row.updated_at ?? row.created_at ?? ''),
        createdAt: String(row.created_at ?? ''),
        estimatedHours: Number(row.estimated_hours ?? 0),
        billableHours: Number(row.hours_billable ?? 0),
        realHours: Number(row.hours_actual ?? 0),
        approvalStatus: String(row.approval_status ?? 'pending_review'),
        currency: String(org?.currency ?? 'PEN'),
        messages,
      };

      return sanitizeTicketHoursForRole(baseTicket, user.role);
    })
    .filter((t) => {
      if (orgFilter !== 'ALL' && t.org !== orgFilter) return false;
      if (!q) return true;
      return (
        t.code.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        t.module.toLowerCase().includes(q) ||
        t.consultant.toLowerCase().includes(q) ||
        t.org.toLowerCase().includes(q)
      );
    });

  // Filtrar también el catálogo de carteras según permisos del usuario
  const visibleOrgs = (orgs ?? []).filter((o) =>
    canAccessOrganization(user, String(o.id))
  );

  // Clientes no reciben la lista completa de otros usuarios/consultores internos
  const visibleUsers = isManagerRole(user.role)
    ? (users ?? []).map((u) => ({ ...u, label: formatUserLabel(u) }))
    : [];

  return NextResponse.json({
    ok: true,
    currentUser: user,
    tickets,
    statuses: statuses ?? [],
    organizations: visibleOrgs,
    users: visibleUsers,
    modules: modules ?? [],
  });
}

export async function POST(req: Request) {
  const user = await getAuthenticatedUser(req);
  if (!user) return unauthorizedResponse();

  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Supabase no configurado' }, { status: 500 });
  }

  const body = await req.json().catch(() => ({}));
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  const description = typeof body?.description === 'string' ? body.description.trim() : '';
  if (!title) {
    return NextResponse.json({ ok: false, error: 'El título del ticket es obligatorio.' }, { status: 400 });
  }

  const { data: openStatus } = await supabase
    .from('workflow_statuses')
    .select('id')
    .eq('is_closed', false)
    .order('is_default', { ascending: false })
    .order('sort_order', { ascending: true })
    .limit(1)
    .single();

  if (!openStatus) {
    return NextResponse.json({ ok: false, error: 'No hay estados abiertos configurados.' }, { status: 400 });
  }

  let organizationId =
    typeof body?.organizationId === 'string' && body.organizationId.trim()
      ? body.organizationId.trim()
      : '';

  if (user.role === 'client') {
    if (!organizationId) {
      organizationId = user.assignedOrgIds[0] ?? '';
    }
    if (!organizationId || !user.assignedOrgIds.includes(organizationId)) {
      return forbiddenResponse('Solo puedes crear tickets para tu empresa asignada.');
    }
  } else if (!organizationId) {
    if (user.role === 'consultant' && user.assignedOrgIds.length > 0) {
      organizationId = user.assignedOrgIds[0];
    } else {
      const { data: firstOrg } = await supabase.from('organizations').select('id').limit(1).single();
      organizationId = firstOrg?.id ?? '';
    }
  }

  if (user.role === 'consultant' && organizationId && !canAccessOrganization(user, organizationId)) {
    return forbiddenResponse('No tienes acceso a esa cartera.');
  }

  // Nunca permitir suplantar created_by
  const createdBy = user.id;

  const assignedTo = isManagerRole(user.role)
    ? typeof body?.assignedTo === 'string' && body.assignedTo.trim()
      ? body.assignedTo.trim()
      : null
    : user.role === 'consultant'
    ? user.id
    : null;

  const ticketType = ['REQ', 'FUNC', 'GUIA'].includes(String(body?.ticketType))
    ? String(body.ticketType)
    : 'REQ';
  const priority = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(String(body?.priority))
    ? String(body.priority)
    : 'MEDIUM';
  const moduleCode =
    typeof body?.moduleCode === 'string' && body.moduleCode.trim()
      ? body.moduleCode.trim().toUpperCase()
      : 'CO';
  const estimatedHours =
    isManagerRole(user.role) && Number.isFinite(Number(body?.estimatedHours))
      ? Math.max(0, Number(body.estimatedHours))
      : 0;

  const { data: created, error } = await supabase
    .from('tickets')
    .insert({
      code: '',
      title,
      description,
      ticket_type: ticketType,
      module_code: moduleCode,
      priority,
      status_id: openStatus.id,
      organization_id: organizationId,
      assigned_to: assignedTo,
      created_by: createdBy,
      estimated_hours: estimatedHours,
      hours_actual: 0,
      hours_billable: 0,
      approval_status: 'pending_review',
    })
    .select('id, code, title')
    .single();

  if (error || !created) {
    return NextResponse.json({ ok: false, error: error?.message ?? 'Error al crear ticket' }, { status: 500 });
  }

  const initialParticipants = Array.from(
    new Set([createdBy, ...(assignedTo ? [assignedTo] : [])])
  ).map((uid) => ({
    ticket_id: created.id,
    user_id: uid,
    added_by: createdBy,
  }));
  await supabase
    .from('ticket_participants')
    .upsert(initialParticipants, { onConflict: 'ticket_id,user_id', ignoreDuplicates: true });

  if (description) {
    await supabase.from('ticket_messages').insert({
      ticket_id: created.id,
      sender_id: createdBy,
      message_type: 'text',
      body: description,
    });
  }

  const participantRows = Array.from(new Set([createdBy, assignedTo].filter((id): id is string => Boolean(id))))
    .map((uid) => ({ ticket_id: created.id, user_id: uid, added_by: createdBy }));
  if (participantRows.length > 0) {
    await supabase.from('ticket_participants').upsert(participantRows, { onConflict: 'ticket_id,user_id' });
  }

  return NextResponse.json({ ok: true, ticket: created }, { status: 201 });
}
