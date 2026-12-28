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
  getStorageProvider,
  isStorageConfigured,
  resolveEffectiveStorageProvider,
  uploadAndRecordAttachment,
  uploadAttachment,
  type StorageProvider,
} from '@/lib/storage';

export async function GET() {
  try {
    const provider = getStorageProvider();
    const effectiveProvider = resolveEffectiveStorageProvider();
    const configured = isStorageConfigured(effectiveProvider);
    return NextResponse.json({
      provider,
      effectiveProvider,
      configured,
      mode: configured ? 'live' : 'simulated',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid storage configuration';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function POST(req: Request) {
  const user = await getAuthenticatedUser(req);
  if (!user) return unauthorizedResponse();

  try {
    const formData = await req.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'file is required' }, { status: 400 });
    }

    let org = String(formData.get('org') ?? 'general');
    let ticketNumber = String(formData.get('ticketNumber') ?? formData.get('ticketCode') ?? 'sin-ticket');
    const ticketId = formData.get('ticketId');
    const messageId = formData.get('messageId');
    const extractedText = formData.get('extractedText');
    const providerRaw = formData.get('provider');
    const providerOverride =
      typeof providerRaw === 'string' && providerRaw.trim()
        ? (providerRaw.trim().toLowerCase() as StorageProvider)
        : undefined;
    const provider = resolveEffectiveStorageProvider(providerOverride);

    if (typeof ticketId === 'string' && ticketId.trim()) {
      const supabase = getSupabaseServerClient();
      if (supabase) {
        const [{ data: ticket }, participantTicketIds] = await Promise.all([
          supabase
            .from('tickets')
            .select('id, code, organization_id, assigned_to, organizations(name)')
            .eq('id', ticketId.trim())
            .maybeSingle(),
          getParticipantTicketIds(user.id),
        ]);
        if (!ticket) {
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
        org = Array.isArray(orgRel) ? orgRel[0]?.name || org : orgRel?.name || org;
        ticketNumber = String(ticket.code || ticketNumber);
      }
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const uploadInput = {
      org,
      ticketNumber,
      fileName: file.name,
      content: bytes,
      mimeType: file.type || 'application/octet-stream',
      provider,
    };

    if (typeof ticketId === 'string' && ticketId.trim()) {
      const result = await uploadAndRecordAttachment(uploadInput, {
        ticketId: ticketId.trim(),
        uploadedBy: user.id,
        messageId: typeof messageId === 'string' && messageId.trim() ? messageId.trim() : null,
        extractedText: typeof extractedText === 'string' ? extractedText : '',
      });
      return NextResponse.json({ ok: true, ...result });
    }

    const upload = await uploadAttachment(uploadInput);
    return NextResponse.json({ ok: true, upload, metadata: null });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Attachment upload failed';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
