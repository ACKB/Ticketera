'use client';

import { getSupabaseBrowserClient } from './supabase';
import type { DbRole } from './rbac';

export interface ClientUserProfile {
  id: string;
  email: string;
  fullName: string;
  company: string | null;
  jobTitle: string | null;
  displayLabel: string;
  role: DbRole;
  organizationId: string | null;
  assignedOrgIds: string[];
  modules: string[];
  currency: string;
  timezone: string;
  workStartTime?: string;
  workEndTime?: string;
  workDays?: number[];
}

export async function getAccessToken(): Promise<string | null> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data?.session?.access_token ?? null;
}

/**
 * Wrapper de fetch que adjunta automáticamente Authorization: Bearer <jwt>
 * de la sesión activa en Supabase Auth.
 */
export async function authFetch(
  input: RequestInfo | URL,
  init: RequestInit = {}
): Promise<Response> {
  const token = await getAccessToken();
  const headers = new Headers(init.headers ?? undefined);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  return fetch(input, { ...init, headers, cache: init.cache ?? 'no-store' });
}
