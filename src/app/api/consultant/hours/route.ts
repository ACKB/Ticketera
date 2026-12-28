import { NextResponse } from 'next/server';
import {
  DEMO_CONSULTANTS_LIST,
  getConsultantHoursView,
  logConsultantHours,
} from '@/lib/hours-data';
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
  const consultantId = searchParams.get('consultantId')?.trim() || DEMO_CONSULTANTS_LIST[0].id;
  const view = await getConsultantHoursView(consultantId);

  return NextResponse.json({
    consultantId,
    consultants: DEMO_CONSULTANTS_LIST,
    tickets: view.tickets,
    entries: view.entries,
    dataSource: view.dataSource,
  });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const consultantId =
    typeof body?.consultantId === 'string' && body.consultantId.trim()
      ? body.consultantId.trim()
      : DEMO_CONSULTANTS_LIST[0].id;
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

  if (!ticketId) {
    return NextResponse.json({ ok: false, error: 'ticketId es requerido.' }, { status: 400 });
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
