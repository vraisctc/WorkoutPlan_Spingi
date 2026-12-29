import type { GymDB, OutboxEntry } from './db'
import type { SetLog, WorkoutSession } from './types'

/** Minimal slice of the Supabase client the outbox needs (easy to fake in tests). */
export interface SyncClient {
  from(table: string): {
    upsert(row: Record<string, unknown>): PromiseLike<{ error: unknown }>
    delete(): { eq(col: string, v: unknown): PromiseLike<{ error: unknown }> }
  }
}

export const sessionRow = (s: WorkoutSession) => ({
  id: s.id,
  program_id: s.programId,
  day_id: s.dayId,
  day_name: s.dayName,
  started_at: s.startedAt,
  finished_at: s.finishedAt ?? null,
})

export const logRow = (l: SetLog) => ({
  id: l.id,
  session_id: l.sessionId,
  item_id: l.itemId,
  exercise_ref: l.exerciseRef,
  set_no: l.setNo,
  reps: l.reps,
  weight: l.weight,
  unit: l.unit,
  done_at: l.doneAt,
})

export async function enqueue(db: GymDB, entry: OutboxEntry) {
  await db.outbox.add(entry)
}

let flushing: Promise<number> | null = null

/**
 * Push queued writes in order. Rows carry device-generated ids, so a retry after a
 * dropped connection just upserts the same row again. Stops at the first failure.
 */
export function flushOutbox(db: GymDB, client: SyncClient): Promise<number> {
  flushing ??= (async () => {
    let sent = 0
    try {
      for (;;) {
        const next = await db.outbox.orderBy('seq').first()
        if (!next) break
        const t = client.from(next.table)
        const { error } =
          next.op === 'upsert' ? await t.upsert(next.row) : await t.delete().eq('id', next.row.id)
        if (error) break
        await db.outbox.delete(next.seq!)
        sent++
      }
    } finally {
      flushing = null
    }
    return sent
  })()
  return flushing
}
