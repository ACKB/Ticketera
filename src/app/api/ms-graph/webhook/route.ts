import { NextResponse } from 'next/server';
import { buildMeetingEndedResult } from '@/lib/microsoft-graph';

/**
 * Webhook de Microsoft Graph para fin de reunión de Teams:
 * - Soporta handshake inicial con ?validationToken=...
 * - Registra recording_url y transcript_text (ticket_meetings.transcript_text)
 * - Redondea la duración a 0.5h y genera el time_entry tipo 'meeting'
 *   (editable solo por dispatcher/admin) + tarjeta para el chat del ticket.
 */
export async function POST(req: Request) {
  const { searchParams } = new URL(req.url);
  const validationToken = searchParams.get('validationToken');
  if (validationToken) {
    return new NextResponse(validationToken, {
      status: 200,
      headers: { 'Content-Type': 'text/plain' },
    });
  }

  const body = await req.json().catch(() => ({}));
  const ticketId = typeof body?.ticketId === 'string' ? body.ticketId : 't-demo';
  const durationMinutes =
    typeof body?.durationMinutes === 'number' && Number.isFinite(body.durationMinutes)
      ? body.durationMinutes
      : 60;

  const result = buildMeetingEndedResult({
    eventId: typeof body?.eventId === 'string' ? body.eventId : undefined,
    onlineMeetingId: typeof body?.onlineMeetingId === 'string' ? body.onlineMeetingId : undefined,
    ticketId,
    durationMinutes,
    recordingUrl: typeof body?.recordingUrl === 'string' ? body.recordingUrl : undefined,
    transcriptText: typeof body?.transcriptText === 'string' ? body.transcriptText : undefined,
    endedAtUtc: typeof body?.endedAtUtc === 'string' ? body.endedAtUtc : undefined,
  });

  return NextResponse.json({
    ok: true,
    ...result,
  });
}
