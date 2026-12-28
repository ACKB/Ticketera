import { sanitizeTimeEntryForConsultant } from './hours';
import { getSupabaseServerClient } from './supabase';
import type {
  ApprovalStatus,
  ConsultantTicketSummary,
  ConsultantTimeEntryView,
  CurrencyCode,
  ManagerTicketHoursRecord,
  SapModule,
  WorkType,
} from './types';

export interface DemoConsultant {
  id: string;
  label: string;
  modules: SapModule[];
}

export const DEMO_CONSULTANTS_LIST: DemoConsultant[] = [
  { id: 'c-armando', label: 'Armando Koo - Soindus - Consultor', modules: ['CO', 'FI'] },
  { id: 'c-carlos', label: 'Carlos Vega - Soindus - Consultor FI', modules: ['FI', 'SD'] },
  { id: 'c-luis', label: 'Luis Ramos - Soindus - Consultor MM', modules: ['MM', 'ABAP'] },
];

interface StoredTicketHours extends ManagerTicketHoursRecord {
  statusLabel: string;
  participantIds: string[];
}

interface GlobalStore {
  tickets: StoredTicketHours[];
}

const DEFAULT_TICKETS: StoredTicketHours[] = [
  {
    id: 't-142',
    code: 'TCK-142',
    org: 'Metalpren PE',
    title: 'Error de imputación en centro de costo 4100',
    module: 'CO',
    statusLabel: 'En desarrollo',
    consultantId: 'c-armando',
    consultantName: 'Armando Koo - Soindus - Consultor',
    participantIds: ['c-armando', 'c-carlos'],
    currency: 'PEN',
    clientRate: 180,
    consultantRate: 95,
    estimatedHours: 3.0,
    hoursActual: 3.5,
    hoursBillable: 3.0,
    approvalStatus: 'pending_review',
    entries: [
      {
        id: 'te-101',
        workDate: '2026-12-26',
        workType: 'analysis',
        hoursActual: 1.5,
        hoursBillable: 1.5,
        approvalStatus: 'approved',
        notes: 'Revisión de OKB9 y orden interna CO.',
      },
      {
        id: 'te-102',
        workDate: '2026-12-28',
        workType: 'development',
        hoursActual: 2.0,
        hoursBillable: 1.5,
        approvalStatus: 'pending_review',
        notes: 'Ajuste de imputación y pruebas unitarias en QA.',
      },
    ],
  },
  {
    id: 't-141',
    code: 'TCK-141',
    org: 'Metalpren CL',
    title: 'Diferencia tipo de cambio en cierre mensual',
    module: 'FI',
    statusLabel: 'Pruebas',
    consultantId: 'c-carlos',
    consultantName: 'Carlos Vega - Soindus - Consultor FI',
    participantIds: ['c-carlos'],
    currency: 'CLP',
    clientRate: 45000,
    consultantRate: 24000,
    estimatedHours: 2.0,
    hoursActual: 1.5,
    hoursBillable: 2.0,
    approvalStatus: 'approved',
    entries: [
      {
        id: 'te-103',
        workDate: '2026-12-27',
        workType: 'testing',
        hoursActual: 1.5,
        hoursBillable: 2.0,
        approvalStatus: 'approved',
        notes: 'Validación FAGL_FCV y transporte a QA.',
      },
    ],
  },
  {
    id: 't-139',
    code: 'TCK-139',
    org: 'NGR',
    title: 'Guía para liberación masiva de pedidos ME28',
    module: 'MM',
    statusLabel: 'Abierto',
    consultantId: 'c-luis',
    consultantName: 'Luis Ramos - Soindus - Consultor MM',
    participantIds: ['c-luis', 'c-armando'],
    currency: 'USD',
    clientRate: 65,
    consultantRate: 38,
    estimatedHours: 4.0,
    hoursActual: 3.0,
    hoursBillable: 3.0,
    approvalStatus: 'adjusted',
    adjustmentReason: 'Se ajustó facturación a 3.0h por alcance reducido en guía PDF.',
    entries: [
      {
        id: 'te-104',
        workDate: '2026-12-25',
        workType: 'documentation',
        hoursActual: 2.0,
        hoursBillable: 2.0,
        approvalStatus: 'adjusted',
        notes: 'Elaboración de capturas paso a paso ME28.',
        adjustmentReason: 'Alcance simplificado.',
      },
      {
        id: 'te-105',
        workDate: '2026-12-27',
        workType: 'meeting',
        hoursActual: 1.0,
        hoursBillable: 1.0,
        approvalStatus: 'approved',
        notes: 'Reunión de alineación con aprobadores NGR.',
      },
    ],
  },
];

