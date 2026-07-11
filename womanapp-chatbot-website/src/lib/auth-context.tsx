import {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  useCallback,
  type ReactNode,
} from 'react'
import { useNavigate } from 'react-router-dom'
import { apiClient, setAccessToken } from './api-client'

interface AuthResponse {
  accessToken: string
  refreshToken: string
  tokenType: string
  expiresIn: number
}

interface AuthState {
  accessToken: string | null
  refreshToken: string | null
  expiresAt: number | null
  isAuthenticated: boolean
}

interface AuthContextValue extends AuthState {
  login: (email: string, password: string) => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

function parseHashForTokens(
  hash: string,
): { accessToken: string; refreshToken: string; expiresIn: number } | null {
  if (!hash || !hash.includes('access=')) return null
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  const accessToken = params.get('access')
  const refreshToken = params.get('refresh')
  const expires = params.get('expires')
  if (!accessToken || !refreshToken || !expires) return null
  const expiresIn = Number(expires)
  if (Number.isNaN(expiresIn) || expiresIn <= 0) return null
  return { accessToken, refreshToken, expiresIn }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const refreshRef = useRef<() => Promise<void>>(undefined)

  const [state, setState] = useState<AuthState>(() => {
    const tokens = parseHashForTokens(window.location.hash)
    if (tokens) {
      setAccessToken(tokens.accessToken)
      history.replaceState(null, '', window.location.pathname)
      return {
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        expiresAt: Date.now() + tokens.expiresIn * 1000,
        isAuthenticated: true,
      }
    }
    return {
      accessToken: null,
      refreshToken: null,
      expiresAt: null,
      isAuthenticated: false,
    }
  })

  const setSession = useCallback(
    (accessToken: string, refreshToken: string, expiresIn: number) => {
      setAccessToken(accessToken)
      setState({
        accessToken,
        refreshToken,
        expiresAt: Date.now() + expiresIn * 1000,
        isAuthenticated: true,
      })
    },
    [],
  )

  const logout = useCallback(() => {
    setAccessToken(null)
    setState({
      accessToken: null,
      refreshToken: null,
      expiresAt: null,
      isAuthenticated: false,
    })
    navigate('/login', { replace: true })
  }, [navigate])

  refreshRef.current = useCallback(async () => {
    const rt = state.refreshToken
    if (!rt) {
      logout()
      return
    }
    try {
      const res = await apiClient<AuthResponse>('/auth/refresh', {
        method: 'POST',
        body: JSON.stringify({ refreshToken: rt }),
      })
      setSession(res.accessToken, res.refreshToken, res.expiresIn)
    } catch {
      logout()
    }
  }, [state.refreshToken, logout, setSession])

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await apiClient<AuthResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      })
      setSession(res.accessToken, res.refreshToken, res.expiresIn)
    },
    [setSession],
  )

  useEffect(() => {
    if (!state.expiresAt || !state.refreshToken) return

    const delay = Math.max(
      state.expiresAt - Date.now() - 60_000,
      10_000,
    )

    timerRef.current = setTimeout(() => {
      refreshRef.current?.()
    }, delay)

    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [state.expiresAt, state.refreshToken])

  return (
    <AuthContext.Provider value={{ ...state, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider')
  return ctx
}
