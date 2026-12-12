import React from 'react'
import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react'
import { isChunkLoadError } from '../../lib/lazyWithRetry'

interface RouteErrorBoundaryProps {
  children: React.ReactNode
  pathname?: string
}

interface RouteErrorBoundaryState {
  hasError: boolean
  error: Error | null
}

/**
 * Route-scoped ErrorBoundary rendered inside <Layout> around <Outlet>.
 * Guarantees that a lazy-load or runtime error in one section NEVER breaks
 * the Sidebar/Topbar navigation shell and can be retried in place.
 */
export class RouteErrorBoundary extends React.Component<
  RouteErrorBoundaryProps,
  RouteErrorBoundaryState
> {
  constructor(props: RouteErrorBoundaryProps) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error: Error): RouteErrorBoundaryState {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('[RouteErrorBoundary]', this.props.pathname || '', error, errorInfo?.componentStack)
  }

  componentDidUpdate(prevProps: RouteErrorBoundaryProps) {
    if (this.state.hasError && prevProps.pathname !== this.props.pathname) {
      this.setState({ hasError: false, error: null })
    }
  }

  private handleRetry = () => {
    this.setState({ hasError: false, error: null })
  }

  private handleHardReload = () => {
    window.location.reload()
  }

  render() {
    if (this.state.hasError) {
      const chunkErr = isChunkLoadError(this.state.error)
      return (
        <div
          role="alert"
          data-testid="route-error-fallback"
          className="min-h-[360px] flex items-center justify-center p-6"
        >
          <div className="max-w-md w-full bg-white dark:bg-[#0D1527] rounded-2xl border border-[#E7EAF3] dark:border-slate-800 shadow-lg p-7 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 flex items-center justify-center text-rose-600 dark:text-rose-400">
              <AlertTriangle size={24} />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-base font-extrabold text-[#151A35] dark:text-white font-display">
                {chunkErr
                  ? "Sahifa moduli yuklanmadi"
                  : "Bo'limni ochishda xatolik yuz berdi"}
              </h2>
              <p className="text-xs text-[#6B7280] dark:text-slate-400 leading-relaxed">
                {chunkErr
                  ? "Yangi versiya chiqarilgan yoki tarmoq aloqasi uzilgan bo'lishi mumkin. Qayta urinib ko'ring yoki sahifani yangilang."
                  : "Ushbu bo'limda kutilmagan xatolik yuz berdi. Boshqa bo'limlar ishlashda davom etmoqda."}
              </p>
            </div>
            <div className="flex items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={this.handleRetry}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-[#635BFF] hover:bg-[#5249F5] text-white inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
              >
                <RotateCcw size={14} />
                <span>Qayta urinish</span>
              </button>
              <button
                type="button"
                onClick={this.handleHardReload}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-neutral-100 dark:bg-slate-800 hover:bg-neutral-200 dark:hover:bg-slate-700 text-[#151A35] dark:text-slate-100 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <RefreshCw size={14} />
                <span>Sahifani yangilash</span>
              </button>
            </div>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}

export default RouteErrorBoundary
