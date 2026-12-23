import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { classifyTicketText, tryClassifyWithLaya } from '../decision-engine.ts';
import type { UserProfile, WorkflowStatus } from '../types.ts';

const MOCK_STATUSES: WorkflowStatus[] = [
  {
    id: 'st-new',
    code: 'NEW',
    label: 'New',
    color: '#3b82f6',
    order: 1,
    isInitial: true,
    allowedNextCodes: ['TRIAGED', 'IN_PROGRESS'],
  },
  {
    id: 'st-triaged',
    code: 'TRIAGED',
    label: 'Triaged',
    color: '#8b5cf6',
    order: 2,
    allowedNextCodes: ['IN_PROGRESS'],
  },
  {
    id: 'st-progress',
    code: 'IN_PROGRESS',
    label: 'In Progress',
    color: '#f59e0b',
    order: 3,
    allowedNextCodes: ['RESOLVED'],
  },
  {
    id: 'st-resolved',
    code: 'RESOLVED',
    label: 'Resolved',
    color: '#10b981',
    order: 4,
    isTerminal: true,
    allowedNextCodes: [],
  },
];

const MOCK_CONSULTANTS: UserProfile[] = [
  {
    id: 'c-1',
    email: 'ana@ticketera.local',
    fullName: 'Ana CO Senior',
    role: 'CONSULTANT',
    organizationId: 'org-1',
    timezone: 'America/Lima',
    modules: ['CO', 'FI'],
    hourlyRate: 120,
    currency: 'USD',
    activeTicketCount: 5,
    active: true,
  },
  {
    id: 'c-2',
    email: 'bruno@ticketera.local',
    fullName: 'Bruno CO Light',
    role: 'CONSULTANT',
    organizationId: 'org-1',
    timezone: 'America/Santiago',
    modules: ['CO'],
    hourlyRate: 110,
    currency: 'USD',
    activeTicketCount: 2,
    active: true,
  },
  {
    id: 'c-3',
    email: 'carla@ticketera.local',
    fullName: 'Carla MM',
    role: 'CONSULTANT',
    organizationId: 'org-1',
    timezone: 'America/Lima',
    modules: ['MM'],
    hourlyRate: 100,
    currency: 'USD',
    activeTicketCount: 1,
    active: true,
  },
];

describe('classifyTicketText', () => {
  it('detects CO module and sorts all CO consultants by lowest active workload', () => {
    const result = classifyTicketText(
      'Error en centro de costo CECO durante liquidación CO',
      MOCK_CONSULTANTS,
      MOCK_STATUSES,
    );

    assert.equal(result.module, 'CO');
    assert.equal(result.type, 'FUNC');
    assert.equal(result.source, 'LOCAL_RULE');
    assert.equal(result.suggestedConsultants.length, 2);
    assert.equal(result.suggestedConsultants[0].id, 'c-2');
    assert.equal(result.suggestedConsultants[1].id, 'c-1');
    assert.deepEqual(
      result.suggestedStatusTransitions.map((s) => s.code),
      ['TRIAGED', 'IN_PROGRESS'],
    );
  });

  it('classifies REQ and GUIA ticket types accurately', () => {
    const reqResult = classifyTicketText(
      'Nuevo requerimiento para reporte Z en ABAP',
      MOCK_CONSULTANTS,
      MOCK_STATUSES,
    );
    assert.equal(reqResult.type, 'REQ');
    assert.equal(reqResult.module, 'ABAP');

    const guiaResult = classifyTicketText(
      'Guía paso a paso: cómo crear un pedido de compra ME21N',
      MOCK_CONSULTANTS,
      MOCK_STATUSES,
    );
    assert.equal(guiaResult.type, 'GUIA');
    assert.equal(guiaResult.module, 'MM');
  });
});

describe('tryClassifyWithLaya', () => {
  it('returns null cleanly when endpoint is omitted', async () => {
    const result = await tryClassifyWithLaya('Test text');
    assert.equal(result, null);
  });
});
