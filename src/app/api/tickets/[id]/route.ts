import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Supabase no configurado' }, { status: 500 });
  }

  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));
  const patch: Record<string, unknown> = {};

  if (typeof body?.statusId === 'string' && body.statusId.trim()) {
    patch.status_id = body.statusId.trim();
  }
  if (typeof body?.priority === 'string' && ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(body.priority)) {
    patch.priority = body.priority;
  }
  if (body?.assignedTo === null || (typeof body?.assignedTo === 'string' && body.assignedTo.trim())) {
    patch.assigned_to = body.assignedTo ? body.assignedTo.trim() : null;
  }
  if (typeof body?.title === 'string' && body.title.trim()) {
    patch.title = body.title.trim();
  }
  if (typeof body?.moduleCode === 'string' && body.moduleCode.trim()) {
    patch.module_code = body.moduleCode.trim().toUpperCase();
  }
  if (typeof body?.ticketType === 'string' && ['REQ', 'FUNC', 'GUIA'].includes(body.ticketType)) {
    patch.ticket_type = body.ticketType;
  }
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

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ ok: false, error: 'Sin campos para actualizar.' }, { status: 400 });
  }

  const filterCol = UUID_RE.test(id) ? 'id' : 'code';
  const filterVal = UUID_RE.test(id) ? id : id.toUpperCase();

  const { data, error } = await supabase
    .from('tickets')
    .update(patch)
    .eq(filterCol, filterVal)
    .select('id, code, status_id, priority, assigned_to, is_archived, estimated_hours, hours_actual, hours_billable, approval_status')
    .single();

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, ticket: data });
}
