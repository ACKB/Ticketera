import type { CurrencyCode } from './types';

/**
 * Rounds meeting duration in minutes to the nearest half-hour (0.5h increment).
 * - <= 0 returns 0
 * - Positive durations round to nearest 0.5h with a minimum of 0.5h
 * Examples:
 * - 60  -> 1.0
 * - 75  -> 1.5
 * - 100 -> 1.5
 * - 10  -> 0.5
 * - 0   -> 0
 */
export function roundMeetingMinutesToHalfHour(minutes: number): number {
  if (!Number.isFinite(minutes) || minutes <= 0) {
    return 0;
  }
  const rounded = Math.round(minutes / 30) * 0.5;
  return Math.max(0.5, rounded);
}

/**
 * Calculates consultant cost from real billable hours and hourly rate.
 * Rounded to 2 decimal places.
 */
export function calculateConsultantCost(realHours: number, hourlyRate: number): number {
  if (!Number.isFinite(realHours) || !Number.isFinite(hourlyRate) || realHours <= 0 || hourlyRate <= 0) {
    return 0;
  }
  return Math.round(realHours * hourlyRate * 100) / 100;
}

const CURRENCY_LOCALES: Record<CurrencyCode, string> = {
  PEN: 'es-PE',
  CLP: 'es-CL',
  USD: 'en-US',
  EUR: 'es-ES',
};

/**
 * Formats a monetary amount in the given currency using Intl.NumberFormat.
 */
export function formatCurrency(amount: number, currency: CurrencyCode): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const locale = CURRENCY_LOCALES[currency] ?? 'en-US';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: currency === 'CLP' ? 0 : 2,
    maximumFractionDigits: currency === 'CLP' ? 0 : 2,
  }).format(safeAmount);
}

/**
 * Formats a decimal hour value concisely (e.g., 1 -> "1.0 h", 1.5 -> "1.5 h").
 */
export function formatHours(hours: number): string {
  const safeHours = Number.isFinite(hours) ? hours : 0;
  return `${safeHours.toFixed(1)} h`;
}
