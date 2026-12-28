import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase';

/**
 * Verifica el JWT de Supabase Auth y sincroniza el perfil en `public.users`
 * sin sobrescribir el rol si el correo ya existía en la base de datos.
 */
export async function POST(req: Request) {
  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Supabase no configurado' }, { status: 500 });
  }

  const authHeader = req.headers.get('authorization') ?? '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    return NextResponse.json({ ok: false, error: 'Token faltante' }, { status: 401 });
  }

  const { data: authData, error: authErr } = await supabase.auth.getUser(token);
  if (authErr || !authData.user?.email) {
    return NextResponse.json({ ok: false, error: 'Token inválido' }, { status: 401 });
  }

  const email = authData.user.email.toLowerCase();
  const fullName =
    (authData.user.user_metadata?.full_name as string | undefined) ||
    (authData.user.user_metadata?.name as string | undefined) ||
    email.split('@')[0];

  const { data: existing } = await supabase
    .from('users')
    .select('id, email, full_name, company, job_title, role, currency, timezone, modules')
    .eq('email', email)
    .maybeSingle();

  if (existing) {
    return NextResponse.json({ ok: true, profile: existing, created: false });
  }

  const { data: created, error: insertErr } = await supabase
    .from('users')
    .insert({
      id: authData.user.id,
      email,
      full_name: fullName,
      company: 'Externo',
      job_title: 'Usuario Google',
      role: 'client',
      currency: 'USD',
      timezone: 'America/Lima',
      is_active: true,
    })
    .select('id, email, full_name, company, job_title, role, currency, timezone, modules')
    .single();

  if (insertErr) {
    return NextResponse.json({ ok: false, error: insertErr.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, profile: created, created: true }, { status: 201 });
}
