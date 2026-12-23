import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createTeamsMeeting,
  buildMeetingEndedResult,
  isGraphConfigured,
} from '../microsoft-graph.ts';

describe('microsoft-graph simulated fallback', () => {
  it('detects missing Entra ID credentials and runs in simulated mode', async () => {
    delete process.env.MS_TENANT_ID;
    delete process.env.MS_CLIENT_ID;
    delete process.env.MS_CLIENT_SECRET;
    assert.equal(isGraphConfigured(), false);

    const meeting = await createTeamsMeeting({
      ticketId: 't-142',
      ticketCode: 'TCK-142',
      subject: 'Revisión CO',
      startUtc: '2026-12-24T16:00:00.000Z',
      endUtc: '2026-12-24T17:15:00.000Z',
      attendeeEmails: ['ana@empresa.com', 'cliente@metalpren.pe'],
    });

    assert.equal(meeting.mode, 'simulated');
    assert.equal(meeting.durationMinutes, 75);
    assert.equal(meeting.roundedHours, 1.5);
    assert.equal(meeting.calendarSynced, false);
  });

  it('builds meeting ended webhook result with 0.5h rounding and dispatcher/admin-only time_entry', () => {
    const res = buildMeetingEndedResult({
      ticketId: 't-142',
      durationMinutes: 100,
    });

    assert.equal(res.roundedHours, 1.5);
    assert.equal(res.timeEntry.entryType, 'meeting');
    assert.deepEqual(res.timeEntry.editableBy, ['dispatcher', 'admin']);
    assert.ok(res.recordingUrl.length > 0);
    assert.ok(res.transcriptText.length > 0);
  });
});
