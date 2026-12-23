import { NextResponse } from 'next/server';
import { classifyTicketText, tryClassifyWithLaya } from '@/lib/decision-engine';
import { getSupabaseServerClient } from '@/lib/supabase';
import type { SapModule, UserProfile, WorkflowStatus } from '@/lib/types';

const DEMO_STATUSES: WorkflowStatus[] = [
  { id: 's-open', code: 'OPEN', label: 'Abierto', color: '#3b82f6', order: 1, isInitial: true, allowedNextCodes: ['DEV', 'CLOSED'] },
  { id: 's-dev', code: 'DEV', label: 'En desarrollo', color: '#f59e0b', order: 2, allowedNextCodes: ['TEST', 'CLOSED'] },
  { id: 's-qa', code: 'TEST', label: 'Pruebas', color: '#8b5cf6', order: 3, allowedNextCodes: ['PROD', 'DEV'] },
  { id: 's-prod', code: 'PROD', label: 'Producción', color: '#10b981', order: 4, allowedNextCodes: ['CLOSED'] },
  { id: 's-closed', code: 'CLOSED', label: 'Cerrado', color: '#64748b', order: 5, isTerminal: true, allowedNextCodes: [] },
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

async function loadSupabaseFixtures(): Promise<{
  statuses: WorkflowStatus[];
  consultants: UserProfile[];
  dataSource: 'supabase' | 'fallback';
}> {
  const supabase = getSupabaseServerClient();
  if (!supabase) {
    return { statuses: DEMO_STATUSES, consultants: DEMO_CONSULTANTS, dataSource: 'fallback' };
  }

  const [{ data: statusRows }, { data: userRows }] = await Promise.all([
    supabase
      .from('workflow_statuses')
      .select('id, code, label, color, sort_order, is_default, is_closed')
      .order('sort_order', { ascending: true }),
    supabase
      .from('users')
      .select('id, email, full_name, role, organization_id, timezone, modules, hourly_rate, currency, is_active')
      .eq('role', 'consultant')
      .eq('is_active', true),
  ]);

  const statuses: WorkflowStatus[] =
    statusRows && statusRows.length > 0
      ? statusRows.map((s) => ({
          id: String(s.id),
          code: String(s.code),
          label: String(s.label),
          color: String(s.color ?? '#64748b'),
          order: Number(s.sort_order ?? 0),
          isInitial: Boolean(s.is_default),
          isTerminal: Boolean(s.is_closed),
          allowedNextCodes: [],
        }))
      : DEMO_STATUSES;

  const consultants: UserProfile[] =
    userRows && userRows.length > 0
      ? userRows.map((u) => ({
          id: String(u.id),
          email: String(u.email),
          fullName: String(u.full_name),
          role: 'CONSULTANT',
          organizationId: String(u.organization_id ?? ''),
          timezone: String(u.timezone ?? 'America/Lima'),
          modules: (Array.isArray(u.modules) ? u.modules : []) as SapModule[],
          hourlyRate: Number(u.hourly_rate ?? 0),
          currency: (u.currency ?? 'USD') as UserProfile['currency'],
          activeTicketCount: 0,
          active: Boolean(u.is_active),
        }))
      : DEMO_CONSULTANTS;

  return {
    statuses,
    consultants,
    dataSource: statusRows && statusRows.length > 0 ? 'supabase' : 'fallback',
  };
}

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

  const { statuses, consultants, dataSource } = await loadSupabaseFixtures();
  const fallback = classifyTicketText(combinedText, consultants, statuses);
  const laya = await tryClassifyWithLaya(combinedText, process.env.LAYA_ENDPOINT);

  return NextResponse.json({
    ...fallback,
    ...(laya ?? {}),
    source: laya ? 'laya' : 'local_rules',
    dataSource,
    contextUsed: {
      hasText: Boolean(text.trim()),
      hasChatHistory: Boolean(chatHistory.trim()),
      hasTranscript: Boolean(transcriptText.trim()),
    },
  });
}
