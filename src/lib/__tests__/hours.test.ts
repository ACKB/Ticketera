import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  roundMeetingMinutesToHalfHour,
  calculateConsultantCost,
  formatCurrency,
  formatHours,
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

describe('formatCurrency', () => {
  it('formats PEN, CLP, and USD amounts', () => {
    assert.match(formatCurrency(150, 'USD'), /150/);
    assert.match(formatCurrency(150, 'PEN'), /150/);
    assert.match(formatCurrency(15000, 'CLP'), /15[.,\s]?000/);
  });
});

describe('formatHours', () => {
  it('formats decimal hours consistently', () => {
    assert.equal(formatHours(1), '1.0 h');
    assert.equal(formatHours(1.5), '1.5 h');
  });
});
