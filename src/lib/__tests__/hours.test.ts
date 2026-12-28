import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  roundMeetingMinutesToHalfHour,
  calculateConsultantCost,
  calculateTicketMargin,
  sanitizeTimeEntryForConsultant,
  formatCurrency,
  formatHours,
  formatSignedHours,
} from '../hours.ts';

describe('roundMeetingMinutesToHalfHour', () => {
  it('rounds standard durations to 0.5h increments', () => {
    assert.equal(roundMeetingMinutesToHalfHour(60), 1.0);
    assert.equal(roundMeetingMinutesToHalfHour(75), 1.5);
    assert.equal(roundMeetingMinutesToHalfHour(100), 1.5);
    assert.equal(roundMeetingMinutesToHalfHour(0), 0);
    assert.equal(roundMeetingMinutesToHalfHour(-15), 0);
    assert.equal(roundMeetingMinutesToHalfHour(10), 0.5);
  });
});

describe('calculateConsultantCost', () => {
  it('computes real consultant cost rounded to 2 decimals', () => {
    assert.equal(calculateConsultantCost(1.5, 100), 150);
    assert.equal(calculateConsultantCost(2.5, 45.5), 113.75);
    assert.equal(calculateConsultantCost(0, 100), 0);
  });
});

describe('calculateTicketMargin', () => {
  it('returns healthy status when actual hours stay within estimate and billable', () => {
    const res = calculateTicketMargin({
      estimatedHours: 4,
      hoursActual: 3,
      hoursBillable: 4,
      clientRate: 180,
      consultantRate: 95,
      currency: 'PEN',
    });

    assert.equal(res.netMarginHours, 1.0);
    assert.equal(res.actualOverrunHours, -1.0);
    assert.equal(res.marginPercent, 25);
    assert.equal(res.isLoss, false);
    assert.equal(res.isOverEstimate, false);
    assert.equal(res.isMarginReduced, false);
    assert.equal(res.status, 'healthy');
    assert.equal(res.clientRevenue, 720);
    assert.equal(res.consultantCost, 285);
    assert.equal(res.netMarginAmount, 435);
    assert.equal(res.estimatedMarginAmount, 340);
    assert.equal(res.estimatedMarginDeltaAmount, 95);
  });

  it('flags loss when consultant actual hours exceed billable hours', () => {
    const res = calculateTicketMargin({
      estimatedHours: 3,
      hoursActual: 3.5,
      hoursBillable: 3,
      clientRate: 180,
      consultantRate: 95,
      currency: 'PEN',
    });

    assert.equal(res.netMarginHours, -0.5);
    assert.equal(res.actualOverrunHours, 0.5);
    assert.equal(res.isLoss, true);
    assert.equal(res.isOverEstimate, true);
    assert.equal(res.isMarginReduced, true);
    assert.equal(res.status, 'loss');
    assert.equal(res.estimatedMarginDeltaAmount, -47.5);
  });

  it('flags warning when margin drops vs initial estimate even without direct hour loss', () => {
    const underBilled = calculateTicketMargin({
      estimatedHours: 4,
      hoursActual: 3,
      hoursBillable: 3,
    });
    assert.equal(underBilled.netMarginHours, 0);
    assert.equal(underBilled.billableVsEstimatedHours, -1);
    assert.equal(underBilled.isLoss, false);
    assert.equal(underBilled.isMarginReduced, true);
    assert.equal(underBilled.status, 'warning');

    const overEstimateCovered = calculateTicketMargin({
      estimatedHours: 4,
      hoursActual: 5,
      hoursBillable: 5.5,
    });
    assert.equal(overEstimateCovered.netMarginHours, 0.5);
    assert.equal(overEstimateCovered.isOverEstimate, true);
    assert.equal(overEstimateCovered.isMarginReduced, true);
    assert.equal(overEstimateCovered.status, 'warning');
  });

  it('handles zero billable hours safely with null marginPercent', () => {
    const res = calculateTicketMargin({
      estimatedHours: 2,
      hoursActual: 1.5,
      hoursBillable: 0,
    });
    assert.equal(res.netMarginHours, -1.5);
    assert.equal(res.marginPercent, null);
    assert.equal(res.status, 'loss');
  });
});

describe('sanitizeTimeEntryForConsultant', () => {
  it('strips billable hours, client rates, and net margin fields from consultant payload', () => {
    const dirty = {
      id: 'te-1',
      ticketId: 't-142',
      ticketCode: 'TCK-142',
      ticketTitle: 'Error CO',
      consultantId: 'c-armando',
      workDate: '2026-12-28',
      workType: 'development' as const,
      hoursActual: 2.0,
      approvalStatus: 'pending_review' as const,
      notes: 'Ajuste OKB9',
      createdAt: '2026-12-28T10:00:00Z',
      hoursBillable: 4.0,
      billableHours: 4.0,
      clientRate: 180,
      netMargin: 360,
    };

    const safe = sanitizeTimeEntryForConsultant(dirty) as unknown as Record<string, unknown>;
    assert.equal(safe.hoursActual, 2.0);
    assert.equal(safe.approvalStatus, 'pending_review');
    assert.equal('hoursBillable' in safe, false);
    assert.equal('billableHours' in safe, false);
    assert.equal('clientRate' in safe, false);
    assert.equal('netMargin' in safe, false);
  });
});

describe('formatCurrency & formatHours', () => {
  it('formats PEN, CLP, and USD amounts', () => {
    assert.match(formatCurrency(150, 'USD'), /150/);
    assert.match(formatCurrency(150, 'PEN'), /150/);
    assert.match(formatCurrency(15000, 'CLP'), /15[.,\s]?000/);
  });

  it('formats decimal and signed hours consistently', () => {
    assert.equal(formatHours(1), '1.0 h');
    assert.equal(formatHours(1.5), '1.5 h');
    assert.equal(formatSignedHours(1.5), '+1.5 h');
    assert.equal(formatSignedHours(-0.5), '-0.5 h');
    assert.equal(formatSignedHours(0), '0.0 h');
  });
});
