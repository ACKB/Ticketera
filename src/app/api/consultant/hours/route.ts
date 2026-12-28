import { NextResponse } from 'next/server';
import { getConsultantHoursView, logConsultantHours } from '@/lib/hours-data';
import {
  forbiddenResponse,
  getAuthenticatedUser,
  getParticipantTicketIds,
  unauthorizedResponse,
} from '@/lib/auth-server';
import { canAccessTicket, isManagerRole } from '@/lib/rbac';
import { getSupabaseServerClient } from '@/lib/supabase';
import type { WorkType } from '@/lib/types';

const ALLOWED_WORK_TYPES: ReadonlySet<WorkType> = new Set([
  'analysis',
  'development',
  'testing',
  'meeting',
  'support',
  'documentation',
]);

/**
 * Endpoint exclusivo para consultores (y supervisión de admin/dispatcher).
 * - client: 403 Forbidden.
 * - consultant: forzado a su propio user.id (nunca puede consultar ni registrar por otro).
 * - NUNCA expone hours_billable, tarifas del cliente ni ganancia neta.
 */
export async function GET(req: Request) {
  const user = await getAuthenticatedUser(req);
  if (!user) return unauthorizedResponse();
  if (user.role === 'client') {
    return forbiddenResponse('Los clientes no tienen acceso a horas internas de consultores.');
  }

  const { searchParams } = new URL(req.url);
  const requestedId = isManagerRole(user.role)
    ? searchParams.get('consultantId')?.trim() || undefined
    : user.id;

  const view = await getConsultantHoursView(requestedId);

  return NextResponse.json({
    consultantId: view.consultantId,
    consultants: isManagerRole(user.role)
      ? view.consultants
      : view.consultants.filter((c) => c.id === user.id),
    tickets: view.tickets,
    entries: view.entries,
    dataSource: view.dataSource,
  });
}

export async function POST(req: Request) {
  const user = await getAuthenticatedUser(req);
  if (!user) return unauthorizedResponse();
  if (user.role === 'client') {
    return forbiddenResponse('Los clientes no pueden registrar horas de consultoría.');
  }

  const body = await req.json().catch(() => ({}));
  const consultantId = isManagerRole(user.role)
    ? typeof body?.consultantId === 'string' && body.consultantId.trim()
      ? body.consultantId.trim()
      : user.id
    : user.id;
  const ticketId = typeof body?.ticketId === 'string' ? body.ticketId.trim() : '';
  const workDate =
    typeof body?.workDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.workDate)
      ? body.workDate
      : new Date().toISOString().slice(0, 10);
  const workTypeRaw = typeof body?.workType === 'string' ? body.workType.trim() : 'analysis';
  const workType: WorkType = ALLOWED_WORK_TYPES.has(workTypeRaw as WorkType)
    ? (workTypeRaw as WorkType)
    : 'analysis';
  const hoursActual = Number(body?.hoursActual);
  const notes = typeof body?.notes === 'string' ? body.notes : undefined;

  if (!consultantId || !ticketId) {
    return NextResponse.json(
      { ok: false, error: 'consultantId y ticketId son requeridos.' },
      { status: 400 }
    );
  }

  if (user.role === 'consultant') {
    const supabase = getSupabaseServerClient();
    const [{ data: t }, participantTicketIds] = await Promise.all([
      supabase
        ? supabase.from('tickets').select('id, organization_id, assigned_to').eq('id', ticketId).maybeSingle()
        : Promise.resolve({ data: null }),
      getParticipantTicketIds(user.id),
    ]);
    if (!t || !canAccessTicket(user, t, participantTicketIds)) {
      return forbiddenResponse('Solo puedes registrar horas en tickets asignados o atendidos por ti.');
    }
  }

  const result = await logConsultantHours({
    consultantId,
    ticketId,
    workDate,
    workType,
    hoursActual,
    notes,
  });

  if (!result.ok) {
    return NextResponse.json(result, { status: 400 });
  }

  return NextResponse.json(result, { status: 201 });
}
