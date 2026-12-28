import { NextResponse } from 'next/server';
import { createTeamsMeeting, isGraphConfigured } from '@/lib/microsoft-graph';
import {
  createGoogleMeetEvent,
  createSimulatedMeeting,
  getMeetingProvider,
  isGoogleCalendarConfigured,
} from '@/lib/google-calendar';

export async function GET() {
  try {
    const provider = getMeetingProvider();
    const googleConfigured = isGoogleCalendarConfigured();
    const teamsConfigured = isGraphConfigured();
    const configured =
      provider === 'google'
        ? googleConfigured
        : provider === 'teams'
        ? teamsConfigured
        : false;

    return NextResponse.json({
      provider,
      configured,
      mode: configured ? 'live' : 'simulated',
      providers: {
        google: { configured: googleConfigured },
        teams: { configured: teamsConfigured },
        simulated: { configured: true },
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid MEETING_PROVIDER';
    return NextResponse.json({ error: message }, { status: 400 });
  }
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

  let provider;
  try {
    provider = getMeetingProvider(
      typeof body?.provider === 'string' ? body.provider : undefined
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid MEETING_PROVIDER';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }

  try {
    if (provider === 'google') {
      const meeting = await createGoogleMeetEvent({
        ticketId,
        ticketCode,
        subject,
        startUtc,
        endUtc,
        attendeeEmails,
        description: typeof body?.description === 'string' ? body.description : undefined,
        calendarId: typeof body?.calendarId === 'string' ? body.calendarId : undefined,
        accessToken: typeof body?.googleAccessToken === 'string' ? body.googleAccessToken : undefined,
      });
      return NextResponse.json({ ok: true, provider, meeting });
    }

    if (provider === 'simulated') {
      const meeting = createSimulatedMeeting(
        {
          ticketId,
          ticketCode,
          subject,
          startUtc,
          endUtc,
          attendeeEmails,
          description: typeof body?.description === 'string' ? body.description : undefined,
        },
        'simulated'
      );
      return NextResponse.json({ ok: true, provider, meeting });
    }

    const teamsMeeting = await createTeamsMeeting({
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
      provider: 'teams',
      meeting: {
        ...teamsMeeting,
        provider: 'teams',
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error creating meeting';
    return NextResponse.json({ ok: false, error: message }, { status: 502 });
  }
}
