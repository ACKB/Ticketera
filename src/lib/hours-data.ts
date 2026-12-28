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

export interface ConsultantOption {
  id: string;
  label: string;
  modules: SapModule[];
}

function formatLabel(u: {
  full_name?: string | null;
  company?: string | null;
  job_title?: string | null;
  role?: string | null;
} | null): string {
  if (!u?.full_name) return 'Sin asignar';
  return [u.full_name, u.company, u.job_title || u.role].filter(Boolean).join(' - ');
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export async function listConsultantOptions(): Promise<ConsultantOption[]> {
  const supabase = getSupabaseServerClient();
  if (!supabase) return [];

  const { data } = await supabase
    .from('users')
    .select('id, full_name, company, job_title, role, modules')
    .in('role', ['consultant', 'admin', 'dispatcher'])
    .eq('is_active', true)
    .order('full_name');

  return (data ?? []).map((u) => ({
    id: String(u.id),
    label: formatLabel(u),
    modules: (Array.isArray(u.modules) ? u.modules : []) as SapModule[],
  }));
}

export async function getConsultantHoursView(consultantId?: string): Promise<{
  consultantId: string;
  consultants: ConsultantOption[];
  tickets: ConsultantTicketSummary[];
  entries: ConsultantTimeEntryView[];
  dataSource: 'supabase' | 'error';
}> {
  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return { consultantId: '', consultants: [], tickets: [], entries: [], dataSource: 'error' };
  }

  const consultants = await listConsultantOptions();
  const activeId =
    consultantId && consultants.some((c) => c.id === consultantId)
      ? consultantId
      : consultants[0]?.id ?? '';

  if (!activeId) {
    return { consultantId: '', consultants, tickets: [], entries: [], dataSource: 'supabase' };
  }

  const [{ data: participantRows }, { data: ticketRows }, { data: entryRows }] = await Promise.all([
    supabase
      .from('ticket_participants')
      .select('ticket_id')
      .eq('user_id', activeId),
    supabase
      .from('consultant_tickets')
      .select('id, code, title, module_code, assigned_to, estimated_hours, hours_actual, is_archived, organizations(name), workflow_statuses(label)'),
    supabase
      .from('consultant_time_entries')
      .select('id, ticket_id, user_id, work_type, work_date, hours_actual, approval_status, notes, created_at, tickets(code, title)')
      .eq('user_id', activeId)
      .order('work_date', { ascending: false })
      .order('created_at', { ascending: false }),
  ]);

  const participatedIds = new Set((participantRows ?? []).map((p) => String(p.ticket_id)));

  // Solo tickets asignados o atendidos por el consultor (sin hours_billable ni tarifas)
  const tickets: ConsultantTicketSummary[] = (ticketRows ?? [])
    .filter((row: Record<string, unknown>) => {
      return String(row.assigned_to ?? '') === activeId || participatedIds.has(String(row.id));
    })
    .map((row: Record<string, unknown>) => {
      const orgObj = row.organizations as { name?: string } | null;
      const statusObj = row.workflow_statuses as { label?: string } | null;
      return {
        id: String(row.id),
        code: String(row.code ?? ''),
        title: String(row.title ?? ''),
        org: orgObj?.name ?? 'Sin cartera',
        module: String(row.module_code ?? 'GENERAL') as SapModule,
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
      workType: String(e.work_type ?? 'analysis') as WorkType,
      hoursActual: Number(e.hours_actual ?? 0),
      approvalStatus: String(e.approval_status ?? 'pending_review') as ApprovalStatus,
      notes: typeof e.notes === 'string' ? e.notes : undefined,
      createdAt: String(e.created_at ?? new Date().toISOString()),
    });
  });

  return { consultantId: activeId, consultants, tickets, entries, dataSource: 'supabase' };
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
  error?: string;
  dataSource: 'supabase' | 'error';
}> {
  if (!Number.isFinite(input.hoursActual) || input.hoursActual <= 0) {
    return { ok: false, error: 'Las horas deben ser mayores a 0.', dataSource: 'supabase' };
  }

  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return { ok: false, error: 'Supabase no configurado.', dataSource: 'error' };
  }

  const cleanHours = round2(input.hoursActual);
  const { data: ticket, error: ticketErr } = await supabase
    .from('tickets')
    .select('id, code, title, assigned_to, organizations(currency)')
    .eq('id', input.ticketId)
    .single();

  if (ticketErr || !ticket) {
    return { ok: false, error: 'Ticket no encontrado.', dataSource: 'supabase' };
  }

  const orgObj = ticket.organizations as { currency?: string } | null;
  const currency = orgObj?.currency || 'PEN';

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
      currency,
      notes: input.notes?.trim() || null,
    })
    .select('id, ticket_id, user_id, work_type, work_date, hours_actual, approval_status, notes, created_at')
    .single();

  if (error || !data) {
    return { ok: false, error: error?.message ?? 'No se pudo guardar.', dataSource: 'supabase' };
  }

  // Recalcular suma de hours_actual en public.tickets para mantener /reports y /tickets/[id] sincronizados
  const { data: allEntries } = await supabase
    .from('time_entries')
    .select('hours_actual')
    .eq('ticket_id', input.ticketId);

  const totalActual = round2(
    (allEntries ?? []).reduce((sum, r) => sum + Number(r.hours_actual ?? 0), 0)
  );

  await supabase
    .from('tickets')
    .update({
      hours_actual: totalActual,
      real_hours: totalActual,
      approval_status: 'pending_review',
    })
    .eq('id', input.ticketId);

  return {
    ok: true,
    dataSource: 'supabase',
    entry: sanitizeTimeEntryForConsultant({
      id: String(data.id),
      ticketId: String(data.ticket_id),
      ticketCode: String(ticket.code ?? ''),
      ticketTitle: String(ticket.title ?? ''),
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

export async function listManagerTicketHours(): Promise<{
  tickets: ManagerTicketHoursRecord[];
  dataSource: 'supabase' | 'error';
}> {
  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return { tickets: [], dataSource: 'error' };
  }

  const { data, error } = await supabase
    .from('tickets')
    .select(
      `
      id, code, title, module_code, assigned_to,
      estimated_hours, hours_actual, hours_billable, approval_status,
      organizations(name, currency, hourly_rate),
      assignee:users!tickets_assigned_to_fkey(full_name, company, job_title, role, hourly_rate, currency),
      time_entries(id, work_date, work_type, hours_actual, hours_billable, approval_status, notes, adjustment_reason)
      `
    )
    .order('updated_at', { ascending: false })
    .limit(100);

  if (error) {
    return { tickets: [], dataSource: 'error' };
  }

  const tickets: ManagerTicketHoursRecord[] = (data ?? []).map((row: Record<string, unknown>) => {
    const orgObj = row.organizations as { name?: string; currency?: CurrencyCode; hourly_rate?: number } | null;
    const userObj = row.assignee as { full_name?: string; company?: string; job_title?: string; role?: string; hourly_rate?: number; currency?: CurrencyCode } | null;
    const rawEntries = (Array.isArray(row.time_entries) ? row.time_entries : []) as Array<Record<string, unknown>>;
    rawEntries.sort((a, b) => String(b.work_date ?? '').localeCompare(String(a.work_date ?? '')));
    const latestReason = rawEntries.find((e) => typeof e.adjustment_reason === 'string' && e.adjustment_reason.trim())?.adjustment_reason;

    return {
      id: String(row.id),
      code: String(row.code ?? ''),
      org: orgObj?.name ?? 'Sin cartera',
      title: String(row.title ?? ''),
      module: String(row.module_code ?? 'GENERAL') as SapModule,
      consultantId: String(row.assigned_to ?? ''),
      consultantName: formatLabel(userObj),
      currency: (orgObj?.currency ?? userObj?.currency ?? 'USD') as CurrencyCode,
      clientRate: Number(orgObj?.hourly_rate ?? 0),
      consultantRate: Number(userObj?.hourly_rate ?? 0),
      estimatedHours: Number(row.estimated_hours ?? 0),
      hoursActual: Number(row.hours_actual ?? 0),
      hoursBillable: Number(row.hours_billable ?? 0),
      approvalStatus: String(row.approval_status ?? 'pending_review') as ApprovalStatus,
      adjustmentReason: typeof latestReason === 'string' ? latestReason : undefined,
      entries: rawEntries.map((e) => ({
        id: String(e.id),
        workDate: String(e.work_date ?? ''),
        workType: String(e.work_type ?? 'analysis') as WorkType,
        hoursActual: Number(e.hours_actual ?? 0),
        hoursBillable: Number(e.hours_billable ?? 0),
        approvalStatus: String(e.approval_status ?? 'pending_review') as ApprovalStatus,
        notes: typeof e.notes === 'string' ? e.notes : undefined,
        adjustmentReason: typeof e.adjustment_reason === 'string' ? e.adjustment_reason : undefined,
      })),
    };
  });

  return { tickets, dataSource: 'supabase' };
}

export async function getManagerTicketHours(ticketId: string): Promise<{
  ticket: ManagerTicketHoursRecord | null;
  dataSource: 'supabase' | 'error';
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
  dataSource: 'supabase' | 'error';
}> {
  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return { ok: false, error: 'Supabase no configurado.', dataSource: 'error' };
  }

  const isUuid = /^[0-9a-f-]{36}$/i.test(input.ticketId);
  const { data: existing } = await supabase
    .from('tickets')
    .select('id')
    .eq(isUuid ? 'id' : 'code', isUuid ? input.ticketId : input.ticketId.toUpperCase())
    .single();

  if (!existing?.id) {
    return { ok: false, error: 'Ticket no encontrado.', dataSource: 'supabase' };
  }

  const patch: Record<string, unknown> = {
    approval_status: input.approvalStatus,
  };
  if (input.estimatedHours !== undefined && Number.isFinite(input.estimatedHours)) {
    patch.estimated_hours = Math.max(0, round2(input.estimatedHours));
  }
  if (input.hoursActual !== undefined && Number.isFinite(input.hoursActual)) {
    const val = Math.max(0, round2(input.hoursActual));
    patch.hours_actual = val;
    patch.real_hours = val;
  }
  if (input.hoursBillable !== undefined && Number.isFinite(input.hoursBillable)) {
    const val = Math.max(0, round2(input.hoursBillable));
    patch.hours_billable = val;
    patch.billable_hours = val;
  }

  const { error } = await supabase.from('tickets').update(patch).eq('id', existing.id);
  if (error) {
    return { ok: false, error: error.message, dataSource: 'supabase' };
  }

  // Propaga approval_status y adjustment_reason en las entradas de horas del ticket
  if (input.approvalStatus === 'approved' || input.approvalStatus === 'adjusted') {
    const entryPatch: Record<string, unknown> = {
      approval_status: input.approvalStatus,
      approved: true,
      reviewed_at: new Date().toISOString(),
    };
    if (input.adjustmentReason !== undefined) {
      entryPatch.adjustment_reason = input.adjustmentReason.trim() || null;
    }
    await supabase
      .from('time_entries')
      .update(entryPatch)
      .eq('ticket_id', existing.id)
      .eq('approval_status', 'pending_review');

    if (input.adjustmentReason !== undefined && input.adjustmentReason.trim()) {
      const { data: latest } = await supabase
        .from('time_entries')
        .select('id')
        .eq('ticket_id', existing.id)
        .order('work_date', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (latest?.id) {
        await supabase
          .from('time_entries')
          .update({
            approval_status: input.approvalStatus,
            approved: true,
            adjustment_reason: input.adjustmentReason.trim(),
            reviewed_at: new Date().toISOString(),
          })
          .eq('id', latest.id);
      }
    }
  }

  const refreshed = await getManagerTicketHours(existing.id);
  return { ok: true, ticket: refreshed.ticket ?? undefined, dataSource: 'supabase' };
}
