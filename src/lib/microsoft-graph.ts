import { roundMeetingMinutesToHalfHour } from './hours.ts';

export interface GraphConfig {
  tenantId: string;
  clientId: string;
  clientSecret: string;
  defaultOrganizerId?: string;
}

export interface CreateTeamsMeetingInput {
  ticketId: string;
  ticketCode: string;
  subject: string;
  startUtc: string; // ISO-8601 UTC
  endUtc: string;   // ISO-8601 UTC
  organizerUserId?: string;
  attendeeEmails: string[];
  bodyHtml?: string;
}

export interface TeamsMeetingResult {
  mode: 'live' | 'simulated';
  eventId: string;
  onlineMeetingId: string;
  joinUrl: string;
  subject: string;
  startUtc: string;
  endUtc: string;
  durationMinutes: number;
  roundedHours: number;
  attendeeEmails: string[];
  calendarSynced: boolean;
}

export interface MeetingEndedPayload {
  eventId?: string;
  onlineMeetingId?: string;
  ticketId: string;
  organizerUserId?: string;
  durationMinutes: number;
  recordingUrl?: string;
  transcriptText?: string;
  endedAtUtc?: string;
}

export interface MeetingEndedResult {
  mode: 'live' | 'simulated';
  ticketId: string;
  onlineMeetingId: string;
  recordingUrl: string;
  transcriptText: string;
  durationMinutes: number;
  roundedHours: number;
  timeEntry: {
    ticketId: string;
    entryType: 'meeting';
    rawMinutes: number;
    billableHours: number;
    realHours: number;
    approved: boolean;
    editableBy: Array<'dispatcher' | 'admin'>;
  };
  chatCard: {
    messageType: 'system';
    title: string;
    summary: string;
  };
}

export function getGraphConfig(): GraphConfig | null {
  const tenantId = process.env.MS_TENANT_ID?.trim();
  const clientId = process.env.MS_CLIENT_ID?.trim();
  const clientSecret = process.env.MS_CLIENT_SECRET?.trim();
  if (!tenantId || !clientId || !clientSecret) return null;
  return {
    tenantId,
    clientId,
    clientSecret,
    defaultOrganizerId: process.env.MS_ORGANIZER_USER_ID?.trim() || 'me',
  };
}

export function isGraphConfigured(): boolean {
  return getGraphConfig() !== null;
}

export async function getAccessToken(config: GraphConfig): Promise<string> {
  const url = `https://login.microsoftonline.com/${encodeURIComponent(config.tenantId)}/oauth2/v2.0/token`;
  const params = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    scope: 'https://graph.microsoft.com/.default',
    grant_type: 'client_credentials',
  });

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });

  if (!res.ok) {
    throw new Error(`Microsoft Entra ID token error: HTTP ${res.status}`);
  }
  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error('Microsoft Entra ID response missing access_token');
  }
  return data.access_token;
}

function diffMinutes(startUtc: string, endUtc: string): number {
  const start = Date.parse(startUtc);
  const end = Date.parse(endUtc);
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return 60;
  return Math.round((end - start) / 60000);
}

/**
 * Crea una reunión de Microsoft Teams vía POST /users/{id}/events
 * con isOnlineMeeting=true y onlineMeetingProvider='teamsForBusiness'.
 * Si no hay credenciales de Entra ID, funciona en modo simulado limpio.
 */
export async function createTeamsMeeting(
  input: CreateTeamsMeetingInput
): Promise<TeamsMeetingResult> {
  const durationMinutes = diffMinutes(input.startUtc, input.endUtc);
  const roundedHours = roundMeetingMinutesToHalfHour(durationMinutes);
  const config = getGraphConfig();

  if (!config) {
    const slug = `${input.ticketCode.toLowerCase()}-${Date.now()}`;
    return {
      mode: 'simulated',
      eventId: `sim-evt-${slug}`,
      onlineMeetingId: `sim-mtg-${slug}`,
      joinUrl: `https://teams.microsoft.com/l/meetup-join/simulated-${slug}`,
      subject: input.subject,
      startUtc: input.startUtc,
      endUtc: input.endUtc,
      durationMinutes,
      roundedHours,
      attendeeEmails: input.attendeeEmails,
      calendarSynced: false,
    };
  }

  const token = await getAccessToken(config);
  const organizer = input.organizerUserId || config.defaultOrganizerId || 'me';
  const endpoint = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(organizer)}/events`;

  const body = {
    subject: input.subject,
    body: {
      contentType: 'HTML',
      content:
        input.bodyHtml ||
        `<p>Reunión de soporte para ticket <strong>${input.ticketCode}</strong>.</p>`,
    },
    start: { dateTime: input.startUtc, timeZone: 'UTC' },
    end: { dateTime: input.endUtc, timeZone: 'UTC' },
    attendees: input.attendeeEmails.map((email) => ({
      emailAddress: { address: email },
      type: 'required',
    })),
    isOnlineMeeting: true,
    onlineMeetingProvider: 'teamsForBusiness',
  };

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw new Error(`Graph create event failed: HTTP ${res.status}`);
  }

  const created = (await res.json()) as {
    id?: string;
    onlineMeeting?: { joinUrl?: string };
    onlineMeetingUrl?: string;
  };

  const eventId = created.id ?? `evt-${Date.now()}`;
  const joinUrl =
    created.onlineMeeting?.joinUrl ??
    created.onlineMeetingUrl ??
    '';

  return {
    mode: 'live',
    eventId,
    onlineMeetingId: eventId,
    joinUrl,
    subject: input.subject,
    startUtc: input.startUtc,
    endUtc: input.endUtc,
    durationMinutes,
    roundedHours,
    attendeeEmails: input.attendeeEmails,
    calendarSynced: true,
  };
}

/**
 * Procesa el fin de una reunión de Teams:
 * - Redondea la duración al múltiplo de 0.5h más cercano.
 * - Prepara el time_entry tipo 'meeting' (editable solo por dispatcher/admin).
 * - Genera la tarjeta de resumen para publicar en el chat del ticket.
 */
export function buildMeetingEndedResult(
  payload: MeetingEndedPayload
): MeetingEndedResult {
  const mode = isGraphConfigured() ? 'live' : 'simulated';
  const durationMinutes = payload.durationMinutes > 0 ? payload.durationMinutes : 60;
  const roundedHours = roundMeetingMinutesToHalfHour(durationMinutes);
  const onlineMeetingId =
    payload.onlineMeetingId || payload.eventId || `sim-mtg-${Date.now()}`;
  const recordingUrl =
    payload.recordingUrl ||
    `https://teams.microsoft.com/recording/simulated/${onlineMeetingId}`;
  const transcriptText =
    payload.transcriptText ||
    `[Transcripción simulada] Se revisó el ticket ${payload.ticketId} durante ${durationMinutes} min. Acuerdos: validar configuración en QA y confirmar pase a producción.`;

  return {
    mode,
    ticketId: payload.ticketId,
    onlineMeetingId,
    recordingUrl,
    transcriptText,
    durationMinutes,
    roundedHours,
    timeEntry: {
      ticketId: payload.ticketId,
      entryType: 'meeting',
      rawMinutes: durationMinutes,
      billableHours: roundedHours,
      realHours: roundedHours,
      approved: false,
      editableBy: ['dispatcher', 'admin'],
    },
    chatCard: {
      messageType: 'system',
      title: `Reunión Teams finalizada (${durationMinutes} min → ${roundedHours.toFixed(1)}h)`,
      summary: `Grabación y transcripción registradas. Hora automática (${roundedHours.toFixed(1)}h) lista para revisión de dispatcher/admin.`,
    },
  };
}
