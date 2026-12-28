import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase';
import {
  forbiddenResponse,
  getAuthenticatedUser,
  getParticipantTicketIds,
  unauthorizedResponse,
} from '@/lib/auth-server';
import {
  canAccessTicket,
  isManagerRole,
  sanitizeTicketHoursForRole,
} from '@/lib/rbac';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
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
  const filterCol = UUID_RE.test(id) ? 'id' : 'code';
  const filterVal = UUID_RE.test(id) ? id : id.toUpperCase();

  const [{ data: row, error }, participantTicketIds] = await Promise.all([
    supabase
      .from('tickets')
      .select(
        `
        id, code, title, description, ticket_type, module_code, priority,
        status_id, organization_id, assigned_to, created_by,
        estimated_hours, hours_actual, hours_billable, approval_status,
        is_archived, created_at, updated_at,
        organizations(name, currency),
        workflow_statuses(label, color),
        assignee:users!tickets_assigned_to_fkey(full_name, company, job_title, role)
        `
      )
      .eq(filterCol, filterVal)
      .maybeSingle(),
    getParticipantTicketIds(user.id),
  ]);

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  if (!row) {
    return NextResponse.json({ ok: false, error: 'Ticket no encontrado.' }, { status: 404 });
  }

  if (
    !canAccessTicket(
      user,
      {
        id: String(row.id),
        organization_id: row.organization_id ? String(row.organization_id) : null,
        assigned_to: row.assigned_to ? String(row.assigned_to) : null,
      },
      participantTicketIds
    )
  ) {
    return forbiddenResponse('No tienes acceso a este ticket.');
  }

  const org = row.organizations as { name?: string; currency?: string } | null;
  const st = row.workflow_statuses as { label?: string; color?: string } | null;
  const assignee = row.assignee as { full_name?: string; company?: string; job_title?: string; role?: string } | null;

  const dto = sanitizeTicketHoursForRole(
    {
      id: String(row.id),
      code: String(row.code ?? ''),
      title: String(row.title ?? ''),
      description: String(row.description ?? ''),
      org: org?.name ?? 'Sin cartera',
      currency: String(org?.currency ?? 'PEN'),
      module: String(row.module_code ?? 'CO'),
      type: String(row.ticket_type ?? 'REQ'),
      priority: String(row.priority ?? 'MEDIUM'),
      status: st?.label ?? 'Abierto',
      statusColor: st?.color ?? '#3b82f6',
      consultant: assignee?.full_name
        ? [assignee.full_name, assignee.company, assignee.job_title || assignee.role]
            .filter(Boolean)
            .join(' - ')
        : 'Sin asignar',
      estimatedHours: Number(row.estimated_hours ?? 0),
      realHours: Number(row.hours_actual ?? 0),
      billableHours: Number(row.hours_billable ?? 0),
      approvalStatus: String(row.approval_status ?? 'pending_review'),
    },
    user.role
  );

  return NextResponse.json({ ok: true, ticket: dto, role: user.role });
}

export async function PATCH(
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
  const filterCol = UUID_RE.test(id) ? 'id' : 'code';
  const filterVal = UUID_RE.test(id) ? id : id.toUpperCase();

  const [{ data: existing }, participantTicketIds] = await Promise.all([
    supabase
      .from('tickets')
      .select('id, organization_id, assigned_to')
      .eq(filterCol, filterVal)
      .maybeSingle(),
    getParticipantTicketIds(user.id),
  ]);

  if (!existing) {
    return NextResponse.json({ ok: false, error: 'Ticket no encontrado.' }, { status: 404 });
  }

  if (
    !canAccessTicket(
      user,
      {
        id: String(existing.id),
        organization_id: existing.organization_id ? String(existing.organization_id) : null,
        assigned_to: existing.assigned_to ? String(existing.assigned_to) : null,
      },
      participantTicketIds
    )
  ) {
    return forbiddenResponse('No tienes permisos sobre este ticket.');
  }

  const body = await req.json().catch(() => ({}));
  const isManager = isManagerRole(user.role);

  // Solo admin / dispatcher pueden editar horas, aprobación o asignación
  if (
    !isManager &&
    (body?.estimatedHours !== undefined ||
      body?.hoursActual !== undefined ||
      body?.hoursBillable !== undefined ||
      body?.approvalStatus !== undefined ||
      (user.role === 'client' && body?.assignedTo !== undefined))
  ) {
    return forbiddenResponse('Solo admin o dispatcher pueden modificar horas, aprobación o asignación.');
  }

  const patch: Record<string, unknown> = {};

  if (typeof body?.statusId === 'string' && body.statusId.trim() && user.role !== 'client') {
    patch.status_id = body.statusId.trim();
  }
  if (typeof body?.priority === 'string' && ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(body.priority)) {
    patch.priority = body.priority;
  }
  if (isManager && (body?.assignedTo === null || (typeof body?.assignedTo === 'string' && body.assignedTo.trim()))) {
    patch.assigned_to = body.assignedTo ? body.assignedTo.trim() : null;
  }
  if (typeof body?.title === 'string' && body.title.trim()) {
    patch.title = body.title.trim();
  }
  if (typeof body?.moduleCode === 'string' && body.moduleCode.trim() && user.role !== 'client') {
    patch.module_code = body.moduleCode.trim().toUpperCase();
  }
  if (typeof body?.ticketType === 'string' && ['REQ', 'FUNC', 'GUIA'].includes(body.ticketType) && user.role !== 'client') {
    patch.ticket_type = body.ticketType;
  }
  if (isManager) {
    if (body?.estimatedHours !== undefined && Number.isFinite(Number(body.estimatedHours))) {
      patch.estimated_hours = Math.max(0, Number(body.estimatedHours));
    }
    if (body?.hoursActual !== undefined && Number.isFinite(Number(body.hoursActual))) {
      const val = Math.max(0, Number(body.hoursActual));
      patch.hours_actual = val;
      patch.real_hours = val;
    }
    if (body?.hoursBillable !== undefined && Number.isFinite(Number(body.hoursBillable))) {
      const val = Math.max(0, Number(body.hoursBillable));
      patch.hours_billable = val;
      patch.billable_hours = val;
    }
    if (typeof body?.approvalStatus === 'string' && ['pending_review', 'approved', 'adjusted'].includes(body.approvalStatus)) {
      patch.approval_status = body.approvalStatus;
    }
  }

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ ok: false, error: 'Sin campos permitidos para actualizar.' }, { status: 400 });
  }

  const { data, error } = await supabase
    .from('tickets')
    .update(patch)
    .eq('id', existing.id)
    .select('id, code, status_id, priority, assigned_to, is_archived')
    .single();

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, ticket: data });
}
