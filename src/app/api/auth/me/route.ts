import { NextResponse } from 'next/server';
import { getAuthenticatedUser, unauthorizedResponse } from '@/lib/auth-server';

export async function GET(req: Request) {
  const user = await getAuthenticatedUser(req);
  if (!user) return unauthorizedResponse();

  return NextResponse.json({ ok: true, user });
}
