import { NextResponse } from 'next/server';
import {
  getManagerTicketHours,
  listManagerTicketHours,
  reviewManagerTicketHours,
} from '@/lib/hours-data';
import { calculateTicketMargin } from '@/lib/hours';
import {
  forbiddenResponse,
  getAuthenticatedUser,
  unauthorizedResponse,
} from '@/lib/auth-server';
import { isManagerRole } from '@/lib/rbac';
import type { ApprovalStatus } from '@/lib/types';

const ALLOWED_STATUS: ReadonlySet<ApprovalStatus> = new Set([
  'pending_review',
  'approved',
  'adjusted',
]);

/**
 * Endpoint exclusivo de margen y aprobación para admin / dispatcher (/tickets/[id] y /reports).
 * Consultores y clientes reciben 403 Forbidden.
 */
export async function GET(req: Request) {
  const user = await getAuthenticatedUser(req);
  if (!user) return unauthorizedResponse();
  if (!isManagerRole(user.role)) {
    return forbiddenResponse('Solo admin o dispatcher pueden ver reportes de margen y tarifas.');
  }

  const { searchParams } = new URL(req.url);
  const ticketId = searchParams.get('ticketId')?.trim();

  if (ticketId) {
    const { ticket, dataSource } = await getManagerTicketHours(ticketId);
    if (!ticket) {
      return NextResponse.json({ ok: false, error: 'Ticket no encontrado.' }, { status: 404 });
    }
    const margin = calculateTicketMargin({
      estimatedHours: ticket.estimatedHours,
      hoursActual: ticket.hoursActual,
      hoursBillable: ticket.hoursBillable,
      clientRate: ticket.clientRate,
      consultantRate: ticket.consultantRate,
      currency: ticket.currency,
    });
    return NextResponse.json({ ok: true, ticket, margin, dataSource });
  }

  const { tickets, dataSource } = await listManagerTicketHours();
  const rows = tickets.map((t) => ({
    ...t,
    margin: calculateTicketMargin({
      estimatedHours: t.estimatedHours,
      hoursActual: t.hoursActual,
      hoursBillable: t.hoursBillable,
      clientRate: t.clientRate,
      consultantRate: t.consultantRate,
      currency: t.currency,
    }),
  }));

  return NextResponse.json({ ok: true, tickets: rows, dataSource });
}

export async function PATCH(req: Request) {
  const user = await getAuthenticatedUser(req);
  if (!user) return unauthorizedResponse();
  if (!isManagerRole(user.role)) {
    return forbiddenResponse('Solo admin o dispatcher pueden aprobar o ajustar horas.');
  }

  const body = await req.json().catch(() => ({}));
  const ticketId = typeof body?.ticketId === 'string' ? body.ticketId.trim() : '';
  if (!ticketId) {
    return NextResponse.json({ ok: false, error: 'ticketId es requerido.' }, { status: 400 });
  }

  const approvalStatusRaw =
    typeof body?.approvalStatus === 'string' ? body.approvalStatus.trim() : 'approved';
  const approvalStatus: ApprovalStatus = ALLOWED_STATUS.has(approvalStatusRaw as ApprovalStatus)
    ? (approvalStatusRaw as ApprovalStatus)
    : 'approved';

  const result = await reviewManagerTicketHours({
    ticketId,
    estimatedHours: body?.estimatedHours !== undefined ? Number(body.estimatedHours) : undefined,
    hoursActual: body?.hoursActual !== undefined ? Number(body.hoursActual) : undefined,
    hoursBillable: body?.hoursBillable !== undefined ? Number(body.hoursBillable) : undefined,
    approvalStatus,
    adjustmentReason: typeof body?.adjustmentReason === 'string' ? body.adjustmentReason : undefined,
  });

  if (!result.ok || !result.ticket) {
    return NextResponse.json(result, { status: 400 });
  }

  const margin = calculateTicketMargin({
    estimatedHours: result.ticket.estimatedHours,
    hoursActual: result.ticket.hoursActual,
    hoursBillable: result.ticket.hoursBillable,
    clientRate: result.ticket.clientRate,
    consultantRate: result.ticket.consultantRate,
    currency: result.ticket.currency,
  });

  return NextResponse.json({ ok: true, ticket: result.ticket, margin, dataSource: result.dataSource });
}
