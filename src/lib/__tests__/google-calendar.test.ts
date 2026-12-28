import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  GOOGLE_CALENDAR_SCOPES,
  createGoogleMeetEvent,
  createSimulatedMeeting,
  getMeetingProvider,
  isGoogleCalendarConfigured,
} from '../google-calendar.ts';

const ENV_KEYS = [
  'MEETING_PROVIDER',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'GOOGLE_REFRESH_TOKEN',
  'GOOGLE_CALENDAR_ID',
  'MS_TENANT_ID',
  'MS_CLIENT_ID',
  'MS_CLIENT_SECRET',
] as const;

const originalEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
const originalFetch = globalThis.fetch;

function clearMeetingEnv() {
  for (const key of ENV_KEYS) {
    delete process.env[key];
  }
}

afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const key of ENV_KEYS) {
    const val = originalEnv[key];
    if (val === undefined) delete process.env[key];
    else process.env[key] = val;
  }
});

describe('MEETING_PROVIDER selector', () => {
  it('supports explicit google, teams, and simulated values and rejects invalid ones', () => {
    clearMeetingEnv();
    assert.equal(getMeetingProvider(), 'simulated');

    process.env.MEETING_PROVIDER = 'GOOGLE';
    assert.equal(getMeetingProvider(), 'google');

    process.env.MEETING_PROVIDER = 'teams';
    assert.equal(getMeetingProvider(), 'teams');

    process.env.MEETING_PROVIDER = 'simulated';
    assert.equal(getMeetingProvider(), 'simulated');

    process.env.MEETING_PROVIDER = 'zoom';
    assert.throws(() => getMeetingProvider(), /Invalid MEETING_PROVIDER/);
  });

  it('auto-detects google when Google credentials are configured and teams when Entra ID is configured', () => {
    clearMeetingEnv();
    process.env.MS_TENANT_ID = 't';
    process.env.MS_CLIENT_ID = 'c';
    process.env.MS_CLIENT_SECRET = 's';
    assert.equal(getMeetingProvider(), 'teams');

    process.env.GOOGLE_CLIENT_ID = 'g-id';
    process.env.GOOGLE_CLIENT_SECRET = 'g-secret';
    assert.equal(getMeetingProvider(), 'google');
    assert.equal(isGoogleCalendarConfigured(), true);
  });
});

describe('createGoogleMeetEvent', () => {
  it('falls back cleanly to simulated mode when neither token nor credentials are configured', async () => {
    clearMeetingEnv();
    assert.ok(
      GOOGLE_CALENDAR_SCOPES.includes('https://www.googleapis.com/auth/calendar.events')
    );

    const meeting = await createGoogleMeetEvent({
      ticketId: 't-142',
      ticketCode: 'TCK-142',
      subject: 'Revisión CO',
      startUtc: '2026-12-28T16:00:00.000Z',
      endUtc: '2026-12-28T17:15:00.000Z',
      attendeeEmails: ['armando.koo@soindus.com', 'rudi.ulloa@metalpren.pe'],
    });

    assert.equal(meeting.mode, 'simulated');
    assert.equal(meeting.provider, 'google');
    assert.equal(meeting.durationMinutes, 75);
    assert.equal(meeting.roundedHours, 1.5);
    assert.equal(meeting.calendarSynced, false);
    assert.match(meeting.joinUrl, /^https:\/\/meet\.google\.com\//);
    assert.ok(meeting.reason);
  });

  it('creates a Google Calendar event with Meet link using Supabase provider_token', async () => {
    clearMeetingEnv();
    let seenUrl = '';
    let seenAuth = '';
    let seenBody: Record<string, unknown> | null = null;

    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      seenUrl = String(url);
      const headers = new Headers(init?.headers);
      seenAuth = headers.get('Authorization') ?? '';
      seenBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          id: 'gcal-evt-001',
          hangoutLink: 'https://meet.google.com/abc-defg-hij',
          htmlLink: 'https://calendar.google.com/event?eid=001',
          conferenceData: { conferenceId: 'abc-defg-hij' },
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    const meeting = await createGoogleMeetEvent({
      ticketId: 't-142',
      ticketCode: 'TCK-142',
      subject: '[TCK-142] Revisión CO',
      startUtc: '2026-12-28T16:00:00.000Z',
      endUtc: '2026-12-28T17:00:00.000Z',
      attendeeEmails: ['armando.koo@soindus.com'],
      accessToken: 'supabase-google-provider-token',
    });

    assert.equal(meeting.mode, 'live');
    assert.equal(meeting.provider, 'google');
    assert.equal(meeting.eventId, 'gcal-evt-001');
    assert.equal(meeting.onlineMeetingId, 'abc-defg-hij');
    assert.equal(meeting.joinUrl, 'https://meet.google.com/abc-defg-hij');
    assert.equal(meeting.roundedHours, 1.0);
    assert.equal(meeting.calendarSynced, true);
    assert.equal(seenAuth, 'Bearer supabase-google-provider-token');
    assert.match(seenUrl, /calendars\/primary\/events\?conferenceDataVersion=1/);
    assert.ok(seenBody && seenBody.conferenceData);
  });

  it('refreshes server-side token when GOOGLE_REFRESH_TOKEN is configured', async () => {
    clearMeetingEnv();
    process.env.GOOGLE_CLIENT_ID = 'g-id';
    process.env.GOOGLE_CLIENT_SECRET = 'g-secret';
    process.env.GOOGLE_REFRESH_TOKEN = 'g-refresh';
    process.env.GOOGLE_CALENDAR_ID = 'soporte@soindus.com';

    const calls: string[] = [];
    globalThis.fetch = (async (url: string | URL | Request) => {
      const urlStr = String(url);
      calls.push(urlStr);
      if (urlStr.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'refreshed-tok' }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          id: 'gcal-evt-002',
          conferenceData: {
            conferenceId: 'xyz-uvwx-123',
            entryPoints: [{ entryPointType: 'video', uri: 'https://meet.google.com/xyz-uvwx-123' }],
          },
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    const meeting = await createGoogleMeetEvent({
      ticketId: 't-141',
      ticketCode: 'TCK-141',
      subject: '[TCK-141] Validación FI',
      startUtc: '2026-12-28T18:00:00.000Z',
      endUtc: '2026-12-28T19:40:00.000Z',
      attendeeEmails: ['carlos.vega@soindus.com'],
    });

    assert.equal(calls.length, 2);
    assert.match(calls[0], /oauth2\.googleapis\.com\/token/);
    assert.match(calls[1], /calendars\/soporte%40soindus\.com\/events\?conferenceDataVersion=1/);
    assert.equal(meeting.mode, 'live');
    assert.equal(meeting.joinUrl, 'https://meet.google.com/xyz-uvwx-123');
    assert.equal(meeting.durationMinutes, 100);
    assert.equal(meeting.roundedHours, 1.5);
  });

  it('creates standalone simulated meetings cleanly', () => {
    const meeting = createSimulatedMeeting({
      ticketId: 't-139',
      ticketCode: 'TCK-139',
      subject: 'Demo',
      startUtc: '2026-12-28T15:00:00.000Z',
      endUtc: '2026-12-28T16:00:00.000Z',
      attendeeEmails: [],
    });
    assert.equal(meeting.mode, 'simulated');
    assert.equal(meeting.provider, 'simulated');
    assert.equal(meeting.roundedHours, 1.0);
  });
});
