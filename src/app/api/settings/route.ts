import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase';
import {
  forbiddenResponse,
  getAuthenticatedUser,
  unauthorizedResponse,
} from '@/lib/auth-server';
import { isAdminRole } from '@/lib/rbac';

export async function GET(req: Request) {
  const user = await getAuthenticatedUser(req);
  if (!user) return unauthorizedResponse();

  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Supabase no configurado' }, { status: 500 });
  }

  const [{ data: settings }, { data: statuses }, { data: modules }] = await Promise.all([
    supabase.from('app_settings').select('*').order('created_at', { ascending: true }).limit(1).maybeSingle(),
    supabase.from('workflow_statuses').select('*').order('sort_order', { ascending: true }),
    supabase.from('sap_modules').select('*').order('sort_order', { ascending: true }),
  ]);

  return NextResponse.json({
    ok: true,
    settings: settings ?? null,
    statuses: statuses ?? [],
    modules: modules ?? [],
  });
}

export async function PATCH(req: Request) {
  const user = await getAuthenticatedUser(req);
  if (!user) return unauthorizedResponse();
  if (!isAdminRole(user.role)) {
    return forbiddenResponse('Solo admin puede modificar los ajustes de la instancia.');
  }

  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Supabase no configurado' }, { status: 500 });
  }

  const body = await req.json().catch(() => ({}));
  const { data: existing } = await supabase
    .from('app_settings')
    .select('id')
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  const payload: Record<string, unknown> = {};
  if (typeof body?.company_name === 'string') payload.company_name = body.company_name.trim();
  if (typeof body?.ticket_prefix === 'string') payload.ticket_prefix = body.ticket_prefix.trim().toUpperCase();
  if (typeof body?.primary_color === 'string') payload.primary_color = body.primary_color.trim();
  if (typeof body?.default_currency === 'string') payload.default_currency = body.default_currency.trim().toUpperCase();
  if (typeof body?.default_timezone === 'string') payload.default_timezone = body.default_timezone.trim();
  if (typeof body?.default_work_start_time === 'string') payload.default_work_start_time = body.default_work_start_time.trim();
  if (typeof body?.default_work_end_time === 'string') payload.default_work_end_time = body.default_work_end_time.trim();
  if (typeof body?.setup_completed === 'boolean') payload.setup_completed = body.setup_completed;

  const { data, error } = existing
    ? await supabase.from('app_settings').update(payload).eq('id', existing.id).select('*').single()
    : await supabase.from('app_settings').insert(payload).select('*').single();

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, settings: data });
}

export async function POST(req: Request) {
  const user = await getAuthenticatedUser(req);
  if (!user) return unauthorizedResponse();
  if (!isAdminRole(user.role)) {
    return forbiddenResponse('Solo admin puede crear estados del flujo.');
  }

  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Supabase no configurado' }, { status: 500 });
  }

  const body = await req.json().catch(() => ({}));
  const label = typeof body?.label === 'string' ? body.label.trim() : '';
  if (!label) {
    return NextResponse.json({ ok: false, error: 'El nombre del estado es obligatorio.' }, { status: 400 });
  }

  const code =
    (typeof body?.code === 'string' && body.code.trim()
      ? body.code.trim()
      : label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '_')
    ).toUpperCase().slice(0, 24);

  const { data: maxRow } = await supabase
    .from('workflow_statuses')
    .select('sort_order')
    .order('sort_order', { ascending: false })
    .limit(1)
    .maybeSingle();

  const { data, error } = await supabase
    .from('workflow_statuses')
    .insert({
      code,
      label,
      color: typeof body?.color === 'string' && body.color.trim() ? body.color.trim() : '#6366f1',
      sort_order: Number(maxRow?.sort_order ?? 0) + 1,
      is_closed: Boolean(body?.is_closed),
      is_default: false,
    })
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, status: data }, { status: 201 });
}

export async function PUT(req: Request) {
  const user = await getAuthenticatedUser(req);
  if (!user) return unauthorizedResponse();
  if (!isAdminRole(user.role)) {
    return forbiddenResponse('Solo admin puede actualizar estados del flujo.');
  }

  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Supabase no configurado' }, { status: 500 });
  }

  const body = await req.json().catch(() => ({}));
  const id = typeof body?.id === 'string' ? body.id : '';
  if (!id) {
    return NextResponse.json({ ok: false, error: 'id requerido.' }, { status: 400 });
  }

  const patch: Record<string, unknown> = {};
  if (typeof body?.label === 'string' && body.label.trim()) patch.label = body.label.trim();
  if (typeof body?.color === 'string' && body.color.trim()) patch.color = body.color.trim();
  if (typeof body?.is_closed === 'boolean') patch.is_closed = body.is_closed;

  const { data, error } = await supabase
    .from('workflow_statuses')
    .update(patch)
    .eq('id', id)
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, status: data });
}

export async function DELETE(req: Request) {
  const user = await getAuthenticatedUser(req);
  if (!user) return unauthorizedResponse();
  if (!isAdminRole(user.role)) {
    return forbiddenResponse('Solo admin puede eliminar estados del flujo.');
  }

  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Supabase no configurado' }, { status: 500 });
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id')?.trim();
  if (!id) {
    return NextResponse.json({ ok: false, error: 'id requerido.' }, { status: 400 });
  }

  const { error } = await supabase.from('workflow_statuses').delete().eq('id', id);
  if (error) {
    return NextResponse.json({ ok: false, error: 'No se puede eliminar un estado que tiene tickets asignados.' }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
