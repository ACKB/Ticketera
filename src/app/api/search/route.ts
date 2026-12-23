import { NextResponse } from 'next/server';

const ACTIVE_TICKETS = [
  { id: 't-142', code: 'TCK-142', org: 'Metalpren PE', module: 'CO', type: 'FUNC', title: 'Error de imputación en centro de costo 4100', snippet: 'Al ejecutar la liquidación de orden interna aparece mensaje KI235...', isArchived: false },
  { id: 't-141', code: 'TCK-141', org: 'Metalpren CL', module: 'FI', type: 'REQ', title: 'Diferencia tipo de cambio en cierre mensual', snippet: 'Requerimos ajustar el método de valoración FAGL_FCV...', isArchived: false },
  { id: 't-139', code: 'TCK-139', org: 'NGR', module: 'MM', type: 'GUIA', title: 'Guía para liberación masiva de pedidos', snippet: 'Necesitamos un instructivo paso a paso para ME28...', isArchived: false },
];

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get('q') ?? '').trim().toLowerCase();
  const org = searchParams.get('org') ?? 'ALL';

  const results = ACTIVE_TICKETS.filter((t) => {
    if (t.isArchived) return false;
    if (org !== 'ALL' && t.org !== org) return false;
    if (!q) return true;
    return (
      t.code.toLowerCase().includes(q) ||
      t.title.toLowerCase().includes(q) ||
      t.snippet.toLowerCase().includes(q) ||
      t.module.toLowerCase().includes(q)
    );
  });

  return NextResponse.json({ results, engine: 'phase1-mock-gin-ready' });
}
