import type {
  ClassificationResult,
  SapModule,
  TicketType,
  UserProfile,
  WorkflowStatus,
} from './types';

const MODULE_KEYWORDS: Array<{ module: SapModule; patterns: RegExp[] }> = [
  {
    module: 'CO',
    patterns: [/\bco\b/i, /\bcontrolling\b/i, /\bcost\s*center/i, /\bceco\b/i, /\bprofit\s*center/i, /\border\s*settlement\b/i, /\bkokrs\b/i, /\bkost/i, /\bcentro\s+de\s+costo/i],
  },
  {
    module: 'FI',
    patterns: [/\bfi\b/i, /\bfinance\b/i, /\bfinanzas\b/i, /\bgl\b/i, /\baccounts?\s+payable\b/i, /\baccounts?\s+receivable\b/i, /\bfb60\b/i, /\bfbl[135]n\b/i, /\bcontabilidad\b/i, /\bfactura\b/i],
  },
  {
    module: 'MM',
    patterns: [/\bmm\b/i, /\bpurchase\s+order\b/i, /\bpedido\s+de\s+compra\b/i, /\bme21n\b/i, /\bmigo\b/i, /\bmiro\b/i, /\binventory\b/i, /\binventario\b/i, /\bmaterial\s+master\b/i, /\bcompras\b/i],
  },
  {
    module: 'SD',
    patterns: [/\bsd\b/i, /\bsales\s+order\b/i, /\bva01\b/i, /\bvl01n\b/i, /\bvf01\b/i, /\bbilling\b/i, /\bventas\b/i, /\bdespacho\b/i, /\bpricing\b/i],
  },
  {
    module: 'PP',
    patterns: [/\bpp\b/i, /\bproduction\b/i, /\bproducci[oó]n\b/i, /\bmrp\b/i, /\bbom\b/i, /\bco01\b/i, /\bwork\s+center\b/i],
  },
  {
    module: 'ABAP',
    patterns: [/\babap\b/i, /\bbapi\b/i, /\bbadi\b/i, /\bz[a-z0-9_]{2,}\b/i, /\bdump\b/i, /\bst22\b/i, /\bse38\b/i, /\balv\b/i, /\bsmartform\b/i, /\buser\s*exit\b/i],
  },
  {
    module: 'BASIS',
    patterns: [/\bbasis\b/i, /\btransport\b/i, /\bstms\b/i, /\bsm37\b/i, /\bsm21\b/i, /\bsu01\b/i, /\brole\b/i, /\bpermiso/i, /\bautorizaci[oó]n/i, /\bkernel\b/i],
  },
];

const TYPE_PATTERNS: Array<{ type: TicketType; patterns: RegExp[] }> = [
  {
    type: 'GUIA',
    patterns: [/\bgu[ií]a\b/i, /\bmanual\b/i, /\bc[oó]mo\s+(?:hacer|configurar|crear|sacar|ejecutar)\b/i, /\bhow\s+to\b/i, /\binstructivo\b/i, /\bcapacitaci[oó]n\b/i, /\btutorial\b/i, /\bstep[\s-]by[\s-]step\b/i],
  },
  {
    type: 'REQ',
    patterns: [/\breq\b/i, /\brequerimiento\b/i, /\brequirement\b/i, /\bdesarrollo\b/i, /\bnuevo\s+reporte\b/i, /\bnew\s+feature\b/i, /\bmejora\b/i, /\benhancement\b/i, /\binterfaz\b/i, /\bz\s*report/i],
  },
  {
    type: 'FUNC',
    patterns: [/\bfunc\b/i, /\bfuncional\b/i, /\berror\b/i, /\bbug\b/i, /\bfalla\b/i, /\bincidente\b/i, /\bno\s+(?:permite|funciona|calcula|carga|muestra)\b/i, /\bbloqueo\b/i, /\bsoporte\b/i, /\bsupport\b/i],
  },
];

function detectModule(text: string): SapModule {
  for (const entry of MODULE_KEYWORDS) {
    if (entry.patterns.some((pattern) => pattern.test(text))) {
      return entry.module;
    }
  }
  return 'GENERAL';
}

function detectTicketType(text: string): TicketType {
  for (const entry of TYPE_PATTERNS) {
    if (entry.patterns.some((pattern) => pattern.test(text))) {
      return entry.type;
    }
  }
  return 'FUNC';
}

/**
 * Local SAP rule-based classifier and consultant workload matcher.
 * Returns ALL active consultants for the detected module sorted by lowest activeTicketCount.
 */
export function classifyTicketText(
  text: string,
  consultants: UserProfile[],
  statuses: WorkflowStatus[],
): ClassificationResult {
  const safeText = text ?? '';
  const detectedModule = detectModule(safeText);
  const detectedType = detectTicketType(safeText);

  const matchingConsultants = consultants
    .filter((c) => c.role === 'CONSULTANT' && c.active && c.modules.includes(detectedModule))
    .sort((a, b) => a.activeTicketCount - b.activeTicketCount || a.fullName.localeCompare(b.fullName));

  const fallbackConsultants =
    matchingConsultants.length > 0
      ? matchingConsultants
      : consultants
          .filter((c) => c.role === 'CONSULTANT' && c.active)
          .sort((a, b) => a.activeTicketCount - b.activeTicketCount || a.fullName.localeCompare(b.fullName));

  const orderedStatuses = [...statuses].sort((a, b) => a.order - b.order);
  const initialStatus = orderedStatuses.find((s) => s.isInitial) ?? orderedStatuses[0];
  const suggestedStatusTransitions = initialStatus
    ? orderedStatuses.filter((s) => initialStatus.allowedNextCodes.includes(s.code))
    : [];

  return {
    type: detectedType,
    module: detectedModule,
    confidence: detectedModule === 'GENERAL' ? 0.55 : 0.85,
    source: 'LOCAL_RULE',
    suggestedConsultants: fallbackConsultants,
    suggestedStatusTransitions,
    reasoning: `Matched module ${detectedModule} and type ${detectedType} via local SAP rules.`,
  };
}

/**
 * Attempts to classify ticket text via an external Laya HTTP endpoint.
 * Uses a safe timeout and returns null if offline or unreachable so the caller
 * can fall back cleanly to `classifyTicketText`.
 */
export async function tryClassifyWithLaya(
  text: string,
  endpoint?: string,
  timeoutMs = 2000,
): Promise<Partial<ClassificationResult> | null> {
  if (!endpoint) {
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return null;
    }

    const data = (await response.json()) as Partial<ClassificationResult>;
    return {
      ...data,
      source: 'LAYA',
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
