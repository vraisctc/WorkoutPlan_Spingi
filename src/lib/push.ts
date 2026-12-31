// Lock-screen timer alerts (Web Push). A locked iPhone doesn't run the app's timer, so the app
// leaves an "alarm" in Supabase (push_alarms) and the server sends the notification when it is due
// (migration 006 + api/push.ts). Needs accounts (Supabase) and, on iPhone, the Home Screen app.
import { currentUserId } from './repo'
import { supabase } from './supabase'

/** Public VAPID key (its private half is the VAPID_PRIVATE_KEY of api/push.ts). */
const VAPID_PUBLIC = 'BDy8mUFd7kYZg7H8_gNEKkG9mFgMVNVRZ0Ih4J_WAfFaLKKkgP8mvMprsfMLV0uma5IEcg60DXvLE7eNuRZGz2U'

/**
 * The server checks for due alarms every 5 s. The alarm is set a moment after the countdown's end,
 * so with the app open (the countdown handled on screen, and the alarm moved or cleared) no
 * notification slips out as well.
 */
const GRACE_MS = 1500

export type PushState = 'unavailable' | 'needs-home-screen' | 'denied' | 'off' | 'on'

const iOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

/** What the alerts switch can offer on this device. `enabled` is the user's saved choice. */
export function pushState(enabled: boolean): PushState {
  if (!supabase) return 'unavailable'
  if (iOS() && !standalone()) return 'needs-home-screen'
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unavailable'
  if (Notification.permission === 'denied') return 'denied'
  return enabled && Notification.permission === 'granted' ? 'on' : 'off'
}

const key = () => {
  const b64 = VAPID_PUBLIC.replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

/** Ask for permission (call from a tap) and register this device. */
export async function enablePush() {
  if (!supabase) throw new Error('Alerts need an account.')
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('denied')
  const reg = await navigator.serviceWorker.ready
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key() }))
  const { endpoint, keys } = sub.toJSON()
  const r = await supabase.rpc('save_push_subscription', { p_endpoint: endpoint, p_p256dh: keys?.p256dh, p_auth: keys?.auth })
  if (r.error) throw new Error(r.error.message)
}

/** Stop alerts on this device. */
export async function disablePush() {
  const reg = await navigator.serviceWorker?.ready
  const sub = await reg?.pushManager.getSubscription()
  if (sub && supabase) await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
  await sub?.unsubscribe()
  await clearAlarm()
}

/** Notify at `endsAt` (epoch ms) unless moved or cleared before. One alarm per user. */
export async function setAlarm(endsAt: number, title: string, body: string) {
  if (!supabase) return
  const me = await currentUserId()
  await supabase
    .from('push_alarms')
    .upsert({ user_id: me, fire_at: new Date(endsAt + GRACE_MS).toISOString(), title: title.slice(0, 120) || 'SPINGI', body: body.slice(0, 240) }, { onConflict: 'user_id' })
}

export async function clearAlarm() {
  if (!supabase) return
  const me = await currentUserId()
  await supabase.from('push_alarms').delete().eq('user_id', me)
}
