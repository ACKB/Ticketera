export type CurrencyCode = 'PEN' | 'CLP' | 'USD' | 'EUR';

export type TicketType = 'REQ' | 'FUNC' | 'GUIA';

export type UserRole = 'ADMIN' | 'CLIENT_ADMIN' | 'CONSULTANT' | 'CLIENT_USER';

export type SapModule = 'CO' | 'FI' | 'MM' | 'SD' | 'PP' | 'ABAP' | 'BASIS' | 'GENERAL';

export interface AppSettings {
  id: string;
  brandName: string;
  defaultCurrency: CurrencyCode;
  defaultTimezone: string;
  workStart: string; // HH:mm
  workEnd: string;   // HH:mm
  workDays: number[]; // 0=Sun .. 6=Sat
  layaEndpoint?: string;
  updatedAt: string;
}

export interface WorkflowStatus {
  id: string;
  code: string;
  label: string;
  color: string;
  order: number;
  isInitial?: boolean;
  isTerminal?: boolean;
  allowedNextCodes: string[];
}

export interface Organization {
  id: string;
  name: string;
  countryCode: string; // e.g. 'PE', 'CL'
  timezone: string;    // IANA timezone, e.g. 'America/Lima'
  currency: CurrencyCode;
  hourlyRate: number;
  active: boolean;
  createdAt: string;
}

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  organizationId: string;
  timezone: string; // IANA timezone
  modules: SapModule[];
  hourlyRate: number;
  currency: CurrencyCode;
  activeTicketCount: number;
  workStart?: string;
  workEnd?: string;
  workDays?: number[];
  active: boolean;
}

export type ApprovalStatus = 'pending_review' | 'approved' | 'adjusted';

export type WorkType =
  | 'analysis'
  | 'development'
  | 'testing'
  | 'meeting'
  | 'support'
  | 'documentation';

export interface Ticket {
  id: string;
  code: string;
  organizationId: string;
  requesterId: string;
  assigneeId?: string;
  title: string;
  description: string;
  type: TicketType;
  module: SapModule;
  statusCode: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  estimatedHours?: number;
  hoursActual?: number;
  hoursBillable?: number;
  approvalStatus?: ApprovalStatus;
  loggedHours: number;
  createdAt: string;
  updatedAt: string;
}

export interface TicketMessage {
  id: string;
  ticketId: string;
  authorId: string;
  body: string;
  isInternal: boolean;
  createdAt: string;
}

export interface AvailabilitySlot {
  id: string;
  pollId: string;
  userId: string;
  startUtc: string; // ISO-8601 UTC
  endUtc: string;   // ISO-8601 UTC
}

export interface MeetingPoll {
  id: string;
  ticketId: string;
  title: string;
  durationMinutes: number;
  participantIds: string[];
  slots: AvailabilitySlot[];
  selectedStartUtc?: string;
  selectedEndUtc?: string;
  status: 'OPEN' | 'SCHEDULED' | 'CANCELLED';
  createdAt: string;
}

export interface TimeEntry {
  id: string;
  ticketId: string;
  consultantId: string;
  source: 'MANUAL' | 'MEETING';
  workType?: WorkType;
  workDate?: string; // YYYY-MM-DD
  rawMinutes: number;
  roundedHours: number;
  estimatedHours?: number;
  hoursActual?: number;
  hoursBillable?: number;
  approvalStatus?: ApprovalStatus;
  hourlyRate: number;
  currency: CurrencyCode;
  totalCost: number;
  notes?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  adjustmentReason?: string;
  loggedAt: string;
}

/**
 * Vista segura para el consultor (/consultant/hours):
 * NUNCA expone hoursBillable, tarifas del cliente ni ganancia neta.
 */
export interface ConsultantTicketSummary {
  id: string;
  code: string;
  title: string;
  org: string;
  module: SapModule;
  statusLabel: string;
  estimatedHours: number;
  hoursActualReported: number;
}

export interface ConsultantTimeEntryView {
  id: string;
  ticketId: string;
  ticketCode: string;
  ticketTitle: string;
  consultantId: string;
  workDate: string; // YYYY-MM-DD
  workType: WorkType;
  hoursActual: number;
  approvalStatus: ApprovalStatus;
  notes?: string;
  createdAt: string;
}

/**
 * Vista completa para admin / dispatcher (/tickets/[id] y /reports).
 */
export interface ManagerTicketHoursRecord {
  id: string;
  code: string;
  org: string;
  title: string;
  module: SapModule;
  consultantId: string;
  consultantName: string;
  currency: CurrencyCode;
  clientRate: number;
  consultantRate: number;
  estimatedHours: number;
  hoursActual: number;
  hoursBillable: number;
  approvalStatus: ApprovalStatus;
  adjustmentReason?: string;
  entries: Array<{
    id: string;
    workDate: string;
    workType: WorkType;
    hoursActual: number;
    hoursBillable: number;
    approvalStatus: ApprovalStatus;
    notes?: string;
    adjustmentReason?: string;
  }>;
}

export interface ClassificationResult {
  type: TicketType;
  module: SapModule;
  confidence: number;
  source: 'LAYA' | 'LOCAL_RULE';
  suggestedConsultants: UserProfile[];
  suggestedStatusTransitions: WorkflowStatus[];
  reasoning: string;
}
