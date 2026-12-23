import { NextResponse } from 'next/server';
import { classifyTicketText, tryClassifyWithLaya } from '@/lib/decision-engine';
import type { UserProfile, WorkflowStatus } from '@/lib/types';

const DEMO_STATUSES: WorkflowStatus[] = [
  { id: 's-open', code: 'ABIERTO', label: 'Abierto', color: '#3b82f6', order: 1, isInitial: true, allowedNextCodes: ['EN_DESARROLLO', 'CERRADO'] },
  { id: 's-dev', code: 'EN_DESARROLLO', label: 'En desarrollo', color: '#f59e0b', order: 2, allowedNextCodes: ['PRUEBAS', 'CERRADO'] },
  { id: 's-qa', code: 'PRUEBAS', label: 'Pruebas', color: '#8b5cf6', order: 3, allowedNextCodes: ['PRODUCCION', 'EN_DESARROLLO'] },
  { id: 's-prod', code: 'PRODUCCION', label: 'Producción', color: '#10b981', order: 4, allowedNextCodes: ['CERRADO'] },
  { id: 's-closed', code: 'CERRADO', label: 'Cerrado', color: '#64748b', order: 5, isTerminal: true, allowedNextCodes: [] },
];

const DEMO_CONSULTANTS: UserProfile[] = [
  {
    id: 'c1',
    fullName: 'Ana Torres',
    email: 'ana@empresa.com',
    role: 'CONSULTANT',
    organizationId: 'org-pe',
    modules: ['CO', 'FI'],
    currency: 'PEN',
    hourlyRate: 95,
    timezone: 'America/Lima',
    workStart: '09:00',
    workEnd: '18:00',
    workDays: [1, 2, 3, 4, 5],
    activeTicketCount: 2,
    active: true,
  },
  {
    id: 'c2',
    fullName: 'Diego Salas',
    email: 'diego@empresa.com',
    role: 'CONSULTANT',
    organizationId: 'org-pe',
    modules: ['CO', 'PP'],
    currency: 'PEN',
    hourlyRate: 90,
    timezone: 'America/Lima',
    workStart: '09:00',
    workEnd: '18:00',
    workDays: [1, 2, 3, 4, 5],
    activeTicketCount: 5,
    active: true,
  },
  {
    id: 'c3',
    fullName: 'Carlos Vega',
    email: 'carlos@empresa.com',
    role: 'CONSULTANT',
    organizationId: 'org-cl',
    modules: ['FI', 'SD'],
    currency: 'CLP',
    hourlyRate: 24000,
    timezone: 'America/Santiago',
    workStart: '09:00',
    workEnd: '17:30',
    workDays: [1, 2, 3, 4, 5],
    activeTicketCount: 1,
    active: true,
  },
];

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const text = typeof body?.text === 'string' ? body.text : '';
  const chatHistory = Array.isArray(body?.chatHistory)
    ? body.chatHistory
        .map((m: unknown) => (typeof m === 'string' ? m : (m as { text?: string })?.text ?? ''))
        .filter(Boolean)
        .join('\n')
    : '';
  const transcriptText = typeof body?.transcriptText === 'string' ? body.transcriptText : '';

  const combinedText = [text, chatHistory, transcriptText]
    .filter((part) => part.trim().length > 0)
    .join('\n\n');

  if (!combinedText.trim()) {
    return NextResponse.json(
      { error: 'text, chatHistory, or transcriptText is required' },
      { status: 400 }
    );
  }

  const fallback = classifyTicketText(combinedText, DEMO_CONSULTANTS, DEMO_STATUSES);
  const laya = await tryClassifyWithLaya(combinedText, process.env.LAYA_ENDPOINT);

  return NextResponse.json({
    ...fallback,
    ...(laya ?? {}),
    source: laya ? 'laya' : 'local_rules',
    contextUsed: {
      hasText: Boolean(text.trim()),
      hasChatHistory: Boolean(chatHistory.trim()),
      hasTranscript: Boolean(transcriptText.trim()),
    },
  });
}
