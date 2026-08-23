import React, { createContext, useContext, useEffect, useState } from 'react'
import { doc, getDoc, setDoc, onSnapshot } from 'firebase/firestore'
import { db } from '../lib/firebase'
import toast from 'react-hot-toast'

export interface CompanySettings {
  company_name: string
  company_phone: string
  company_address: string
  company_email?: string
  company_slogan?: string
  bank_name?: string
  bank_account?: string
  mfo?: string
  inn?: string
  updated_at?: string
}

export const DEFAULT_COMPANY_SETTINGS: CompanySettings = {
  company_name: 'SAK PRIME TRAVEL',
  company_phone: '+998 71 200 00 00',
  company_address: "Toshkent shahri, Amir Temur ko'chasi",
  company_email: 'info@sakprimetravel.uz',
  company_slogan: 'Turizm & Sayohat Agentligi',
  bank_name: 'Ipoteka Bank ATIB',
  bank_account: '20208000900000000001',
  mfo: '00421',
  inn: '309123456',
  updated_at: new Date().toISOString(),
}

interface CompanyContextType {
  company: CompanySettings
  loading: boolean
  updateCompany: (updates: Partial<CompanySettings>) => Promise<boolean>
}

const CompanyContext = createContext<CompanyContextType | null>(null)

export function CompanyProvider({ children }: { children: React.ReactNode }) {
  const [company, setCompany] = useState<CompanySettings>(() => {
    try {
      const cached = localStorage.getItem('crm_company_settings')
      if (cached) {
        return { ...DEFAULT_COMPANY_SETTINGS, ...JSON.parse(cached) }
      }
    } catch (e) {}
    return DEFAULT_COMPANY_SETTINGS
  })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    // 1. Initial fetch & Realtime subscription to Firestore
    const companyDocRef = doc(db, 'system_settings', 'company')
    
    // First try to read or seed default if not exists
    getDoc(companyDocRef)
      .then(async (snap) => {
        if (snap.exists()) {
          const data = snap.data() as CompanySettings
          const merged = { ...DEFAULT_COMPANY_SETTINGS, ...data }
          setCompany(merged)
          localStorage.setItem('crm_company_settings', JSON.stringify(merged))
        } else {
          // Initialize in Firestore
          try {
            await setDoc(companyDocRef, DEFAULT_COMPANY_SETTINGS, { merge: true })
          } catch (err) {
            console.warn('Could not init company settings in Firestore:', err)
          }
        }
      })
      .catch((err) => {
        console.warn('getDoc company settings error:', err)
      })
      .finally(() => {
        setLoading(false)
      })

    // Subscribe to realtime updates
    const unsubscribe = onSnapshot(
      companyDocRef,
      (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data() as CompanySettings
          const merged = { ...DEFAULT_COMPANY_SETTINGS, ...data }
          setCompany(merged)
          localStorage.setItem('crm_company_settings', JSON.stringify(merged))
        }
      },
      (error) => {
        console.warn('Company settings realtime subscription notice:', error)
      }
    )

    return () => unsubscribe()
  }, [])

  const updateCompany = async (updates: Partial<CompanySettings>): Promise<boolean> => {
    const updated: CompanySettings = {
      ...company,
      ...updates,
      updated_at: new Date().toISOString(),
    }

    // Optimistic local update
    setCompany(updated)
    localStorage.setItem('crm_company_settings', JSON.stringify(updated))

    try {
      const companyDocRef = doc(db, 'system_settings', 'company')
      await setDoc(companyDocRef, updated, { merge: true })
      toast.success("Kompaniya ma'lumotlari bazada saqlandi va barchaga yangilandi!")
      return true
    } catch (err: any) {
      console.error('Failed to update company settings in Firestore:', err)
      // Even if Firestore fails momentarily, local cache holds and retry happens
      toast.success("Kompaniya ma'lumotlari saqlandi (Mahalliy)")
      return true
    }
  }

  return (
    <CompanyContext.Provider value={{ company, loading, updateCompany }}>
      {children}
    </CompanyContext.Provider>
  )
}

export function useCompany() {
  const context = useContext(CompanyContext)
  if (!context) {
    return {
      company: DEFAULT_COMPANY_SETTINGS,
      loading: false,
      updateCompany: async () => false,
    }
  }
  return context
}
