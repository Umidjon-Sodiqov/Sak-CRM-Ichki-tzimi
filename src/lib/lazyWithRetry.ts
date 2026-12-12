import React, { lazy, type ComponentType } from 'react'

type ModuleImporter<T extends ComponentType<any>> = () => Promise<{ default: T }>

const CHUNK_RELOAD_KEY_PREFIX = 'sak_chunk_reload_'
const CHUNK_RELOAD_COOLDOWN_MS = 15_000

const routePrefetchers = new Map<string, () => Promise<unknown>>()
const prefetchedPaths = new Set<string>()

export function isChunkLoadError(error: unknown): boolean {
  const msg = String((error as any)?.message || error || '').toLowerCase()
  return (
    msg.includes('failed to fetch dynamically imported module') ||
    msg.includes('importing a module script failed') ||
    msg.includes('error loading dynamically imported module') ||
    msg.includes('loading chunk') ||
    msg.includes('chunkloaderror') ||
    msg.includes('unable to preload css')
  )
}

function canAttemptChunkReload(chunkKey: string): boolean {
  if (typeof window === 'undefined' || typeof sessionStorage === 'undefined') return false
  try {
    const storageKey = `${CHUNK_RELOAD_KEY_PREFIX}${chunkKey}`
    const lastAttempt = Number(sessionStorage.getItem(storageKey) || '0')
    if (Date.now() - lastAttempt < CHUNK_RELOAD_COOLDOWN_MS) {
      return false
    }
    sessionStorage.setItem(storageKey, String(Date.now()))
    return true
  } catch {
    return false
  }
}

/**
 * Wraps React.lazy with:
 * 1. One fast retry on transient network hiccups.
 * 2. Automatic one-time reload recovery when a new Vercel deployment invalidates old hashed chunks.
 * 3. Clean error propagation to RouteErrorBoundary if recovery fails (no infinite loops, no frozen UI).
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  importer: ModuleImporter<T>,
  chunkKey: string
): React.LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      const mod = await importer()
      try {
        sessionStorage.removeItem(`${CHUNK_RELOAD_KEY_PREFIX}${chunkKey}`)
      } catch {}
      return mod
    } catch (firstError) {
      // Brief single retry for transient network drops
      await new Promise((resolve) => setTimeout(resolve, 250))
      try {
        const mod = await importer()
        try {
          sessionStorage.removeItem(`${CHUNK_RELOAD_KEY_PREFIX}${chunkKey}`)
        } catch {}
        return mod
      } catch (secondError) {
        if (isChunkLoadError(secondError) && canAttemptChunkReload(chunkKey)) {
          window.location.reload()
          // Keep pending briefly while browser triggers navigation reload
          return new Promise<{ default: T }>(() => {})
        }
        throw secondError
      }
    }
  })
}

/**
 * Registers an idempotent dynamic importer for a sidebar route path so hovering/focusing
 * preloads the JS chunk before the user clicks.
 */
export function registerRoutePrefetcher(path: string, importer: () => Promise<unknown>): void {
  routePrefetchers.set(path, importer)
}

/**
 * Prefetches the JS chunk for a given CRM route path once (safe no-op if already loaded or unregistered).
 */
export function prefetchRoute(path: string): void {
  if (prefetchedPaths.has(path)) return
  const loader = routePrefetchers.get(path)
  if (!loader) return
  prefetchedPaths.add(path)
  loader().catch(() => {
    // Allow future retry if prefetch failed transiently
    prefetchedPaths.delete(path)
  })
}
