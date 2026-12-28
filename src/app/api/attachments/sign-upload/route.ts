import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase';
import {
  forbiddenResponse,
  getAuthenticatedUser,
  getParticipantTicketIds,
  unauthorizedResponse,
} from '@/lib/auth-server';
import { canAccessTicket } from '@/lib/rbac';
import {
  createSupabaseSignedUploadTarget,
  isStorageConfigured,
  resolveEffectiveStorageProvider,
  type StorageProvider,
} from '@/lib/storage';

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MiB (Supabase Free/Pro bucket limit)
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: Request) {
  const user = await getAuthenticatedUser(req);
  if (!user) return unauthorizedResponse();

  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Supabase no configurado.' }, { status: 500 });
  }

  const body = await req.json().catch(() => ({}));
  const ticketIdRaw = typeof body?.ticketId === 'string' ? body.ticketId.trim() : '';
  const fileName = typeof body?.fileName === 'string' ? body.fileName.trim() : '';
  const mimeType =
    typeof body?.mimeType === 'string' && body.mimeType.trim()
      ? body.mimeType.trim()
      : 'application/octet-stream';
  const sizeBytes = Number(body?.sizeBytes ?? 0);
  const providerOverride =
    typeof body?.provider === 'string' && body.provider.trim()
      ? (body.provider.trim().toLowerCase() as StorageProvider)
      : undefined;

  if (!ticketIdRaw || !fileName) {
    return NextResponse.json(
      { ok: false, error: 'ticketId y fileName son obligatorios.' },
      { status: 400 }
    );
  }
  if (!Number.isFinite(sizeBytes) || sizeBytes < 0 || sizeBytes > MAX_UPLOAD_BYTES) {
    return NextResponse.json(
      { ok: false, error: 'El archivo excede el límite permitido de 50 MB.' },
      { status: 413 }
    );
  }

  const filterCol = UUID_RE.test(ticketIdRaw) ? 'id' : 'code';
  const filterVal = UUID_RE.test(ticketIdRaw) ? ticketIdRaw : ticketIdRaw.toUpperCase();

  const [{ data: ticket, error: ticketErr }, participantTicketIds] = await Promise.all([
    supabase
      .from('tickets')
      .select('id, code, organization_id, assigned_to, organizations(name)')
      .eq(filterCol, filterVal)
      .maybeSingle(),
    getParticipantTicketIds(user.id),
  ]);

  if (ticketErr || !ticket) {
    return NextResponse.json({ ok: false, error: 'Ticket no encontrado.' }, { status: 404 });
  }

  if (
    !canAccessTicket(
      user,
      {
        id: String(ticket.id),
        organization_id: ticket.organization_id ? String(ticket.organization_id) : null,
        assigned_to: ticket.assigned_to ? String(ticket.assigned_to) : null,
      },
      participantTicketIds
    )
  ) {
    return forbiddenResponse('No puedes adjuntar archivos en este ticket.');
  }

  const orgRel = ticket.organizations as { name?: string } | Array<{ name?: string }> | null;
  const orgName = Array.isArray(orgRel)
    ? orgRel[0]?.name || 'general'
    : orgRel?.name || 'general';

  let effectiveProvider: StorageProvider;
  try {
    effectiveProvider = resolveEffectiveStorageProvider(providerOverride);
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Proveedor inválido.' },
      { status: 400 }
    );
  }

  if (effectiveProvider === 'supabase' && isStorageConfigured('supabase')) {
    try {
      const target = await createSupabaseSignedUploadTarget({
        org: orgName,
        ticketNumber: String(ticket.code),
        fileName,
        mimeType,
      });
      return NextResponse.json({
        ok: true,
        mode: 'direct_supabase',
        org: orgName,
        ticketCode: String(ticket.code),
        ...target,
      });
    } catch (err) {
      return NextResponse.json(
        {
          ok: false,
          error: err instanceof Error ? err.message : 'No se pudo preparar la subida.',
        },
        { status: 500 }
      );
    }
  }

  const googleAccessToken = req.headers.get('x-google-provider-token')?.trim() || undefined;
  return NextResponse.json({
    ok: true,
    mode: 'proxy',
    storageProvider: effectiveProvider,
    configured: isStorageConfigured(effectiveProvider, { googleAccessToken }),
    org: orgName,
    ticketCode: String(ticket.code),
  });
}
