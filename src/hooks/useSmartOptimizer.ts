import { useState, useEffect, useCallback } from 'react'
import { smartOptimizer, PerformanceMode, SystemHealthReport } from '../lib/smartOptimizer'
import { useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { soundNotifier } from '../lib/sound'

export function useSmartOptimizer() {
  const queryClient = useQueryClient()
  const [report, setReport] = useState<SystemHealthReport>(() => smartOptimizer.getHealthReport())
  const [isCleaning, setIsCleaning] = useState(false)

  const refreshReport = useCallback(() => {
    setReport(smartOptimizer.getHealthReport())
  }, [])

  useEffect(() => {
    refreshReport()
    const handleOptimized = () => refreshReport()
    const handleModeChange = () => refreshReport()

    window.addEventListener('crm_optimized_complete', handleOptimized)
    window.addEventListener('crm_performance_mode_changed', handleModeChange)

    const interval = setInterval(refreshReport, 15000)

    return () => {
      window.removeEventListener('crm_optimized_complete', handleOptimized)
      window.removeEventListener('crm_performance_mode_changed', handleModeChange)
      clearInterval(interval)
    }
  }, [refreshReport])

  const setMode = (mode: PerformanceMode) => {
    smartOptimizer.setMode(mode)
    refreshReport()
    const modeNames = {
      smart: "Aqlli Adaptiv Rejim",
      high_performance: "Yuqori Samaradorlik Rejimi",
      eco: "Tejamkor Rejim"
    }
    toast.success(`Tizim ${modeNames[mode]}ga o'tkazildi`, { icon: '⚡' })
  }

  const cleanAndOptimize = async () => {
    setIsCleaning(true)
    try {
      // Simulate micro-pause for smooth UI transition
      await new Promise((r) => setTimeout(r, 400))
      const result = smartOptimizer.runCleanup(queryClient)
      refreshReport()
      soundNotifier.playSuccessSound()
      toast.success(
        `Optimizatsiya muvaffaqiyatli yakunlandi! ${result.freedKb} KB kesh tozalandi, tizim to'liq tezlashtirildi.`,
        { icon: '🚀', duration: 4500 }
      )
      return result
    } catch (err: any) {
      toast.error('Optimizatsiyada xatolik yuz berdi')
    } finally {
      setIsCleaning(false)
    }
  }

  return {
    report,
    isCleaning,
    setMode,
    cleanAndOptimize,
    refreshReport,
  }
}
