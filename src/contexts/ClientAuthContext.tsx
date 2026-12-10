import React, { createContext, useContext, useState, useEffect, useCallback } from 'react'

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

  const login = async (_identifier: string, _password: string) => {
    return {
      error: "Xavfsizlik siyosati: Mijoz portali uchun alohida autentifikatsiya talab qilinadi. Menejer bilan bog'laning.",
    }
  }

  const logout = useCallback(() => {
    localStorage.removeItem(CLIENT_TOKEN_KEY)
    localStorage.removeItem(CLIENT_USER_KEY)
    setToken(null)
    setClientUser(null)
  }, [])

  const changePassword = async (_newPassword: string): Promise<{ error: string | null }> => {
    return { error: "Ruxsat rad etildi" }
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
