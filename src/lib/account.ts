// Deleting an account (cloud) or erasing this device's data (on-device mode).
import { db } from './db'
import { disablePush } from './push'
import { currentUserId } from './repo'
import { supabase } from './supabase'

/** localStorage keys that outlive an account: the app language. */
const KEEP = ['lang']

/** Remove every file in `<bucket>/<me>/`. */
async function removeFolder(bucket: string, me: string) {
  const store = supabase!.storage.from(bucket)
  for (let round = 0; round < 50; round++) {
    const { data, error } = await store.list(me, { limit: 100 })
    if (error) throw new Error(error.message)
    if (!data?.length) return
    const gone = await store.remove(data.map((f) => `${me}/${f.name}`))
    if (gone.error) throw new Error(gone.error.message)
    if (!gone.data?.length || data.length < 100) return
  }
}

/** Forget everything on this device: the local database and the app's settings. */
export async function wipeDevice() {
  db.close()
  await db.delete()
  const keep = KEEP.map((k) => [k, localStorage.getItem(k)] as const)
  localStorage.clear()
  for (const [k, v] of keep) if (v != null) localStorage.setItem(k, v)
}

/**
 * Delete the signed-in account for good: files, then the account (the database removes the
 * rest, 007_delete_account.sql), then this device's copy. On-device mode: just the local data.
 */
export async function deleteAccount() {
  if (supabase) {
    const me = await currentUserId()
    await disablePush().catch(() => {})
    await removeFolder('avatars', me)
    await removeFolder('exercise-videos', me)
    const r = await supabase.rpc('delete_my_account')
    if (r.error) throw new Error(r.error.message)
    // The server session is gone with the user: only clear the local one.
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
  }
  await wipeDevice()
}
