// Push sender for lock-screen timer alerts (Vercel function: POST /api/push).
// Supabase's dispatch_push_alarms() (migration 006, run every 5 s by pg_cron) posts the alarms that
// are due, with each user's devices; this sends them as Web Push notifications.
//
// Environment (Vercel -> Settings -> Environment Variables):
//   VAPID_PRIVATE_KEY  private half of the key pair whose public half is VAPID_PUBLIC below
//   PUSH_SECRET        shared with Supabase (supabase/push-setup.sql); requests without it are refused
//   VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY  already set for the app; used to drop dead devices
import webpush from 'web-push'

/** Public VAPID key. Same value as in src/lib/push.ts. */
const VAPID_PUBLIC = 'BDy8mUFd7kYZg7H8_gNEKkG9mFgMVNVRZ0Ih4J_WAfFaLKKkgP8mvMprsfMLV0uma5IEcg60DXvLE7eNuRZGz2U'
const SUBJECT = 'https://spingi-workout.vercel.app'

type Message = { endpoint: string; p256dh: string; auth: string; title: string; body: string }

export async function POST(request: Request): Promise<Response> {
  const secret = process.env.PUSH_SECRET
  const privateKey = process.env.VAPID_PRIVATE_KEY
  if (!secret || !privateKey) return new Response('push is not configured', { status: 503 })
  if (request.headers.get('x-push-secret') !== secret) return new Response('forbidden', { status: 403 })

  const { messages } = (await request.json().catch(() => ({}))) as { messages?: Message[] }
  if (!Array.isArray(messages)) return new Response('bad request', { status: 400 })

  webpush.setVapidDetails(SUBJECT, VAPID_PUBLIC, privateKey)
  const gone: string[] = []
  const results = await Promise.allSettled(
    messages.slice(0, 500).map((m) =>
      webpush
        .sendNotification(
          { endpoint: m.endpoint, keys: { p256dh: m.p256dh, auth: m.auth } },
          JSON.stringify({ title: m.title, body: m.body }),
          // A rest alert is worthless a minute late.
          { TTL: 60, urgency: 'high' },
        )
        .catch((e: { statusCode?: number }) => {
          // The device unsubscribed or the app was removed: forget it.
          if (e.statusCode === 404 || e.statusCode === 410) gone.push(m.endpoint)
          throw e
        }),
    ),
  )
  if (gone.length) await dropDevices(secret, gone)
  const sent = results.filter((r) => r.status === 'fulfilled').length
  return Response.json({ sent, failed: results.length - sent, dropped: gone.length })
}

async function dropDevices(secret: string, endpoints: string[]) {
  const url = process.env.VITE_SUPABASE_URL
  const key = process.env.VITE_SUPABASE_ANON_KEY
  if (!url || !key) return
  await fetch(`${url}/rest/v1/rpc/drop_push_subscriptions`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_secret: secret, p_endpoints: endpoints }),
  }).catch(() => {})
}
