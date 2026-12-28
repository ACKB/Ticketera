import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase';
import {
  forbiddenResponse,
  getAuthenticatedUser,
  unauthorizedResponse,
} from '@/lib/auth-server';
import { isAdminRole, isManagerRole } from '@/lib/rbac';

export async function GET(req: Request) {
  const user = await getAuthenticatedUser(req);
  if (!user) return unauthorizedResponse();
  if (!isManagerRole(user.role)) {
    return forbiddenResponse('Solo admin o dispatcher pueden listar usuarios.');
  }

  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Supabase no configurado' }, { status: 500 });
  }

  const [{ data: users, error }, { data: orgs }] = await Promise.all([
    supabase
      .from('users')
      .select('id, email, full_name, company, job_title, role, organization_id, currency, hourly_rate, timezone, work_start_time, work_end_time, modules, is_active')
      .order('created_at', { ascending: false }),
    supabase
      .from('organizations')
      .select('id, code, name, currency, timezone, hourly_rate')
      .order('name'),
  ]);

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, users: users ?? [], organizations: orgs ?? [] });
}

export async function POST(req: Request) {
  const user = await getAuthenticatedUser(req);
  if (!user) return unauthorizedResponse();
  if (!isAdminRole(user.role)) {
    return forbiddenResponse('Solo admin puede crear usuarios.');
  }

  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Supabase no configurado' }, { status: 500 });
  }

  const body = await req.json().catch(() => ({}));
  const fullName = typeof body?.name === 'string' ? body.name.trim() : '';
  const company = typeof body?.company === 'string' ? body.company.trim() : '';
  const jobTitle = typeof body?.jobTitle === 'string' ? body.jobTitle.trim() : '';
  const role = ['admin', 'dispatcher', 'consultant', 'client'].includes(String(body?.role))
    ? String(body.role)
    : 'client';
  const email =
    typeof body?.email === 'string' && body.email.trim()
      ? body.email.trim().toLowerCase()
      : `${fullName.toLowerCase().replace(/[^a-z0-9]+/g, '.')}.${Date.now()}@sin-correo.local`;
  const modules = Array.isArray(body?.modules)
    ? body.modules.map((m: unknown) => String(m).trim().toUpperCase()).filter(Boolean)
    : [];
  const currency = typeof body?.currency === 'string' ? body.currency.toUpperCase() : 'PEN';
  const hourlyRate = Number.isFinite(Number(body?.hourlyRate)) ? Math.max(0, Number(body.hourlyRate)) : 0;
  const timezone = typeof body?.timezone === 'string' && body.timezone.trim() ? body.timezone.trim() : 'America/Lima';

  if (!fullName || !company) {
    return NextResponse.json({ ok: false, error: 'Nombre y empresa son obligatorios.' }, { status: 400 });
  }

  let organizationId: string | null = null;
  if (role === 'client') {
    const code = company.toUpperCase().replace(/[^A-Z0-9]+/g, '_').slice(0, 24);
    const { data: existingOrg } = await supabase
      .from('organizations')
      .select('id')
      .eq('code', code)
      .maybeSingle();

    if (existingOrg?.id) {
      organizationId = existingOrg.id;
    } else {
      const { data: newOrg } = await supabase
        .from('organizations')
        .insert({ code, name: company, currency, timezone, hourly_rate: 0 })
        .select('id')
        .single();
      organizationId = newOrg?.id ?? null;
    }
  }

  const { data: created, error } = await supabase
    .from('users')
    .insert({
      email,
      full_name: fullName,
      company,
      job_title: jobTitle || (role === 'consultant' ? 'Consultor' : 'Cliente'),
      role,
      organization_id: organizationId,
      currency,
      hourly_rate: hourlyRate,
      timezone,
      modules,
      is_active: true,
    })
    .select('id, email, full_name, company, job_title, role, organization_id, currency, hourly_rate, timezone, work_start_time, work_end_time, modules, is_active')
    .single();

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
  }

  if (organizationId && created?.id) {
    await supabase
      .from('user_organization_assignments')
      .upsert({ user_id: created.id, organization_id: organizationId }, { onConflict: 'user_id,organization_id' });
  }
  if (modules.length > 0 && created?.id) {
    await supabase
      .from('user_modules')
      .upsert(
        modules.map((m: string) => ({ user_id: created.id, module_code: m })),
        { onConflict: 'user_id,module_code' }
      );
  }

  return NextResponse.json({ ok: true, user: created }, { status: 201 });
}

export async function PATCH(req: Request) {
  const user = await getAuthenticatedUser(req);
  if (!user) return unauthorizedResponse();
  if (!isAdminRole(user.role)) {
    return forbiddenResponse('Solo admin puede generar accesos temporales.');
  }

  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Supabase no configurado' }, { status: 500 });
  }

  const body = await req.json().catch(() => ({}));
  const userId = typeof body?.userId === 'string' ? body.userId : '';
  const mode = body?.mode === 'link' ? 'link' : 'temp';
  if (!userId) {
    return NextResponse.json({ ok: false, error: 'userId requerido.' }, { status: 400 });
  }

  if (mode === 'temp') {
    const tempPass = crypto.randomBytes(6).toString('base64url');
    const hash = crypto.createHash('sha256').update(tempPass).digest('hex');
    const { error } = await supabase
      .from('users')
      .update({ temp_password_hash: hash })
      .eq('id', userId);
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, mode: 'temp', tempPassword: tempPass });
  }

  const token = crypto.randomBytes(18).toString('base64url');
  const expiresAt = new Date(Date.now() + 24 * 3600_000).toISOString();
  const { error } = await supabase
    .from('users')
    .update({ magic_access_token: token, magic_access_expires_at: expiresAt })
    .eq('id', userId);

  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, mode: 'link', token, expiresAt });
}
