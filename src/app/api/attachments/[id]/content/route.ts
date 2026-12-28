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
  createSupabaseSignedDownloadUrls,
  isSimulatedUrl,
  stripLeadingSlash,
} from '@/lib/storage';
import {
  extractGoogleDriveFileId,
  getGoogleDrivePreviewUrls,
} from '@/lib/chat-helpers';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function safeContentDispositionFilename(name: string): string {
  return name.replace(/["\\\r\n]/g, '_').trim() || 'archivo';
}

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getAuthenticatedUser(req);
  if (!user) return unauthorizedResponse();

  const { id } = await context.params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ ok: false, error: 'ID de adjunto inválido.' }, { status: 400 });
  }

  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Supabase no configurado.' }, { status: 500 });
  }

  const [{ data: att, error }, participantTicketIds] = await Promise.all([
    supabase
      .from('ticket_attachments')
      .select(
        `
        id, ticket_id, file_name, storage_path, storage_provider,
        external_item_id, web_url, mime_type, size_bytes, extracted_text,
        tickets(id, organization_id, assigned_to)
        `
      )
      .eq('id', id)
      .maybeSingle(),
    getParticipantTicketIds(user.id),
  ]);

  if (error || !att) {
    return NextResponse.json({ ok: false, error: 'Adjunto no encontrado.' }, { status: 404 });
  }

  const ticketRel = att.tickets as
    | { id?: string; organization_id?: string | null; assigned_to?: string | null }
    | Array<{ id?: string; organization_id?: string | null; assigned_to?: string | null }>
    | null;
  const ticket = Array.isArray(ticketRel) ? ticketRel[0] : ticketRel;

  if (
    !ticket?.id ||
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
    return forbiddenResponse('No tienes acceso a este archivo.');
  }

  const provider = String(att.storage_provider ?? '');
  const fileName = safeContentDispositionFilename(String(att.file_name ?? 'archivo'));
  const mimeType = String(att.mime_type || 'application/octet-stream');
  const { searchParams } = new URL(req.url);
  const asDownload = searchParams.get('download') === '1';
  const disposition = `${asDownload ? 'attachment' : 'inline'}; filename="${fileName}"`;

  if (provider === 'gdrive') {
    const fileId = extractGoogleDriveFileId({
      externalItemId: att.external_item_id ? String(att.external_item_id) : null,
      webUrl: att.web_url ? String(att.web_url) : null,
    });
    if (!fileId) {
      return NextResponse.json(
        { ok: false, error: 'Archivo de Google Drive simulado o sin ID válido.' },
        { status: 404 }
      );
    }

    const fallbackUrls = getGoogleDrivePreviewUrls(fileId);
    const accessToken =
      req.headers.get('x-google-provider-token')?.trim() ||
      process.env.GOOGLE_DRIVE_ACCESS_TOKEN?.trim() ||
      '';

    if (!accessToken) {
      return NextResponse.json(
        {
          ok: false,
          error: 'No hay token OAuth activo de Google Drive para este navegador.',
          driveFileId: fileId,
          ...fallbackUrls,
        },
        { status: 401 }
      );
    }

    const driveRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );

    if (!driveRes.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: `Google Drive respondió HTTP ${driveRes.status}.`,
          driveFileId: fileId,
          ...fallbackUrls,
        },
        { status: driveRes.status === 401 ? 401 : 502 }
      );
    }

    const body = await driveRes.arrayBuffer();
    const resolvedMime =
      driveRes.headers.get('content-type')?.split(';')[0]?.trim() || mimeType;

    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type': resolvedMime,
        'Content-Disposition': disposition,
        'Cache-Control': 'private, max-age=300',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  if (provider === 'supabase' && att.storage_path) {
    const objectKey = stripLeadingSlash(String(att.storage_path));
    const signedMap = await createSupabaseSignedDownloadUrls([objectKey], 300);
    const signedUrl = signedMap.get(objectKey);
    if (!signedUrl) {
      return NextResponse.json(
        { ok: false, error: 'No se pudo firmar la descarga en Supabase Storage.' },
        { status: 404 }
      );
    }
    return NextResponse.redirect(signedUrl, 307);
  }

  const rawWebUrl = typeof att.web_url === 'string' ? att.web_url : '';
  if (rawWebUrl && !isSimulatedUrl(rawWebUrl)) {
    return NextResponse.redirect(rawWebUrl, 307);
  }

  if (typeof att.extracted_text === 'string' && att.extracted_text) {
    return new Response(att.extracted_text, {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Disposition': disposition,
      },
    });
  }

  return NextResponse.json(
    { ok: false, error: 'El archivo no tiene respaldo disponible.' },
    { status: 404 }
  );
}
