import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase';
import {
  forbiddenResponse,
  getAuthenticatedUser,
  getParticipantTicketIds,
  unauthorizedResponse,
} from '@/lib/auth-server';
import { canAccessTicket } from '@/lib/rbac';
import {
  buildPrudentSuggestionMessage,
  findExactOverlaps,
  mergeUtcSlots,
  type TimeSlotUtc,
} from '@/lib/timezone';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const LANE_COLORS = [
  '#4f46e5', // indigo
  '#059669', // emerald
  '#d97706', // amber
  '#e11d48', // rose
  '#0891b2', // cyan
  '#7c3aed', // violet
] as const;

interface ParticipantDto {
  userId: string;
  label: string;
  fullName: string;
  role: string;
  timezone: string;
  workStartTime: string;
  workEndTime: string;
  workDays: number[];
  color: string;
  slots: TimeSlotUtc[];
}

function formatParticipantLabel(u: {
  full_name?: string | null;
  company?: string | null;
  job_title?: string | null;
  role?: string | null;
}): string {
  const name = u.full_name?.trim() || 'Participante';
  const company = u.company?.trim();
  const job = u.job_title?.trim() || u.role?.trim();
  return [name, company, job].filter(Boolean).join(' - ');
}

async function loadAvailabilityPayload(params: {
  ticketId: string;
  messageId: string;
  viewerId: string;
}) {
  const supabase = getSupabaseServerClient();
  if (!supabase) throw new Error('Supabase no configurado.');

  const [{ data: ticket }, { data: slotRows }, { data: participantRows }, { data: msgRows }] =
    await Promise.all([
      supabase
        .from('tickets')
        .select('id, code, created_by, assigned_to')
        .eq('id', params.ticketId)
        .maybeSingle(),
      supabase
        .from('meeting_availability_slots')
        .select('id, user_id, slot_start_utc, slot_end_utc')
        .eq('message_id', params.messageId)
        .order('slot_start_utc', { ascending: true }),
      supabase
        .from('ticket_participants')
        .select('user_id')
        .eq('ticket_id', params.ticketId),
      supabase
        .from('ticket_messages')
        .select('sender_id')
        .eq('ticket_id', params.ticketId),
    ]);

  const userIdSet = new Set<string>();
  userIdSet.add(params.viewerId);
  if (ticket?.created_by) userIdSet.add(String(ticket.created_by));
  if (ticket?.assigned_to) userIdSet.add(String(ticket.assigned_to));
  for (const r of participantRows ?? []) {
    if (r.user_id) userIdSet.add(String(r.user_id));
  }
  for (const r of msgRows ?? []) {
    if (r.sender_id) userIdSet.add(String(r.sender_id));
  }
  for (const r of slotRows ?? []) {
    if (r.user_id) userIdSet.add(String(r.user_id));
  }

  const userIds = Array.from(userIdSet);
  const { data: usersData } = userIds.length
    ? await supabase
        .from('users')
        .select('id, full_name, company, job_title, role, timezone, work_start_time, work_end_time, work_days')
        .in('id', userIds)
    : { data: [] };

  const slotsByUser = new Map<string, TimeSlotUtc[]>();
  for (const s of slotRows ?? []) {
    const uid = String(s.user_id);
    const list = slotsByUser.get(uid) ?? [];
    list.push({
      startUtc: new Date(String(s.slot_start_utc)).toISOString(),
      endUtc: new Date(String(s.slot_end_utc)).toISOString(),
    });
    slotsByUser.set(uid, list);
  }

  const userMap = new Map<string, Record<string, unknown>>();
  for (const u of usersData ?? []) {
    userMap.set(String(u.id), u as Record<string, unknown>);
  }

  // Always place viewer first so they get the primary indigo color
  const orderedIds = [
    params.viewerId,
    ...userIds.filter((id) => id !== params.viewerId).sort(),
  ];

  const participants: ParticipantDto[] = orderedIds
    .filter((id) => userMap.has(id) || slotsByUser.has(id))
    .map((id, idx) => {
      const u = userMap.get(id);
      return {
        userId: id,
        label: u
          ? formatParticipantLabel({
              full_name: u.full_name ? String(u.full_name) : null,
              company: u.company ? String(u.company) : null,
              job_title: u.job_title ? String(u.job_title) : null,
              role: u.role ? String(u.role) : null,
            })
          : 'Participante',
        fullName: u?.full_name ? String(u.full_name) : 'Participante',
        role: u?.role ? String(u.role) : 'participant',
        timezone: u?.timezone ? String(u.timezone) : 'America/Lima',
        workStartTime: String(u?.work_start_time ?? '09:00').slice(0, 5),
        workEndTime: String(u?.work_end_time ?? '18:00').slice(0, 5),
        workDays: Array.isArray(u?.work_days)
          ? (u.work_days as unknown[]).map((d) => Number(d)).filter((d) => Number.isFinite(d))
          : [1, 2, 3, 4, 5],
        color: LANE_COLORS[idx % LANE_COLORS.length],
        slots: mergeUtcSlots(slotsByUser.get(id) ?? []),
      };
    });

  const activeParticipants = participants.filter((p) => p.slots.length > 0);
  const overlaps =
    activeParticipants.length >= 2
      ? findExactOverlaps(activeParticipants.map((p) => ({ userId: p.userId, slots: p.slots })))
      : [];

  return {
    ticketId: params.ticketId,
    messageId: params.messageId,
    participants,
    activeParticipantCount: activeParticipants.length,
    overlaps,
    suggestionMessage:
      activeParticipants.length >= 2
        ? buildPrudentSuggestionMessage(overlaps)
        : activeParticipants.length === 1
        ? 'Tu disponibilidad fue guardada. Falta que otro participante marque sus bloques para calcular la coincidencia exacta.'
        : 'Desliza sobre tu columna para agregar tus bloques de disponibilidad.',
  };
}

