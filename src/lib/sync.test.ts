import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { GymDB } from './db'
import { enqueue, flushOutbox, type SyncClient } from './sync'

function fakeClient(failAfter = Infinity) {
  const sent: { table: string; op: string; row: unknown }[] = []
  const client: SyncClient = {
    from(table) {
      const ok = () => Promise.resolve({ error: sent.length >= failAfter ? new Error('offline') : null })
      return {
        upsert(row) {
          const r = ok()
          r.then(({ error }) => !error && sent.push({ table, op: 'upsert', row }))
          return r
        },
        delete: () => ({
          eq: (_c, v) => {
            const r = ok()
            r.then(({ error }) => !error && sent.push({ table, op: 'delete', row: v }))
            return r
          },
        }),
      }
    },
  }
  return { client, sent }
}

describe('outbox', () => {
  let db: GymDB
  beforeEach(async () => {
    db = new GymDB('test-' + Math.random())
    await enqueue(db, { table: 'workout_sessions', op: 'upsert', row: { id: 's1' } })
    await enqueue(db, { table: 'set_logs', op: 'upsert', row: { id: 'l1' } })
    await enqueue(db, { table: 'set_logs', op: 'delete', row: { id: 'l0' } })
  })

  it('sends queued writes in order and empties the queue', async () => {
    const { client, sent } = fakeClient()
    expect(await flushOutbox(db, client)).toBe(3)
    expect(sent.map((s) => s.table)).toEqual(['workout_sessions', 'set_logs', 'set_logs'])
    expect(await db.outbox.count()).toBe(0)
  })

  it('stops at the first failure and keeps the rest for later', async () => {
    const { client } = fakeClient(1)
    expect(await flushOutbox(db, client)).toBe(1)
    expect(await db.outbox.count()).toBe(2)
    const { client: online } = fakeClient()
    expect(await flushOutbox(db, online)).toBe(2)
  })
})
