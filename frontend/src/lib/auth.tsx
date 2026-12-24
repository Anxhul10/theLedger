import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ApiError, get, setToken, setUnauthorizedHandler } from './api'
import type { Me, Role } from './types'

// Sign-in with the stack's identity provider. Locally that is mock-oauth2-server: it issues a token by the
// client-credentials grant and the client_id becomes the token subject. There is no password and no secret
// (the server ignores client_secret). The API then validates the token and looks the subject's role up in its
// staff table; this app never decides a role itself. A real deployment needs a real identity provider with the
// authorization-code + PKCE flow instead of this.

const STORAGE_KEY = 'theledger.session'

interface Session {
  token: string
  expiresAt: number
  me: Me
}

interface AuthState {
  session: Session | null
  login: (subject: string) => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthState | null>(null)

function tokenExpiry(token: string): number {
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    return typeof payload.exp === 'number' ? payload.exp * 1000 : Date.now() + 3_600_000
  } catch {
    return Date.now() + 3_600_000
  }
}

function loadSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const s = JSON.parse(raw) as Session
    return s.expiresAt > Date.now() ? s : null
  } catch {
    return null
  }
}

async function fetchToken(subject: string): Promise<string> {
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: subject,
    client_secret: 'unused',
    scope: 'theLedger',
  })
  let res: Response
  try {
    res = await fetch('/oauth/theLedger/token', { method: 'POST', body })
  } catch {
    throw new ApiError(0, 'network', 'Cannot reach the sign-in server')
  }
  if (!res.ok) throw new ApiError(res.status, 'token-failed', `The sign-in server refused the request (${res.status})`)
  const json = await res.json()
  if (!json.access_token) throw new ApiError(500, 'token-failed', 'The sign-in server returned no token')
  return json.access_token as string
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [session, setSession] = useState<Session | null>(() => {
    const s = loadSession()
    setToken(s?.token ?? null)
    return s
  })

  const logout = useCallback(() => {
    sessionStorage.removeItem(STORAGE_KEY)
    setToken(null)
    setSession(null)
    queryClient.clear()
  }, [queryClient])

  const login = useCallback(async (subject: string) => {
    const token = await fetchToken(subject.trim())
    setToken(token)
    try {
      const me = await get<Me>('/v1/me')
      const s: Session = { token, expiresAt: tokenExpiry(token), me }
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(s))
      queryClient.clear()
      setSession(s)
    } catch (e) {
      setToken(null)
      throw e
    }
  }, [queryClient])

  useEffect(() => {
    setUnauthorizedHandler(logout)
  }, [logout])

  // Sign out when the token expires rather than failing every request afterwards.
  useEffect(() => {
    if (!session) return
    // setTimeout overflows past ~24.8 days; a longer-lived token is simply checked again on the next load.
    const delay = Math.min(Math.max(0, session.expiresAt - Date.now()), 2_147_483_647)
    const t = setTimeout(logout, delay)
    return () => clearTimeout(t)
  }, [session, logout])

  const value = useMemo(() => ({ session, login, logout }), [session, login, logout])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth outside AuthProvider')
  return ctx
}

/** The signed-in caller. Only use inside routes that require a session. */
export function useMe(): Me {
  const { session } = useAuth()
  if (!session) throw new Error('no session')
  return session.me
}

export const isStaff = (r: Role) => r !== 'CUSTOMER'
export const worksClaims = (r: Role) => r === 'ASSESSOR' || r === 'MANAGER'
export const sellsPolicies = (r: Role) => r === 'AGENT' || r === 'MANAGER'
