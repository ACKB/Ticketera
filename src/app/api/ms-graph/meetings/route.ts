import { NextResponse } from 'next/server';
import { createTeamsMeeting, isGraphConfigured } from '@/lib/microsoft-graph';

export async function GET() {
  return NextResponse.json({
    configured: isGraphConfigured(),
    mode: isGraphConfigured() ? 'live' : 'simulated',
  });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const ticketId = typeof body?.ticketId === 'string' ? body.ticketId : 't-demo';
  const ticketCode = typeof body?.ticketCode === 'string' ? body.ticketCode : 'TCK-DEMO';
  const subject =
    typeof body?.subject === 'string' && body.subject.trim()
      ? body.subject.trim()
      : `[${ticketCode}] Reunión de soporte SAP`;
  const startUtc =
    typeof body?.startUtc === 'string'
      ? body.startUtc
      : new Date(Date.now() + 3600_000).toISOString();
  const endUtc =
    typeof body?.endUtc === 'string'
      ? body.endUtc
      : new Date(Date.parse(startUtc) + 3600_000).toISOString();
  const attendeeEmails = Array.isArray(body?.attendeeEmails)
    ? body.attendeeEmails.filter((e: unknown): e is string => typeof e === 'string' && e.includes('@'))
    : [];

  try {
    const meeting = await createTeamsMeeting({
      ticketId,
      ticketCode,
      subject,
      startUtc,
      endUtc,
      organizerUserId: typeof body?.organizerUserId === 'string' ? body.organizerUserId : undefined,
      attendeeEmails,
    });

    return NextResponse.json({
      ok: true,
      meeting,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error creating Teams meeting';
    return NextResponse.json({ ok: false, error: message }, { status: 502 });
  }
}
