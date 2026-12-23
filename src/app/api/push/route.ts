import { NextResponse } from 'next/server';

const subscriptions = new Map<string, unknown>();

export async function GET() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || null;
  return NextResponse.json({
    configured: Boolean(publicKey && process.env.VAPID_PRIVATE_KEY),
    mode: publicKey && process.env.VAPID_PRIVATE_KEY ? 'live' : 'simulated',
    publicKey,
    subscriptionCount: subscriptions.size,
  });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const endpoint =
    typeof body?.subscription?.endpoint === 'string'
      ? body.subscription.endpoint
      : `sim-endpoint-${Date.now()}`;

  subscriptions.set(endpoint, body?.subscription ?? { simulated: true });

  return NextResponse.json({
    ok: true,
    mode:
      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY
        ? 'live'
        : 'simulated',
    endpoint,
    subscriptionCount: subscriptions.size,
  });
}
