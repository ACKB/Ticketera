import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from './supabase';
import type { AccessProfile, DbRole } from './rbac';

export interface AuthenticatedUser extends AccessProfile {
  email: string;
  fullName: string;
  company: string | null;
  jobTitle: string | null;
  displayLabel: string;
  currency: string;
  timezone: string;
  workStartTime: string;
  workEndTime: string;
  workDays: number[];
}

export async function getAuthenticatedUser(
  req: Request
): Promise<AuthenticatedUser | null> {
  const supabase = getSupabaseServerClient();
  if (!supabase) return null;

  const authHeader = req.headers.get('authorization') ?? '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;

  const { data: authData, error: authErr } = await supabase.auth.getUser(token);
  if (authErr || !authData.user?.email) return null;

  const email = authData.user.email.toLowerCase();
  const authId = authData.user.id;

  const userCols =
    'id, email, full_name, company, job_title, role, organization_id, modules, currency, timezone, work_start_time, work_end_time, work_days, is_active';

  // Buscar por auth.uid() primero; respaldo por email si algún perfil antiguo aún difiere
  const { data: byId } = await supabase
    .from('users')
    .select(userCols)
    .eq('id', authId)
    .maybeSingle();

  const profile =
    byId ??
    (
      await supabase
        .from('users')
        .select(userCols)
        .eq('email', email)
        .maybeSingle()
    ).data;

  if (!profile || !profile.is_active) return null;

  const [{ data: orgRows }, { data: modRows }] = await Promise.all([
    supabase
      .from('user_organization_assignments')
      .select('organization_id')
      .eq('user_id', profile.id),
    supabase
      .from('user_modules')
      .select('module_code')
      .eq('user_id', profile.id),
  ]);

  const orgIdSet = new Set<string>();
  if (profile.organization_id) orgIdSet.add(String(profile.organization_id));
  for (const r of orgRows ?? []) {
    if (r.organization_id) orgIdSet.add(String(r.organization_id));
  }

  const modSet = new Set<string>();
  if (Array.isArray(profile.modules)) {
    for (const m of profile.modules) {
      if (m) modSet.add(String(m).toUpperCase());
    }
  }
  for (const r of modRows ?? []) {
    if (r.module_code) modSet.add(String(r.module_code).toUpperCase());
  }

  const role = String(profile.role ?? 'client') as DbRole;
  const company = profile.company ? String(profile.company) : null;
  const jobTitle = profile.job_title ? String(profile.job_title) : null;
  const fullName = String(profile.full_name ?? email.split('@')[0]);

  return {
    id: String(profile.id),
    email: String(profile.email),
    fullName,
    company,
    jobTitle,
    displayLabel: [fullName, company, jobTitle || role].filter(Boolean).join(' - '),
    role,
    organizationId: profile.organization_id ? String(profile.organization_id) : null,
    assignedOrgIds: Array.from(orgIdSet),
    modules: Array.from(modSet),
    currency: String(profile.currency ?? 'PEN'),
    timezone: String(profile.timezone ?? 'America/Lima'),
    workStartTime: String(profile.work_start_time ?? '09:00').slice(0, 5),
    workEndTime: String(profile.work_end_time ?? '18:00').slice(0, 5),
    workDays: Array.isArray(profile.work_days)
      ? profile.work_days.map((d) => Number(d)).filter((d) => Number.isFinite(d))
      : [1, 2, 3, 4, 5],
  };
}

export function unauthorizedResponse() {
  return NextResponse.json(
    { ok: false, error: 'No autenticado. Inicia sesión para continuar.' },
    { status: 401 }
  );
}

export function forbiddenResponse(message = 'No tienes permisos para acceder a este recurso.') {
  return NextResponse.json({ ok: false, error: message }, { status: 403 });
}

export async function getParticipantTicketIds(userId: string): Promise<Set<string>> {
  const supabase = getSupabaseServerClient();
  if (!supabase) return new Set();

  const { data } = await supabase
    .from('ticket_participants')
    .select('ticket_id')
    .eq('user_id', userId);

  return new Set((data ?? []).map((r) => String(r.ticket_id)));
}
