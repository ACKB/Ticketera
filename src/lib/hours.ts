import type {
  ApprovalStatus,
  ConsultantTimeEntryView,
  CurrencyCode,
  WorkType,
} from './types';

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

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
  return round2(realHours * hourlyRate);
}

export interface MarginCalculationInput {
  estimatedHours: number;
  hoursActual: number;
  hoursBillable: number;
  /** Tarifa cobrada al cliente por hora (opcional) */
  clientRate?: number;
  /** Tarifa pagada al consultor por hora (opcional) */
  consultantRate?: number;
  currency?: CurrencyCode;
}

export interface TicketMarginSummary {
  estimatedHours: number;
  hoursActual: number;
  hoursBillable: number;
  /** Ganancia neta en horas = hoursBillable - hoursActual */
  netMarginHours: number;
  /** Diferencia de facturadas vs estimadas iniciales */
  billableVsEstimatedHours: number;
  /** Sobrecosto real vs estimadas (> 0 significa que el consultor superó lo estimado) */
  actualOverrunHours: number;
  /** Porcentaje de margen en horas respecto a hoursBillable (null si hoursBillable <= 0) */
  marginPercent: number | null;
  /** True si se factura menos de lo trabajado (netMarginHours < 0) */
  isLoss: boolean;
  /** True si las horas reales superaron la estimación inicial */
  isOverEstimate: boolean;
  /**
   * True cuando la ganancia cae respecto a lo estimado inicial:
   * - netMarginHours < 0 (pérdida directa)
   * - o hoursActual > estimatedHours (consumo real mayor al estimado)
   * - o hoursBillable < estimatedHours (se factura menos que lo estimado)
   * - o (con tarifas) netMarginAmount < estimatedMarginAmount
   */
  isMarginReduced: boolean;
  status: 'healthy' | 'warning' | 'loss';
  clientRevenue?: number;
  consultantCost?: number;
  netMarginAmount?: number;
  estimatedMarginAmount?: number;
  estimatedMarginDeltaAmount?: number;
  currency?: CurrencyCode;
}

/**
 * Calcula la ganancia neta de un ticket a partir del modelo de 3 valores:
 * - estimatedHours: estimadas inicialmente
 * - hoursActual: reales reportadas por el consultor
 * - hoursBillable: facturadas al cliente
 *
 * Ganancia neta en horas = hoursBillable - hoursActual.
 * Si se proveen clientRate y consultantRate, calcula además el margen monetario
 * y su variación frente al margen estimado inicial.
 */
export function calculateTicketMargin(
  input: MarginCalculationInput
): TicketMarginSummary {
  const estimatedHours = Math.max(0, Number.isFinite(input.estimatedHours) ? round2(input.estimatedHours) : 0);
  const hoursActual = Math.max(0, Number.isFinite(input.hoursActual) ? round2(input.hoursActual) : 0);
  const hoursBillable = Math.max(0, Number.isFinite(input.hoursBillable) ? round2(input.hoursBillable) : 0);

  const netMarginHours = round2(hoursBillable - hoursActual);
  const billableVsEstimatedHours = round2(hoursBillable - estimatedHours);
  const actualOverrunHours = round2(hoursActual - estimatedHours);
  const marginPercent =
    hoursBillable > 0 ? round2((netMarginHours / hoursBillable) * 100) : null;

  const isLoss = netMarginHours < 0;
  const isOverEstimate = estimatedHours > 0 && hoursActual > estimatedHours;
  const isUnderBilled = estimatedHours > 0 && hoursBillable < estimatedHours;

  const hasRates =
    input.clientRate !== undefined &&
    input.consultantRate !== undefined &&
    Number.isFinite(input.clientRate) &&
    Number.isFinite(input.consultantRate);

  let clientRevenue: number | undefined;
  let consultantCost: number | undefined;
  let netMarginAmount: number | undefined;
  let estimatedMarginAmount: number | undefined;
  let estimatedMarginDeltaAmount: number | undefined;
  let isMonetaryMarginReduced = false;

  if (hasRates) {
    const clientRate = Math.max(0, input.clientRate as number);
    const consultantRate = Math.max(0, input.consultantRate as number);
    clientRevenue = round2(hoursBillable * clientRate);
    consultantCost = round2(hoursActual * consultantRate);
    netMarginAmount = round2(clientRevenue - consultantCost);
    estimatedMarginAmount = round2(estimatedHours * (clientRate - consultantRate));
    estimatedMarginDeltaAmount = round2(netMarginAmount - estimatedMarginAmount);
    isMonetaryMarginReduced = estimatedMarginDeltaAmount < 0;
  }

  const isMarginReduced =
    isLoss || isOverEstimate || isUnderBilled || isMonetaryMarginReduced;

  const status: TicketMarginSummary['status'] =
    isLoss || (netMarginAmount !== undefined && netMarginAmount < 0)
      ? 'loss'
      : isMarginReduced
      ? 'warning'
      : 'healthy';

  return {
    estimatedHours,
    hoursActual,
    hoursBillable,
    netMarginHours,
    billableVsEstimatedHours,
    actualOverrunHours,
    marginPercent,
    isLoss,
    isOverEstimate,
    isMarginReduced,
    status,
    ...(hasRates
      ? {
          clientRevenue,
          consultantCost,
          netMarginAmount,
          estimatedMarginAmount,
          estimatedMarginDeltaAmount,
          currency: input.currency ?? 'USD',
        }
      : {}),
  };
}

/**
 * Sanitiza un registro de horas para vista de consultor:
 * garantiza en tiempo de ejecución que no se filtren hours_billable,
 * tarifas del cliente ni campos de margen neto.
 */
export function sanitizeTimeEntryForConsultant(raw: {
  id: string;
  ticketId: string;
  ticketCode: string;
  ticketTitle: string;
  consultantId: string;
  workDate: string;
  workType: WorkType;
  hoursActual: number;
  approvalStatus: ApprovalStatus;
  notes?: string;
  createdAt: string;
}): ConsultantTimeEntryView {
  return {
    id: raw.id,
    ticketId: raw.ticketId,
    ticketCode: raw.ticketCode,
    ticketTitle: raw.ticketTitle,
    consultantId: raw.consultantId,
    workDate: raw.workDate,
    workType: raw.workType,
    hoursActual: round2(Math.max(0, raw.hoursActual)),
    approvalStatus: raw.approvalStatus,
    ...(raw.notes !== undefined ? { notes: raw.notes } : {}),
    createdAt: raw.createdAt,
  };
}

export const APPROVAL_STATUS_META: Record<
  ApprovalStatus,
  { label: string; badgeClass: string }
> = {
  pending_review: {
    label: 'Pendiente',
    badgeClass:
      'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  },
  approved: {
    label: 'Aprobado',
    badgeClass:
      'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  },
  adjusted: {
    label: 'Ajustado',
    badgeClass:
      'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
  },
};

export const WORK_TYPE_LABELS: Record<WorkType, string> = {
  analysis: 'Análisis',
  development: 'Desarrollo / Config',
  testing: 'Pruebas QA',
  meeting: 'Reunión',
  support: 'Soporte funcional',
  documentation: 'Documentación / Guía',
};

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

/**
 * Formats signed decimal hours (e.g., +1.5 h, -0.5 h, 0.0 h).
 */
export function formatSignedHours(hours: number): string {
  const safeHours = Number.isFinite(hours) ? hours : 0;
  const sign = safeHours > 0 ? '+' : '';
  return `${sign}${safeHours.toFixed(1)} h`;
}
