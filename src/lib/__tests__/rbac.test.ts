import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessOrganization,
  canAccessRoute,
  canAccessTicket,
  sanitizeTicketHoursForRole,
  type AccessProfile,
} from '../rbac.ts';

const METALPREN_PE = 'org-metalpren-pe';
const METALPREN_CL = 'org-metalpren-cl';
const NGR = 'org-ngr';

const admin: AccessProfile = {
  id: 'u-admin',
  role: 'admin',
  organizationId: null,
  assignedOrgIds: [METALPREN_PE, METALPREN_CL, NGR],
  modules: ['CO', 'FI', 'MM', 'SD'],
};

const dispatcher: AccessProfile = {
  id: 'u-disp',
  role: 'dispatcher',
  organizationId: null,
  assignedOrgIds: [METALPREN_PE, METALPREN_CL, NGR],
  modules: ['CO', 'FI', 'MM', 'SD'],
};

const consultant: AccessProfile = {
  id: 'u-cons',
  role: 'consultant',
  organizationId: null,
  assignedOrgIds: [METALPREN_PE],
  modules: ['CO', 'FI'],
};

const client: AccessProfile = {
  id: 'u-client',
  role: 'client',
  organizationId: METALPREN_PE,
  assignedOrgIds: [METALPREN_PE],
  modules: ['CO'],
};

const tMetalprenPE = { id: 't-142', organization_id: METALPREN_PE, assigned_to: 'u-other' };
const tMetalprenCL = { id: 't-141', organization_id: METALPREN_CL, assigned_to: 'u-other' };
const tNGR = { id: 't-139', organization_id: NGR, assigned_to: 'u-other' };

describe('RBAC ticket & organization isolation', () => {
  it('restricts client strictly to assigned organization (Metalpren PE only, never CL or NGR)', () => {
    const emptyParts = new Set<string>();
    assert.equal(canAccessTicket(client, tMetalprenPE, emptyParts), true);
    assert.equal(canAccessTicket(client, tMetalprenCL, emptyParts), false);
    assert.equal(canAccessTicket(client, tNGR, emptyParts), false);
    assert.equal(canAccessOrganization(client, METALPREN_PE), true);
    assert.equal(canAccessOrganization(client, NGR), false);
  });

  it('restricts consultant strictly to assigned or participating tickets', () => {
    const parts = new Set<string>(['t-142']);
    assert.equal(canAccessTicket(consultant, tMetalprenPE, parts), true);
    assert.equal(canAccessTicket(consultant, tMetalprenCL, parts), false);
    assert.equal(canAccessTicket(consultant, tNGR, parts), false);
    assert.equal(
      canAccessTicket(consultant, { id: 't-999', organization_id: NGR, assigned_to: consultant.id }, new Set()),
      true
    );
  });

  it('grants admin and dispatcher access to all portfolios', () => {
    const emptyParts = new Set<string>();
    assert.equal(canAccessTicket(admin, tNGR, emptyParts), true);
    assert.equal(canAccessTicket(dispatcher, tMetalprenCL, emptyParts), true);
  });
});

describe('RBAC route & hour privacy guards', () => {
  it('restricts navigation routes strictly by role', () => {
    assert.equal(canAccessRoute('client', '/'), true);
    assert.equal(canAccessRoute('client', '/archived'), true);
    assert.equal(canAccessRoute('client', '/reports'), false);
    assert.equal(canAccessRoute('client', '/consultant/hours'), false);
    assert.equal(canAccessRoute('client', '/admin/users'), false);

    assert.equal(canAccessRoute('consultant', '/consultant/hours'), true);
    assert.equal(canAccessRoute('consultant', '/reports'), false);
    assert.equal(canAccessRoute('consultant', '/admin/settings'), false);

    assert.equal(canAccessRoute('dispatcher', '/reports'), true);
    assert.equal(canAccessRoute('dispatcher', '/admin/users'), false);

    assert.equal(canAccessRoute('admin', '/admin/users'), true);
    assert.equal(canAccessRoute('admin', '/setup'), true);
  });

  it('strips sensitive hour fields for consultant and client roles', () => {
    const pendingTicket = {
      estimatedHours: 3,
      billableHours: 4,
      realHours: 3.5,
      approvalStatus: 'pending_review',
    };

    const forConsultant = sanitizeTicketHoursForRole(pendingTicket, 'consultant');
    assert.equal('billableHours' in forConsultant, false);
    assert.equal(forConsultant.realHours, 3.5);

    const forClientPending = sanitizeTicketHoursForRole(pendingTicket, 'client');
    assert.equal('realHours' in forClientPending, false);
    assert.equal('estimatedHours' in forClientPending, false);
    assert.equal(forClientPending.billableHours, 0);

    const forClientApproved = sanitizeTicketHoursForRole(
      { ...pendingTicket, approvalStatus: 'approved' },
      'client'
    );
    assert.equal(forClientApproved.billableHours, 4);

    const forAdmin = sanitizeTicketHoursForRole(pendingTicket, 'admin');
    assert.equal(forAdmin.billableHours, 4);
    assert.equal(forAdmin.realHours, 3.5);
  });
});
