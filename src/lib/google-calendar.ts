import { roundMeetingMinutesToHalfHour } from './hours.ts';

export type MeetingProvider = 'google' | 'teams' | 'simulated';

export const GOOGLE_CALENDAR_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/calendar.events',
] as const;

export interface GoogleCalendarConfig {
  clientId: string;
  clientSecret: string;
  refreshToken?: string;
  calendarId: string;
}

export interface CreateGoogleMeetEventInput {
  ticketId: string;
  ticketCode: string;
  subject: string;
  startUtc: string; // ISO-8601 UTC
  endUtc: string;   // ISO-8601 UTC
  attendeeEmails: string[];
  description?: string;
  calendarId?: string;
  /** Token OAuth de Google obtenido desde Supabase Auth (`session.provider_token`) */
  accessToken?: string;
}

export interface UnifiedMeetingResult {
  mode: 'live' | 'simulated';
  provider: MeetingProvider;
  eventId: string;
  onlineMeetingId: string;
  joinUrl: string;
  htmlLink?: string;
  subject: string;
  startUtc: string;
  endUtc: string;
  durationMinutes: number;
  roundedHours: number;
  attendeeEmails: string[];
  calendarSynced: boolean;
  reason?: string;
}

const VALID_PROVIDERS: ReadonlySet<MeetingProvider> = new Set([
  'google',
  'teams',
  'simulated',
]);

export function getGoogleCalendarConfig(): GoogleCalendarConfig | null {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;

  return {
    clientId,
    clientSecret,
    refreshToken: process.env.GOOGLE_REFRESH_TOKEN?.trim() || undefined,
    calendarId: process.env.GOOGLE_CALENDAR_ID?.trim() || 'primary',
  };
}

export function isGoogleCalendarConfigured(): boolean {
  return getGoogleCalendarConfig() !== null;
}

export function getMeetingProvider(override?: string): MeetingProvider {
  const raw = (override ?? process.env.MEETING_PROVIDER ?? '').trim().toLowerCase();
  if (!raw) {
    if (isGoogleCalendarConfigured()) return 'google';
    if (
      process.env.MS_TENANT_ID?.trim() &&
      process.env.MS_CLIENT_ID?.trim() &&
      process.env.MS_CLIENT_SECRET?.trim()
    ) {
      return 'teams';
    }
    return 'simulated';
  }
  if (VALID_PROVIDERS.has(raw as MeetingProvider)) {
    return raw as MeetingProvider;
  }
  throw new Error(
    `Invalid MEETING_PROVIDER "${raw}". Expected one of: google, teams, simulated.`
  );
}

function diffMinutes(startUtc: string, endUtc: string): number {
  const start = Date.parse(startUtc);
  const end = Date.parse(endUtc);
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return 60;
  return Math.round((end - start) / 60000);
}

async function exchangeGoogleRefreshToken(
  config: GoogleCalendarConfig
): Promise<string> {
  if (!config.refreshToken) {
    throw new Error('GOOGLE_REFRESH_TOKEN is required for server-side refresh');
  }

  const params = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    refresh_token: config.refreshToken,
    grant_type: 'refresh_token',
  });

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });

  if (!res.ok) {
    throw new Error(`Google OAuth token refresh failed: HTTP ${res.status}`);
  }

  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error('Google OAuth token response missing access_token');
  }
  return data.access_token;
}

