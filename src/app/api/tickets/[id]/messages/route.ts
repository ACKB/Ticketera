import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase';
import {
  forbiddenResponse,
  getAuthenticatedUser,
  getParticipantTicketIds,
  unauthorizedResponse,
} from '@/lib/auth-server';
import { canAccessTicket } from '@/lib/rbac';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser(req);
  if (!user) return unauthorizedResponse();

  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Supabase no configurado' }, { status: 500 });
  }

  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));
  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  const messageType = ['text', 'meeting_poll', 'system'].includes(String(body?.messageType))
    ? String(body.messageType)
    : 'text';
  const attachments = Array.isArray(body?.attachments) ? body.attachments : [];

  if (!text && attachments.length === 0) {
    return NextResponse.json({ ok: false, error: 'Mensaje vacío.' }, { status: 400 });
  }

  const filterCol = UUID_RE.test(id) ? 'id' : 'code';
  const filterVal = UUID_RE.test(id) ? id : id.toUpperCase();

  const [{ data: ticket, error: ticketErr }, participantTicketIds] = await Promise.all([
    supabase
      .from('tickets')
      .select('id, code, organization_id, assigned_to, created_by')
      .eq(filterCol, filterVal)
      .single(),
    getParticipantTicketIds(user.id),
  ]);

  if (ticketErr || !ticket) {
    return NextResponse.json({ ok: false, error: 'Ticket no encontrado.' }, { status: 404 });
  }

  if (
    !canAccessTicket(
      user,
      {
        id: String(ticket.id),
        organization_id: ticket.organization_id ? String(ticket.organization_id) : null,
        assigned_to: ticket.assigned_to ? String(ticket.assigned_to) : null,
      },
      participantTicketIds
    )
  ) {
    return forbiddenResponse('No puedes escribir en un ticket fuera de tu cartera o asignación.');
  }

  // Usar SIEMPRE el usuario autenticado verificado por JWT
  const senderId = user.id;

  const rawMeta =
    body?.metadata && typeof body.metadata === 'object'
      ? (body.metadata as Record<string, unknown>)
      : {};
  const requiredUserIds = Array.isArray(rawMeta.requiredUserIds)
    ? Array.from(
        new Set(
          rawMeta.requiredUserIds.filter(
            (v): v is string => typeof v === 'string' && UUID_RE.test(v)
          )
        )
      )
    : undefined;
  const metadata =
    messageType === 'meeting_poll' && requiredUserIds
      ? { requiredUserIds }
      : {};

  // Garantizar que quien participa en el chat figure en ticket_participants
  await supabase
    .from('ticket_participants')
    .upsert(
      { ticket_id: ticket.id, user_id: senderId, added_by: senderId },
      { onConflict: 'ticket_id,user_id', ignoreDuplicates: true }
    );

  const { data: insertedMsg, error: msgErr } = await supabase
    .from('ticket_messages')
    .insert({
      ticket_id: ticket.id,
      sender_id: senderId,
      message_type: messageType,
      body: text || `Archivo adjunto: ${attachments.map((a: { name?: string }) => a.name ?? 'archivo').join(', ')}`,
      metadata,
    })
    .select('id, ticket_id, body, message_type, metadata, created_at')
    .single();

  if (msgErr || !insertedMsg) {
    return NextResponse.json({ ok: false, error: msgErr?.message ?? 'Error al guardar mensaje' }, { status: 500 });
  }

  const savedAttachments = [];
  for (const att of attachments) {
    if (!att || typeof att.name !== 'string') continue;
    const { data: savedAtt } = await supabase
      .from('ticket_attachments')
      .insert({
        ticket_id: insertedMsg.ticket_id,
        message_id: insertedMsg.id,
        uploaded_by: senderId,
        file_name: att.name,
        storage_path: att.storagePath || `/Ticketera/general/${ticket.code}/${att.name}`,
        storage_provider: ['gdrive', 'onedrive', 'supabase', 'r2'].includes(att.storageProvider)
          ? att.storageProvider
          : 'onedrive',
        external_item_id: att.externalItemId || null,
        web_url:
          att.storageProvider === 'supabase' || (typeof att.webUrl === 'string' && /\/simulated\//i.test(att.webUrl))
            ? null
            : att.webUrl || null,
        mime_type: att.type || 'application/octet-stream',
        size_bytes: Number.isFinite(Number(att.size)) ? Math.max(0, Math.round(Number(att.size))) : 0,
        extracted_text: typeof att.textContent === 'string' ? att.textContent : '',
      })
      .select('id, file_name, storage_path, storage_provider, external_item_id, web_url, mime_type, size_bytes, extracted_text')
      .single();
    if (savedAtt) savedAttachments.push(savedAtt);
  }

  await supabase
    .from('tickets')
    .update({ updated_at: new Date().toISOString() })
    .eq('id', insertedMsg.ticket_id);

  return NextResponse.json(
    {
      ok: true,
      message: insertedMsg,
      attachments: savedAttachments,
      spawnedTicketId: insertedMsg.ticket_id !== ticket.id ? insertedMsg.ticket_id : null,
    },
    { status: 201 }
  );
}
