import React, { createContext, useContext, useState, useEffect, useCallback } from 'react'
import { collection, doc, getDoc, getDocs, updateDoc, query, where } from 'firebase/firestore'
import { db } from '../lib/firebase'

interface ClientUser {
  id: string
  client_id: string
  client_name: string
  phone: string
  temporary_password: boolean
  expires_at: string
}

interface ClientAuthContextType {
  clientUser: ClientUser | null
  token: string | null
  loading: boolean
  login: (identifier: string, password: string) => Promise<{ error: string | null; requiresPasswordChange?: boolean }>
  logout: () => void
  changePassword: (newPassword: string) => Promise<{ error: string | null }>
}

const ClientAuthContext = createContext<ClientAuthContextType | null>(null)

const CLIENT_TOKEN_KEY = 'client_portal_token'
const CLIENT_USER_KEY = 'client_portal_user'

export function ClientAuthProvider({ children }: { children: React.ReactNode }) {
  const [clientUser, setClientUser] = useState<ClientUser | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    // Load session from localStorage
    const storedToken = localStorage.getItem(CLIENT_TOKEN_KEY)
    const storedUser = localStorage.getItem(CLIENT_USER_KEY)

    if (storedToken && storedUser) {
      try {
        const user = JSON.parse(storedUser) as ClientUser
        if (new Date(user.expires_at) > new Date()) {
          setToken(storedToken)
          setClientUser(user)
        } else {
          localStorage.removeItem(CLIENT_TOKEN_KEY)
          localStorage.removeItem(CLIENT_USER_KEY)
        }
      } catch {
        localStorage.removeItem(CLIENT_TOKEN_KEY)
        localStorage.removeItem(CLIENT_USER_KEY)
      }
    }
    setLoading(false)
  }, [])

  const login = async (identifier: string, password: string) => {
    try {
      // Find client in Firestore or local
      let foundClient: any = null
      try {
        const snap = await getDocs(collection(db, 'clients'))
        for (const docSnap of snap.docs) {
          const c = docSnap.data()
          if (c.phone === identifier || c.passport_number === identifier || c.pinfl === identifier) {
            foundClient = { id: docSnap.id, ...c }
            break
          }
        }
      } catch (e) {}

      if (!foundClient) {
        const local = JSON.parse(localStorage.getItem('crm_local_clients') || '[]')
        foundClient = local.find((c: any) => c.phone === identifier || c.passport_number === identifier || c.pinfl === identifier)
      }

      if (!foundClient) {
        return { error: "Mijoz ma'lumotlari topilmadi" }
      }

      const clientName = `${foundClient.first_name} ${foundClient.last_name || ''}`.trim()
      const dummyToken = 'portal_token_' + Date.now()
      const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()

      const userObj: ClientUser = {
        id: foundClient.id,
        client_id: foundClient.id,
        client_name: clientName,
        phone: foundClient.phone || identifier,
        temporary_password: false,
        expires_at: expiresAt,
      }

      localStorage.setItem(CLIENT_TOKEN_KEY, dummyToken)
      localStorage.setItem(CLIENT_USER_KEY, JSON.stringify(userObj))

      setToken(dummyToken)
      setClientUser(userObj)

      return {
        error: null,
        requiresPasswordChange: false,
      }
    } catch (error: any) {
      return { error: error.message || "Tarmoq xatosi. Qaytadan urinib ko'ring." }
    }
  }

  const logout = useCallback(() => {
    localStorage.removeItem(CLIENT_TOKEN_KEY)
    localStorage.removeItem(CLIENT_USER_KEY)
    setToken(null)
    setClientUser(null)
  }, [])

  const changePassword = async (newPassword: string): Promise<{ error: string | null }> => {
    if (!clientUser) {
      return { error: 'Sessiya topilmadi' }
    }

    try {
      const updatedUser = { ...clientUser, temporary_password: false }
      localStorage.setItem(CLIENT_USER_KEY, JSON.stringify(updatedUser))
      setClientUser(updatedUser)
      return { error: null }
    } catch (error) {
      return { error: 'Xatolik yuz berdi' }
    }
  }

  return (
    <ClientAuthContext.Provider value={{ clientUser, token, loading, login, logout, changePassword }}>
      {children}
    </ClientAuthContext.Provider>
  )
}

export function useClientAuth() {
  const ctx = useContext(ClientAuthContext)
  if (!ctx) throw new Error('useClientAuth must be used inside ClientAuthProvider')
  return ctx
}