export function createSimulatedMeeting(
  input: Omit<CreateGoogleMeetEventInput, 'accessToken' | 'calendarId'>,
  provider: MeetingProvider = 'simulated',
  reason?: string
): UnifiedMeetingResult {
  const durationMinutes = diffMinutes(input.startUtc, input.endUtc);
  const roundedHours = roundMeetingMinutesToHalfHour(durationMinutes);
  const slug = `${input.ticketCode.toLowerCase()}-${Date.now()}`;
  const meetCode = `sim-${slug.replace(/[^a-z0-9-]/g, '').slice(0, 12)}`;

  const joinUrl =
    provider === 'teams'
      ? `https://teams.microsoft.com/l/meetup-join/simulated-${slug}`
      : `https://meet.google.com/${meetCode}`;

  return {
    mode: 'simulated',
    provider,
    eventId: `sim-${provider}-evt-${slug}`,
    onlineMeetingId: `sim-${provider}-mtg-${slug}`,
    joinUrl,
    subject: input.subject,
    startUtc: input.startUtc,
    endUtc: input.endUtc,
    durationMinutes,
    roundedHours,
    attendeeEmails: input.attendeeEmails,
    calendarSynced: false,
    ...(reason ? { reason } : {}),
  };
}

/**
 * Crea un evento en Google Calendar con enlace automático de Google Meet
 * (`conferenceDataVersion=1`, `conferenceSolutionKey.type='hangoutsMeet'`).
 *
 * Acepta:
 * 1) `input.accessToken` (ideal con Supabase Auth Google OAuth: `session.provider_token`), o
 * 2) `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` + `GOOGLE_REFRESH_TOKEN` en el servidor.
 *
 * Si aún no hay token ni credenciales, responde en modo simulado limpio.
 */
export async function createGoogleMeetEvent(
  input: CreateGoogleMeetEventInput
): Promise<UnifiedMeetingResult> {
  const durationMinutes = diffMinutes(input.startUtc, input.endUtc);
  const roundedHours = roundMeetingMinutesToHalfHour(durationMinutes);
  const config = getGoogleCalendarConfig();

  let accessToken = input.accessToken?.trim() || '';
  if (!accessToken) {
    if (!config) {
      return createSimulatedMeeting(
        input,
        'google',
        'Missing Google OAuth credentials (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET) and accessToken.'
      );
    }
    if (!config.refreshToken) {
      return createSimulatedMeeting(
        input,
        'google',
        'Missing Google accessToken (Supabase session.provider_token) or GOOGLE_REFRESH_TOKEN.'
      );
    }
    accessToken = await exchangeGoogleRefreshToken(config);
  }

  const calendarId = input.calendarId?.trim() || config?.calendarId || 'primary';
  const endpoint = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
    calendarId
  )}/events?conferenceDataVersion=1&sendUpdates=all`;

  const requestId = `ticketera-${input.ticketCode}-${Date.now()}`;
  const body = {
    summary: input.subject,
    description:
      input.description ||
      `Reunión de soporte para ticket ${input.ticketCode} (${input.ticketId}).`,
    start: { dateTime: input.startUtc, timeZone: 'UTC' },
    end: { dateTime: input.endUtc, timeZone: 'UTC' },
    attendees: input.attendeeEmails.map((email) => ({ email })),
    conferenceData: {
      createRequest: {
        requestId,
        conferenceSolutionKey: { type: 'hangoutsMeet' },
      },
    },
  };

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw new Error(`Google Calendar create event failed: HTTP ${res.status}`);
  }

  const created = (await res.json()) as {
    id?: string;
    hangoutLink?: string;
    htmlLink?: string;
    conferenceData?: {
      conferenceId?: string;
      entryPoints?: Array<{ entryPointType?: string; uri?: string }>;
    };
  };

  const videoEntryPoint = created.conferenceData?.entryPoints?.find(
    (ep) => ep.entryPointType === 'video' && ep.uri
  );
  const eventId = created.id ?? `gcal-${Date.now()}`;
  const joinUrl = created.hangoutLink ?? videoEntryPoint?.uri ?? created.htmlLink ?? '';

  return {
    mode: 'live',
    provider: 'google',
    eventId,
    onlineMeetingId: created.conferenceData?.conferenceId ?? eventId,
    joinUrl,
    htmlLink: created.htmlLink,
    subject: input.subject,
    startUtc: input.startUtc,
    endUtc: input.endUtc,
    durationMinutes,
    roundedHours,
    attendeeEmails: input.attendeeEmails,
    calendarSynced: true,
  };
}