function cloneDefaults(): StoredTicketHours[] {
  return DEFAULT_TICKETS.map((t) => ({
    ...t,
    participantIds: [...t.participantIds],
    entries: t.entries.map((e) => ({ ...e })),
  }));
}

function getStore(): GlobalStore {
  const g = globalThis as unknown as { __ticketeraHoursStore?: GlobalStore };
  if (!g.__ticketeraHoursStore) {
    g.__ticketeraHoursStore = { tickets: cloneDefaults() };
  }
  return g.__ticketeraHoursStore;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export async function getConsultantHoursView(consultantId: string): Promise<{
  tickets: ConsultantTicketSummary[];
  entries: ConsultantTimeEntryView[];
  dataSource: 'supabase' | 'fallback';
}> {
  const supabase = getSupabaseServerClient();
  if (supabase && /^[0-9a-f-]{36}$/i.test(consultantId)) {
    const [{ data: ticketRows }, { data: entryRows }] = await Promise.all([
      supabase
        .from('consultant_tickets')
        .select('id, code, title, module_code, estimated_hours, hours_actual, organizations(name), workflow_statuses(label)')
        .eq('assigned_to', consultantId),
      supabase
        .from('consultant_time_entries')
        .select('id, ticket_id, user_id, work_type, work_date, hours_actual, approval_status, notes, created_at, tickets(code, title)')
        .eq('user_id', consultantId)
        .order('work_date', { ascending: false }),
    ]);

    if (ticketRows && ticketRows.length > 0) {
      const tickets: ConsultantTicketSummary[] = ticketRows.map((row: Record<string, unknown>) => {
        const orgObj = row.organizations as { name?: string } | null;
        const statusObj = row.workflow_statuses as { label?: string } | null;
        return {
          id: String(row.id),
          code: String(row.code ?? ''),
          title: String(row.title ?? ''),
          org: orgObj?.name ?? 'Sin cartera',
          module: (String(row.module_code ?? 'GENERAL') as SapModule),
          statusLabel: statusObj?.label ?? 'Abierto',
          estimatedHours: Number(row.estimated_hours ?? 0),
          hoursActualReported: Number(row.hours_actual ?? 0),
        };
      });

      const entries: ConsultantTimeEntryView[] = (entryRows ?? []).map((e: Record<string, unknown>) => {
        const tObj = e.tickets as { code?: string; title?: string } | null;
        return sanitizeTimeEntryForConsultant({
          id: String(e.id),
          ticketId: String(e.ticket_id),
          ticketCode: tObj?.code ?? '',
          ticketTitle: tObj?.title ?? '',
          consultantId: String(e.user_id),
          workDate: String(e.work_date ?? ''),
          workType: (String(e.work_type ?? 'analysis') as WorkType),
          hoursActual: Number(e.hours_actual ?? 0),
          approvalStatus: (String(e.approval_status ?? 'pending_review') as ApprovalStatus),
          notes: typeof e.notes === 'string' ? e.notes : undefined,
          createdAt: String(e.created_at ?? new Date().toISOString()),
        });
      });

      return { tickets, entries, dataSource: 'supabase' };
    }
  }

  const store = getStore();
  const assigned = store.tickets.filter(
    (t) => t.consultantId === consultantId || t.participantIds.includes(consultantId)
  );

  // NUNCA exponer hoursBillable, clientRate ni ganancia neta al consultor.
  const tickets: ConsultantTicketSummary[] = assigned.map((t) => ({
    id: t.id,
    code: t.code,
    title: t.title,
    org: t.org,
    module: t.module,
    statusLabel: t.statusLabel,
    estimatedHours: t.estimatedHours,
    hoursActualReported: t.hoursActual,
  }));

  const entries: ConsultantTimeEntryView[] = assigned.flatMap((t) =>
    t.entries.map((e) =>
      sanitizeTimeEntryForConsultant({
        id: e.id,
        ticketId: t.id,
        ticketCode: t.code,
        ticketTitle: t.title,
        consultantId,
        workDate: e.workDate,
        workType: e.workType,
        hoursActual: e.hoursActual,
        approvalStatus: e.approvalStatus,
        notes: e.notes,
        createdAt: `${e.workDate}T12:00:00.000Z`,
      })
    )
  );

  entries.sort((a, b) => b.workDate.localeCompare(a.workDate));
  return { tickets, entries, dataSource: 'fallback' };
}

export async function logConsultantHours(input: {
  consultantId: string;
  ticketId: string;
  workDate: string;
  workType: WorkType;
  hoursActual: number;
  notes?: string;
}): Promise<{
  ok: boolean;
  entry?: ConsultantTimeEntryView;
  ticket?: ConsultantTicketSummary;
  error?: string;
  dataSource: 'supabase' | 'fallback';
}> {
  if (!Number.isFinite(input.hoursActual) || input.hoursActual <= 0) {
    return { ok: false, error: 'Las horas deben ser mayores a 0.', dataSource: 'fallback' };
  }

  const cleanHours = round2(input.hoursActual);
  const supabase = getSupabaseServerClient();
  if (
    supabase &&
    /^[0-9a-f-]{36}$/i.test(input.consultantId) &&
    /^[0-9a-f-]{36}$/i.test(input.ticketId)
  ) {
    const { data, error } = await supabase
      .from('time_entries')
      .insert({
        ticket_id: input.ticketId,
        user_id: input.consultantId,
        logged_by: input.consultantId,
        entry_type: input.workType === 'meeting' ? 'meeting' : 'manual',
        work_type: input.workType,
        work_date: input.workDate,
        hours_actual: cleanHours,
        real_hours: cleanHours,
        hours_billable: 0,
        billable_hours: 0,
        approval_status: 'pending_review',
        approved: false,
        notes: input.notes?.trim() || null,
      })
      .select('id, ticket_id, user_id, work_type, work_date, hours_actual, approval_status, notes, created_at')
      .single();

    if (!error && data) {
      return {
        ok: true,
        dataSource: 'supabase',
        entry: sanitizeTimeEntryForConsultant({
          id: String(data.id),
          ticketId: String(data.ticket_id),
          ticketCode: '',
          ticketTitle: '',
          consultantId: String(data.user_id),
          workDate: String(data.work_date),
          workType: String(data.work_type) as WorkType,
          hoursActual: Number(data.hours_actual),
          approvalStatus: 'pending_review',
          notes: typeof data.notes === 'string' ? data.notes : undefined,
          createdAt: String(data.created_at),
        }),
      };
    }
  }

  const store = getStore();
  const ticket = store.tickets.find((t) => t.id === input.ticketId);
  if (!ticket) {
    return { ok: false, error: 'Ticket no encontrado.', dataSource: 'fallback' };
  }

  const isAssigned =
    ticket.consultantId === input.consultantId ||
    ticket.participantIds.includes(input.consultantId);
  if (!isAssigned) {
    return {
      ok: false,
      error: 'Solo puedes registrar horas en tickets asignados o atendidos por ti.',
      dataSource: 'fallback',
    };
  }

  const newEntry = {
    id: `te-${Date.now()}`,
    workDate: input.workDate,
    workType: input.workType,
    hoursActual: cleanHours,
    hoursBillable: 0,
    approvalStatus: 'pending_review' as ApprovalStatus,
    notes: input.notes?.trim() || undefined,
  };

  ticket.entries.unshift(newEntry);
  ticket.hoursActual = round2(
    ticket.entries.reduce((sum, e) => sum + e.hoursActual, 0)
  );
  ticket.approvalStatus = 'pending_review';

  return {
    ok: true,
    dataSource: 'fallback',
    entry: sanitizeTimeEntryForConsultant({
      id: newEntry.id,
      ticketId: ticket.id,
      ticketCode: ticket.code,
      ticketTitle: ticket.title,
      consultantId: input.consultantId,
      workDate: newEntry.workDate,
      workType: newEntry.workType,
      hoursActual: newEntry.hoursActual,
      approvalStatus: 'pending_review',
      notes: newEntry.notes,
      createdAt: new Date().toISOString(),
    }),
    ticket: {
      id: ticket.id,
      code: ticket.code,
      title: ticket.title,
      org: ticket.org,
      module: ticket.module,
      statusLabel: ticket.statusLabel,
      estimatedHours: ticket.estimatedHours,
      hoursActualReported: ticket.hoursActual,
    },
  };
}

export async function listManagerTicketHours(): Promise<{
  tickets: ManagerTicketHoursRecord[];
  dataSource: 'supabase' | 'fallback';
}> {
  const supabase = getSupabaseServerClient();
  if (supabase) {
    const { data } = await supabase
      .from('tickets')
      .select(
        'id, code, title, module_code, assigned_to, estimated_hours, hours_actual, hours_billable, approval_status, organizations(name, currency), users!tickets_assigned_to_fkey(full_name, hourly_rate, currency)'
      )
      .limit(100);

    if (data && data.length > 0) {
      const tickets: ManagerTicketHoursRecord[] = data.map((row: Record<string, unknown>) => {
        const orgObj = row.organizations as { name?: string; currency?: CurrencyCode } | null;
        const userObj = row.users as { full_name?: string; hourly_rate?: number; currency?: CurrencyCode } | null;
        return {
          id: String(row.id),
          code: String(row.code ?? ''),
          org: orgObj?.name ?? 'Sin cartera',
          title: String(row.title ?? ''),
          module: String(row.module_code ?? 'GENERAL') as SapModule,
          consultantId: String(row.assigned_to ?? ''),
          consultantName: userObj?.full_name ?? 'Sin asignar',
          currency: (orgObj?.currency ?? userObj?.currency ?? 'USD') as CurrencyCode,
          clientRate: 0,
          consultantRate: Number(userObj?.hourly_rate ?? 0),
          estimatedHours: Number(row.estimated_hours ?? 0),
          hoursActual: Number(row.hours_actual ?? 0),
          hoursBillable: Number(row.hours_billable ?? 0),
          approvalStatus: String(row.approval_status ?? 'pending_review') as ApprovalStatus,
          entries: [],
        };
      });
      return { tickets, dataSource: 'supabase' };
    }
  }

  const store = getStore();
  return {
    tickets: store.tickets.map(({ participantIds: _p, statusLabel: _s, ...rest }) => ({
      ...rest,
      entries: rest.entries.map((e) => ({ ...e })),
    })),
    dataSource: 'fallback',
  };
}

export async function getManagerTicketHours(ticketId: string): Promise<{
  ticket: ManagerTicketHoursRecord | null;
  dataSource: 'supabase' | 'fallback';
}> {
  const { tickets, dataSource } = await listManagerTicketHours();
  const normalized = ticketId.toLowerCase();
  const match =
    tickets.find((t) => t.id.toLowerCase() === normalized) ??
    tickets.find((t) => t.code.toLowerCase() === normalized) ??
    null;
  return { ticket: match, dataSource };
}

export async function reviewManagerTicketHours(input: {
  ticketId: string;
  estimatedHours?: number;
  hoursActual?: number;
  hoursBillable?: number;
  approvalStatus: ApprovalStatus;
  adjustmentReason?: string;
}): Promise<{
  ok: boolean;
  ticket?: ManagerTicketHoursRecord;
  error?: string;
  dataSource: 'supabase' | 'fallback';
}> {
  const supabase = getSupabaseServerClient();
  if (supabase && /^[0-9a-f-]{36}$/i.test(input.ticketId)) {
    const patch: Record<string, unknown> = {
      approval_status: input.approvalStatus,
    };
    if (input.estimatedHours !== undefined) patch.estimated_hours = Math.max(0, round2(input.estimatedHours));
    if (input.hoursActual !== undefined) {
      patch.hours_actual = Math.max(0, round2(input.hoursActual));
      patch.real_hours = Math.max(0, round2(input.hoursActual));
    }
    if (input.hoursBillable !== undefined) {
      patch.hours_billable = Math.max(0, round2(input.hoursBillable));
      patch.billable_hours = Math.max(0, round2(input.hoursBillable));
    }
    const { error } = await supabase.from('tickets').update(patch).eq('id', input.ticketId);
    if (!error) {
      const refreshed = await getManagerTicketHours(input.ticketId);
      if (refreshed.ticket) {
        return { ok: true, ticket: refreshed.ticket, dataSource: 'supabase' };
      }
    }
  }

  const store = getStore();
  const ticket = store.tickets.find(
    (t) =>
      t.id.toLowerCase() === input.ticketId.toLowerCase() ||
      t.code.toLowerCase() === input.ticketId.toLowerCase()
  );
  if (!ticket) {
    return { ok: false, error: 'Ticket no encontrado.', dataSource: 'fallback' };
  }

  if (input.estimatedHours !== undefined && Number.isFinite(input.estimatedHours)) {
    ticket.estimatedHours = Math.max(0, round2(input.estimatedHours));
  }
  if (input.hoursActual !== undefined && Number.isFinite(input.hoursActual)) {
    ticket.hoursActual = Math.max(0, round2(input.hoursActual));
  }
  if (input.hoursBillable !== undefined && Number.isFinite(input.hoursBillable)) {
    ticket.hoursBillable = Math.max(0, round2(input.hoursBillable));
  }
  ticket.approvalStatus = input.approvalStatus;
  if (input.adjustmentReason !== undefined) {
    ticket.adjustmentReason = input.adjustmentReason.trim() || undefined;
  }

  // Propagate approval status to pending entries when approving/adjusting before month close
  if (input.approvalStatus === 'approved' || input.approvalStatus === 'adjusted') {
    ticket.entries = ticket.entries.map((e) =>
      e.approvalStatus === 'pending_review'
        ? {
            ...e,
            approvalStatus: input.approvalStatus,
            adjustmentReason: ticket.adjustmentReason ?? e.adjustmentReason,
          }
        : e
    );
  }

  const { participantIds: _p, statusLabel: _s, ...rest } = ticket;
  return {
    ok: true,
    ticket: { ...rest, entries: rest.entries.map((e) => ({ ...e })) },
    dataSource: 'fallback',
  };
}
