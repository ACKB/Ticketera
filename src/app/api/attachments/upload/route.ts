import { NextResponse } from 'next/server';
import {
  getStorageProvider,
  isStorageConfigured,
  uploadAndRecordAttachment,
  uploadAttachment,
  type StorageProvider,
} from '@/lib/storage';

export async function GET() {
  try {
    const provider = getStorageProvider();
    const configured = isStorageConfigured(provider);
    return NextResponse.json({
      provider,
      configured,
      mode: configured ? 'live' : 'simulated',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid storage configuration';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'file is required' }, { status: 400 });
    }

    const org = String(formData.get('org') ?? 'general');
    const ticketNumber = String(formData.get('ticketNumber') ?? formData.get('ticketCode') ?? 'sin-ticket');
    const ticketId = formData.get('ticketId');
    const uploadedBy = formData.get('uploadedBy');
    const messageId = formData.get('messageId');
    const extractedText = formData.get('extractedText');
    const providerRaw = formData.get('provider');
    const provider =
      typeof providerRaw === 'string' && providerRaw.trim()
        ? (providerRaw.trim().toLowerCase() as StorageProvider)
        : undefined;

    const bytes = new Uint8Array(await file.arrayBuffer());
    const uploadInput = {
      org,
      ticketNumber,
      fileName: file.name,
      content: bytes,
      mimeType: file.type || 'application/octet-stream',
      provider,
    };

    if (typeof ticketId === 'string' && ticketId.trim() && typeof uploadedBy === 'string' && uploadedBy.trim()) {
      const result = await uploadAndRecordAttachment(uploadInput, {
        ticketId: ticketId.trim(),
        uploadedBy: uploadedBy.trim(),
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
