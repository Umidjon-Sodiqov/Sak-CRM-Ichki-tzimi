import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const unsubSpies: Array<ReturnType<typeof vi.fn>> = []
const subscribedCollections: string[] = []
const snapshotCallbacks: Array<(snap: { docChanges: () => Array<{ type: string }> }) => void> = []

vi.mock('firebase/firestore', () => ({
  collection: (_db: unknown, name: string) => ({ __collection: name }),
  query: (ref: { __collection: string }, ...constraints: unknown[]) => ({
    __collection: ref.__collection,
    constraints,
  }),
  limit: (n: number) => ({ __limit: n }),
  where: (field: string, op: string, val: unknown) => ({ __where: [field, op, val] }),
  onSnapshot: (q: { __collection: string }, cb: any) => {
    subscribedCollections.push(q.__collection)
    snapshotCallbacks.push(cb)
    const unsub = vi.fn()
    unsubSpies.push(unsub)
    return unsub
  },
}))

vi.mock('../lib/firebase', () => ({
  db: {},
}))

const invalidateQueriesSpy = vi.fn()
vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({
    invalidateQueries: invalidateQueriesSpy,
  }),
}))

let mockAuthState: { user: any; profile: any } = { user: null, profile: null }
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => mockAuthState,
}))

let capturedCleanup: (() => void) | undefined
vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react')
  return {
    ...actual,
    useEffect: (effect: () => void | (() => void)) => {
      const cleanup = effect()
      if (typeof cleanup === 'function') {
        capturedCleanup = cleanup
      }
    },
  }
})

import { useRealtimeSync } from './useRealtimeSync'

describe('useRealtimeSync Firestore subscription scoping & cleanup', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    unsubSpies.length = 0
    subscribedCollections.length = 0
    snapshotCallbacks.length = 0
    invalidateQueriesSpy.mockClear()
    capturedCleanup = undefined
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('scopes subscriptions by role (manager only subscribes to clients + services, not admin/finance collections) and cleans up every listener on unmount', () => {
    mockAuthState = {
      user: { uid: 'uid-mgr-1', email: 'rayxona@crm.uz' },
      profile: { id: 'prof-mgr-1', role: 'manager', email: 'rayxona@crm.uz' },
    }

    useRealtimeSync()

    expect(subscribedCollections).toEqual(['clients', 'services'])
    expect(subscribedCollections).not.toContain('approved_devices')
    expect(subscribedCollections).not.toContain('expenses')
    expect(subscribedCollections).not.toContain('manager_payouts')
    expect(unsubSpies).toHaveLength(2)

    // Initial snapshot must NOT trigger invalidation storm
    snapshotCallbacks[0]({ docChanges: () => [{ type: 'added' }] })
    vi.advanceTimersByTime(300)
    expect(invalidateQueriesSpy).not.toHaveBeenCalled()

    // Subsequent change debounces invalidation cleanly
    snapshotCallbacks[0]({ docChanges: () => [{ type: 'modified' }] })
    expect(invalidateQueriesSpy).not.toHaveBeenCalled()
    vi.advanceTimersByTime(160)
    expect(invalidateQueriesSpy).toHaveBeenCalledWith({ queryKey: ['clients'] })

    // Unmount cleans up EVERY Firestore subscription
    expect(capturedCleanup).toBeTypeOf('function')
    capturedCleanup!()
    for (const unsub of unsubSpies) {
      expect(unsub).toHaveBeenCalledTimes(1)
    }
  })

  it('cancels pending debounced invalidations and unsubscribes all 5 admin listeners cleanly on unmount', () => {
    mockAuthState = {
      user: { uid: 'uid-sa-1', email: 'umidjonsodiqov550@gmail.com' },
      profile: { id: 'prof-sa-1', role: 'super_admin', email: 'umidjonsodiqov550@gmail.com' },
    }

    useRealtimeSync()

    expect(subscribedCollections).toEqual([
      'clients',
      'services',
      'expenses',
      'manager_payouts',
      'approved_devices',
    ])
    expect(unsubSpies).toHaveLength(5)

    // Trigger initial + live update, then unmount BEFORE 150ms debounce fires
    snapshotCallbacks[0]({ docChanges: () => [{ type: 'added' }] })
    snapshotCallbacks[0]({ docChanges: () => [{ type: 'modified' }] })

    capturedCleanup!()
    vi.advanceTimersByTime(300)

    // Pending timer was cleared on unmount — zero stale invalidations after leaving!
    expect(invalidateQueriesSpy).not.toHaveBeenCalled()
    for (const unsub of unsubSpies) {
      expect(unsub).toHaveBeenCalledTimes(1)
    }
  })
})
