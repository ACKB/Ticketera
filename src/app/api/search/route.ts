import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase';
import {
  getAuthenticatedUser,
  getParticipantTicketIds,
  unauthorizedResponse,
} from '@/lib/auth-server';
import { canAccessTicket } from '@/lib/rbac';

export async function GET(req: Request) {
  const user = await getAuthenticatedUser(req);
  if (!user) return unauthorizedResponse();

  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Supabase no configurado' }, { status: 500 });
  }

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get('q') ?? '').trim();
  const org = searchParams.get('org') ?? 'ALL';

  let query = supabase
    .from('tickets')
    .select('id, code, title, description, module_code, ticket_type, is_archived, organization_id, assigned_to, organizations(name)')
    .eq('is_archived', false)
    .limit(50);

  if (q) {
    query = query.textSearch('search_vector', q, { config: 'spanish', type: 'websearch' });
  }

  const [{ data, error }, participantTicketIds] = await Promise.all([
    query,
    getParticipantTicketIds(user.id),
  ]);

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  const results = (data ?? [])
    .filter((row: Record<string, unknown>) =>
      canAccessTicket(
        user,
        {
          id: String(row.id),
          organization_id: row.organization_id ? String(row.organization_id) : null,
          assigned_to: row.assigned_to ? String(row.assigned_to) : null,
        },
        participantTicketIds
      )
    )
    .map((row: Record<string, unknown>) => {
      const orgObj = row.organizations as { name?: string } | null;
      return {
        id: String(row.id),
        code: String(row.code ?? ''),
        org: orgObj?.name ?? 'Sin cartera',
        module: String(row.module_code ?? 'GENERAL'),
        type: String(row.ticket_type ?? 'REQ'),
        title: String(row.title ?? ''),
        snippet: String(row.description ?? '').slice(0, 140),
        isArchived: Boolean(row.is_archived),
      };
    })
    .filter((t) => org === 'ALL' || t.org === org);

  return NextResponse.json({ results, engine: 'supabase-gin-spanish' });
}
