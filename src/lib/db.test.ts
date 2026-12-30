import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { describe, expect, it } from 'vitest'
import { GymDB } from './db'

describe('local store upgrade v1 → v2', () => {
  it('splits a 3-day program into 3 workouts and remaps sessions', async () => {
    const name = 'upgrade-' + Math.random()
    const v1 = new Dexie(name)
    v1.version(1).stores({
      programs: 'id, updatedAt',
      customExercises: 'id',
      sessions: 'id, startedAt',
      logs: 'id, sessionId, exerciseRef, doneAt, [exerciseRef+doneAt]',
      outbox: '++seq',
      active: 'key',
      videos: 'id',
    })
    const item = { id: 'i', kind: 'exercise', exerciseRef: 'squat', sets: 3, reps: '5', restSec: 120 }
    await v1.table('programs').put({
      id: 'p1',
      ownerId: 'local',
      title: 'PPL',
      description: '',
      updatedAt: '2026-01-01',
      days: [
        { id: 'd1', name: 'Push', weekdays: [1], items: [item] },
        { id: 'd2', name: 'Pull', weekdays: [3], items: [] },
        { id: 'd3', name: 'Legs', weekdays: [5], items: [item, item] },
      ],
    })
    await v1.table('sessions').put({ id: 's1', programId: 'p1', dayId: 'd3', dayName: 'Legs', startedAt: '2026-01-02' })
    v1.close()

    const db = new GymDB(name)
    const workouts = await db.workouts.orderBy('id').toArray()
    expect(workouts.map((w) => [w.id, w.title, w.weekdays, w.items.length])).toEqual([
      ['p1', 'PPL · Push', [1], 1],
      ['p1-d2', 'PPL · Pull', [3], 0],
      ['p1-d3', 'PPL · Legs', [5], 2],
    ])
    expect(await db.sessions.get('s1')).toMatchObject({ workoutId: 'p1-d3', title: 'Legs' })
    db.close()
  })
})
