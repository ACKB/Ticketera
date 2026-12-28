import { NextResponse } from 'next/server';
import { getConsultantHoursView, logConsultantHours } from '@/lib/hours-data';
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
 * Endpoint exclusivo para la vista de consultores (/consultant/hours).
 * NUNCA expone hours_billable, tarifas del cliente ni ganancia neta.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const requestedId = searchParams.get('consultantId')?.trim() || undefined;
  const view = await getConsultantHoursView(requestedId);

  return NextResponse.json({
    consultantId: view.consultantId,
    consultants: view.consultants,
    tickets: view.tickets,
    entries: view.entries,
    dataSource: view.dataSource,
  });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const consultantId = typeof body?.consultantId === 'string' ? body.consultantId.trim() : '';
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

  // Ignorar cualquier intento del cliente por enviar hoursBillable o approvalStatus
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
