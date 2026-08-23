import React, { createContext, useContext, useState, useEffect, useCallback } from 'react'
import uz from './uz'
import ru from './ru'

type Language = 'uz' | 'ru'
const translations: Record<Language, Record<string, string>> = { uz, ru }

interface I18nContextType {
  language: Language
  setLanguage: (lang: Language) => void
  t: (key: string, vars?: Record<string, string | number>) => string
}

const I18nContext = createContext<I18nContextType>({
  language: 'uz',
  setLanguage: () => {},
  t: (key) => key,
})

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<Language>(() => {
    const stored = localStorage.getItem('crm_language')
    return (stored === 'ru' || stored === 'uz') ? stored : 'uz'
  })

  const setLanguage = useCallback((lang: Language) => {
    setLanguageState(lang)
    localStorage.setItem('crm_language', lang)
  }, [])

  const t = useCallback((key: string, vars?: Record<string, string | number>): string => {
    const dict = translations[language]
    let text = dict[key] ?? key
    if (vars) {
      Object.entries(vars).forEach(([k, v]) => {
        text = text.replace(`{{${k}}}`, String(v))
      })
    }
    return text
  }, [language])

  return (
    <I18nContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </I18nContext.Provider>
  )
}

export function useI18n() {
  return useContext(I18nContext)
}
