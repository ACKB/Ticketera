export type DbRole = 'admin' | 'dispatcher' | 'consultant' | 'client';

export interface AccessProfile {
  id: string;
  role: DbRole;
  organizationId: string | null;
  assignedOrgIds: string[];
  modules: string[];
}

export interface TicketAccessRow {
  id: string;
  organization_id: string | null;
  assigned_to: string | null;
}

/**
 * Determina si un usuario autenticado puede ver o interactuar con un ticket.
 * - admin / dispatcher: acceso a todos los tickets.
 * - consultant: solo tickets asignados a él o donde figura en ticket_participants.
 * - client: solo tickets pertenecientes a su(s) organización(es) asignada(s).
 */
export function canAccessTicket(
  user: AccessProfile,
  ticket: TicketAccessRow,
  participantTicketIds: ReadonlySet<string>
): boolean {
  if (user.role === 'admin' || user.role === 'dispatcher') {
    return true;
  }

  if (user.role === 'consultant') {
    return (
      ticket.assigned_to === user.id || participantTicketIds.has(ticket.id)
    );
  }

  if (!ticket.organization_id) return false;
  return user.assignedOrgIds.includes(ticket.organization_id);
}

/**
 * Determina si un usuario puede ver/filtrar una organización en selectores y listados.
 */
export function canAccessOrganization(
  user: AccessProfile,
  organizationId: string
): boolean {
  if (user.role === 'admin' || user.role === 'dispatcher') {
    return true;
  }
  return user.assignedOrgIds.includes(organizationId);
}

export function isManagerRole(role: DbRole): boolean {
  return role === 'admin' || role === 'dispatcher';
}

export function isAdminRole(role: DbRole): boolean {
  return role === 'admin';
}

export function canAccessRoute(role: DbRole, href: string): boolean {
  if (role === 'admin') return true;
  if (role === 'dispatcher') {
    return href === '/' || href === '/archived' || href === '/reports' || href.startsWith('/tickets/');
  }
  if (role === 'consultant') {
    return (
      href === '/' ||
      href === '/archived' ||
      href === '/consultant/hours' ||
      href.startsWith('/tickets/')
    );
  }
  // client
  return href === '/' || href === '/archived' || href.startsWith('/tickets/');
}

/**
 * Aplica privacidad de horas según el rol del usuario:
 * - consultant: NUNCA recibe billableHours / hours_billable.
 * - client: solo recibe billableHours aprobadas/ajustadas; nunca recibe realHours / estimatedHours.
 * - admin / dispatcher: recibe todos los valores.
 */
export function sanitizeTicketHoursForRole<
  T extends {
    estimatedHours?: number;
    billableHours?: number;
    realHours?: number;
    approvalStatus?: string;
  }
>(ticket: T, role: DbRole): T {
  if (role === 'admin' || role === 'dispatcher') {
    return ticket;
  }

  if (role === 'consultant') {
    const copy = { ...ticket };
    delete copy.billableHours;
    return copy;
  }

  // client: solo horas facturables aprobadas/ajustadas; ocultar horas reales internas
  const isApprovedForClient =
    ticket.approvalStatus === 'approved' || ticket.approvalStatus === 'adjusted';
  const copy = {
    ...ticket,
    billableHours: isApprovedForClient ? ticket.billableHours ?? 0 : 0,
  };
  delete copy.realHours;
  delete copy.estimatedHours;
  return copy;
}