export async function GET(req: Request) {
  const user = await getAuthenticatedUser(req);
  if (!user) return unauthorizedResponse();

  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Supabase no configurado.' }, { status: 500 });
  }

  const { searchParams } = new URL(req.url);
  const ticketId = (searchParams.get('ticketId') ?? '').trim();
  let messageId = (searchParams.get('messageId') ?? '').trim();

  if (!UUID_RE.test(ticketId)) {
    return NextResponse.json({ ok: false, error: 'ticketId inválido.' }, { status: 400 });
  }

  const [{ data: ticket }, participantTicketIds] = await Promise.all([
    supabase
      .from('tickets')
      .select('id, organization_id, assigned_to')
      .eq('id', ticketId)
      .maybeSingle(),
    getParticipantTicketIds(user.id),
  ]);

  if (!ticket) {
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
    return forbiddenResponse('No tienes acceso a la disponibilidad de este ticket.');
  }

  // Si no se especificó messageId, buscar la última tarjeta meeting_poll del ticket
  if (!messageId || !UUID_RE.test(messageId)) {
    const { data: latestPoll } = await supabase
      .from('ticket_messages')
      .select('id')
      .eq('ticket_id', ticketId)
      .eq('message_type', 'meeting_poll')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!latestPoll?.id) {
      return NextResponse.json({
        ok: true,
        hasPoll: false,
        ticketId,
        messageId: null,
        participants: [],
        activeParticipantCount: 0,
        overlaps: [],
        suggestionMessage: 'Aún no se ha abierto una encuesta /reunion en este ticket.',
      });
    }
    messageId = String(latestPoll.id);
  }

  const payload = await loadAvailabilityPayload({
    ticketId,
    messageId,
    viewerId: user.id,
  });

  return NextResponse.json({ ok: true, hasPoll: true, ...payload });
}

export async function PUT(req: Request) {
  const user = await getAuthenticatedUser(req);
  if (!user) return unauthorizedResponse();

  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Supabase no configurado.' }, { status: 500 });
  }

  const body = await req.json().catch(() => ({}));
  const ticketId = typeof body?.ticketId === 'string' ? body.ticketId.trim() : '';
  const messageId = typeof body?.messageId === 'string' ? body.messageId.trim() : '';
  const rawSlots = Array.isArray(body?.slots) ? body.slots : [];

  if (!UUID_RE.test(ticketId) || !UUID_RE.test(messageId)) {
    return NextResponse.json(
      { ok: false, error: 'ticketId y messageId válidos son obligatorios.' },
      { status: 400 }
    );
  }

  if (rawSlots.length > 100) {
    return NextResponse.json(
      { ok: false, error: 'Máximo 100 bloques de disponibilidad por encuesta.' },
      { status: 400 }
    );
  }

  const [{ data: ticket }, { data: msg }, participantTicketIds] = await Promise.all([
    supabase
      .from('tickets')
      .select('id, organization_id, assigned_to')
      .eq('id', ticketId)
      .maybeSingle(),
    supabase
      .from('ticket_messages')
      .select('id, ticket_id')
      .eq('id', messageId)
      .eq('ticket_id', ticketId)
      .maybeSingle(),
    getParticipantTicketIds(user.id),
  ]);

  if (!ticket || !msg) {
    return NextResponse.json(
      { ok: false, error: 'Ticket o encuesta /reunion no encontrados.' },
      { status: 404 }
    );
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
    return forbiddenResponse('No puedes editar disponibilidad en este ticket.');
  }

  const normalized = mergeUtcSlots(
    rawSlots
      .filter((s: unknown): s is { startUtc: string; endUtc: string } => {
        if (!s || typeof s !== 'object') return false;
        const item = s as Record<string, unknown>;
        return typeof item.startUtc === 'string' && typeof item.endUtc === 'string';
      })
      .map((s: { startUtc: string; endUtc: string }) => ({
        startUtc: s.startUtc,
        endUtc: s.endUtc,
      }))
  );

  // Reemplazar ÚNICAMENTE los bloques del usuario autenticado en esta encuesta
  const { error: delErr } = await supabase
    .from('meeting_availability_slots')
    .delete()
    .eq('message_id', messageId)
    .eq('user_id', user.id);

  if (delErr) {
    return NextResponse.json({ ok: false, error: delErr.message }, { status: 500 });
  }

  if (normalized.length > 0) {
    const insertRows = normalized.map((s) => ({
      user_id: user.id,
      ticket_id: ticketId,
      message_id: messageId,
      slot_start_utc: s.startUtc,
      slot_end_utc: s.endUtc,
    }));

    const { error: insErr } = await supabase
      .from('meeting_availability_slots')
      .insert(insertRows);

    if (insErr) {
      return NextResponse.json({ ok: false, error: insErr.message }, { status: 500 });
    }
  }

  const payload = await loadAvailabilityPayload({
    ticketId,
    messageId,
    viewerId: user.id,
  });

  return NextResponse.json({ ok: true, hasPoll: true, savedCount: normalized.length, ...payload });
}
