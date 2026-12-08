import React from 'react'
import { AlertTriangle, RefreshCw, Home } from 'lucide-react'

interface ErrorBoundaryState {
  hasError: boolean
  errorMessage: string
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, errorMessage: '' }
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || "Kutilmagan tizim xatoligi yuz berdi",
    }
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('[App ErrorBoundary]', error, errorInfo?.componentStack)
  }

  private handleReload = () => {
    this.setState({ hasError: false, errorMessage: '' })
    window.location.reload()
  }

  private handleGoHome = () => {
    this.setState({ hasError: false, errorMessage: '' })
    window.location.hash = '#/'
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F4F6FC] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white rounded-2xl border border-[#E7EAF3] shadow-xl p-8 text-center space-y-5">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
              <AlertTriangle size={28} />
            </div>
            <div className="space-y-2">
              <h1 className="text-lg font-extrabold text-[#151A35] font-display">
                Sahifani yuklashda xatolik yuz berdi
              </h1>
              <p className="text-xs text-[#6B7280] leading-relaxed">
                Tizim kutilmagan xatolikni aniqladi va xavfsizlik uchun ushbu oynani to'xtatdi. Ma'lumotlaringiz saqlangan.
              </p>
            </div>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={this.handleGoHome}
                className="px-4 py-2.5 rounded-xl text-xs font-bold bg-neutral-100 hover:bg-neutral-200 text-[#151A35] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Home size={14} />
                <span>Bosh sahifa</span>
              </button>
              <button
                type="button"
                onClick={this.handleReload}
                className="px-4 py-2.5 rounded-xl text-xs font-bold bg-[#635BFF] hover:bg-[#5249F5] text-white inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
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

export default ErrorBoundary
