import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase';

const ACTIVE_TICKETS_FALLBACK = [
  { id: 't-142', code: 'TCK-142', org: 'Metalpren PE', module: 'CO', type: 'FUNC', title: 'Error de imputación en centro de costo 4100', snippet: 'Al ejecutar la liquidación de orden interna aparece mensaje KI235...', isArchived: false },
  { id: 't-141', code: 'TCK-141', org: 'Metalpren CL', module: 'FI', type: 'REQ', title: 'Diferencia tipo de cambio en cierre mensual', snippet: 'Requerimos ajustar el método de valoración FAGL_FCV...', isArchived: false },
  { id: 't-139', code: 'TCK-139', org: 'NGR', module: 'MM', type: 'GUIA', title: 'Guía para liberación masiva de pedidos', snippet: 'Necesitamos un instructivo paso a paso para ME28...', isArchived: false },
];

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get('q') ?? '').trim();
  const org = searchParams.get('org') ?? 'ALL';

  const supabase = getSupabaseServerClient();
  if (supabase) {
    let query = supabase
      .from('tickets')
      .select('id, code, title, description, module_code, ticket_type, is_archived, organizations(name)')
      .eq('is_archived', false)
      .limit(50);

    if (q) {
      query = query.textSearch('search_vector', q, { config: 'spanish', type: 'websearch' });
    }

    const { data, error } = await query;
    if (!error && data && data.length > 0) {
      const results = data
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
  }

  const lower = q.toLowerCase();
  const results = ACTIVE_TICKETS_FALLBACK.filter((t) => {
    if (t.isArchived) return false;
    if (org !== 'ALL' && t.org !== org) return false;
    if (!lower) return true;
    return (
      t.code.toLowerCase().includes(lower) ||
      t.title.toLowerCase().includes(lower) ||
      t.snippet.toLowerCase().includes(lower) ||
      t.module.toLowerCase().includes(lower)
    );
  });

  return NextResponse.json({ results, engine: 'fallback-local' });
}
