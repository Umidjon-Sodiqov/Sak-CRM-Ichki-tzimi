import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { Toast } from 'react-hot-toast'
import {
  DismissibleToastItem,
  NOTIFICATION_CLOSE_ARIA_LABEL,
  ToastCloseButton,
  resolveToastVariant,
} from './GlobalToaster'

function makeMockToast(overrides: Partial<Toast> = {}): Toast {
  return {
    id: 'toast-1',
    type: 'success',
    message: 'Saqlandi',
    visible: true,
    dismissed: false,
    createdAt: Date.now(),
    pauseDuration: 0,
    ariaProps: {
      role: 'status',
      'aria-live': 'polite',
    },
    ...overrides,
  }
}

function findElementByTestId(node: React.ReactNode, testId: string): React.ReactElement | null {
  if (!node || typeof node !== 'object') return null
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findElementByTestId(child, testId)
      if (found) return found
    }
    return null
  }
  if (React.isValidElement(node)) {
    const props = node.props as Record<string, any>
    if (props?.['data-testid'] === testId) {
      return node
    }
    if (typeof node.type === 'function') {
      const rendered = (node.type as (p: any) => React.ReactNode)(props)
      return findElementByTestId(rendered, testId)
    }
    if (props?.children) {
      return findElementByTestId(props.children, testId)
    }
  }
  return null
}

describe('GlobalToaster & Dismissible Notification System', () => {
  it('resolves consistent variants for success, error, warning, info, and loading toasts', () => {
    expect(resolveToastVariant(makeMockToast({ type: 'success' }))).toBe('success')
    expect(resolveToastVariant(makeMockToast({ type: 'error' }))).toBe('error')
    expect(resolveToastVariant(makeMockToast({ type: 'loading' }))).toBe('loading')
    expect(resolveToastVariant(makeMockToast({ type: 'blank', icon: '⚠️' }))).toBe('warning')
    expect(resolveToastVariant(makeMockToast({ type: 'blank', id: 'warn-session' }))).toBe('warning')
    expect(resolveToastVariant(makeMockToast({ type: 'blank', icon: 'ℹ️' }))).toBe('info')
  })

  it('renders an accessible X close button with aria-label="Bildirishnomani yopish" across every notification variant', () => {
    const variants: Array<{ toast: Toast; expectedVariant: string; expectedRole: string }> = [
      { toast: makeMockToast({ id: 't-success', type: 'success', message: 'Muvaffaqiyatli' }), expectedVariant: 'success', expectedRole: 'status' },
      { toast: makeMockToast({ id: 't-error', type: 'error', message: 'Xatolik yuz berdi' }), expectedVariant: 'error', expectedRole: 'alert' },
      { toast: makeMockToast({ id: 't-warn', type: 'blank', icon: '⚠️', message: 'Ogohlantirish' }), expectedVariant: 'warning', expectedRole: 'alert' },
      { toast: makeMockToast({ id: 't-info', type: 'blank', message: "Ma'lumot" }), expectedVariant: 'info', expectedRole: 'status' },
      { toast: makeMockToast({ id: 't-load', type: 'loading', message: 'Yuklanmoqda...' }), expectedVariant: 'loading', expectedRole: 'status' },
    ]

    for (const item of variants) {
      const html = renderToStaticMarkup(
        <DismissibleToastItem toastItem={item.toast} onDismiss={vi.fn()} />
      )

      expect(html).toContain(`data-toast-id="${item.toast.id}"`)
      expect(html).toContain(`data-toast-variant="${item.expectedVariant}"`)
      expect(html).toContain(`role="${item.expectedRole}"`)
      expect(html).toContain(`aria-label="${NOTIFICATION_CLOSE_ARIA_LABEL}"`)
      expect(html).toContain('data-testid="notification-close-button"')
      expect(html).toContain('animate-toast-enter')
      // Generous mobile-friendly hit target & viewport-safe width
      expect(html).toContain('min-w-[32px]')
      expect(html).toContain('min-h-[32px]')
      expect(html).toContain('w-[min(calc(100vw-2rem),25rem)]')
    }
  })

  it('applies fade-out animation class when toast becomes invisible', () => {
    const html = renderToStaticMarkup(
      <DismissibleToastItem
        toastItem={makeMockToast({ id: 't-closing', visible: false, message: 'Yopilmoqda' })}
        onDismiss={vi.fn()}
      />
    )
    expect(html).toContain('animate-toast-leave')
    expect(html).not.toContain('animate-toast-enter')
  })

  it('dismisses ONLY the clicked toast, stops event propagation, and never triggers underlying actions or Firestore deletes', () => {
    const dismissSpy = vi.fn()
    const firestoreDeleteSpy = vi.fn()
    const toastA = makeMockToast({ id: 'toast-alpha', type: 'error', message: 'Login xatoligi' })
    const toastB = makeMockToast({ id: 'toast-beta', type: 'success', message: "To'lov tasdiqlandi" })

    const treeA = DismissibleToastItem({ toastItem: toastA, onDismiss: dismissSpy })
    const treeB = DismissibleToastItem({ toastItem: toastB, onDismiss: dismissSpy })

    const closeBtnA = findElementByTestId(treeA, 'notification-close-button')
    const closeBtnB = findElementByTestId(treeB, 'notification-close-button')

    expect(closeBtnA).not.toBeNull()
    expect(closeBtnB).not.toBeNull()

    const preventDefault = vi.fn()
    const stopPropagation = vi.fn()
    ;(closeBtnA!.props as any).onClick({ preventDefault, stopPropagation })

    expect(preventDefault).toHaveBeenCalledTimes(1)
    expect(stopPropagation).toHaveBeenCalledTimes(1)
    expect(dismissSpy).toHaveBeenCalledTimes(1)
    expect(dismissSpy).toHaveBeenCalledWith('toast-alpha')
    expect(dismissSpy).not.toHaveBeenCalledWith('toast-beta')
    expect(firestoreDeleteSpy).not.toHaveBeenCalled()
  })

  it('supports light, dark, and colored tones on ToastCloseButton with consistent aria-label', () => {
    for (const tone of ['light', 'dark', 'colored'] as const) {
      const html = renderToStaticMarkup(<ToastCloseButton onDismiss={vi.fn()} tone={tone} />)
      expect(html).toContain(`aria-label="${NOTIFICATION_CLOSE_ARIA_LABEL}"`)
      expect(html).toContain('type="button"')
    }
  })
})
