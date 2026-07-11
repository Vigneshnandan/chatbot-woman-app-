export interface ApiError {
  code: string
  message: string
  details: Record<string, unknown> | null
}

interface ErrorEnvelope {
  error: ApiError
  timestamp: string
  path: string
  requestId: string
}

export class ApiClientError extends Error {
  status: number
  apiError: ApiError

  constructor(status: number, apiError: ApiError) {
    super(apiError.message)
    this.name = 'ApiClientError'
    this.status = status
    this.apiError = apiError
  }
}

let token: string | null = null

export function setAccessToken(t: string | null) {
  token = t
}

export function getAccessToken(): string | null {
  return token
}

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000/api/v1'

export async function apiClient<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  }

  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }

  let res: Response
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      ...options,
      headers,
    })
  } catch (err) {
    const message =
      err instanceof TypeError
        ? 'Could not reach the server. Make sure the backend is running and CORS is configured correctly.'
        : 'A network error occurred.'
    throw new ApiClientError(0, {
      code: 'NETWORK_ERROR',
      message,
      details: null,
    })
  }

  if (!res.ok) {
    let envelope: ErrorEnvelope | null = null
    try {
      envelope = (await res.json()) as ErrorEnvelope
    } catch {
      // response body is not JSON
    }

    if (envelope?.error) {
      throw new ApiClientError(res.status, envelope.error)
    }

    throw new ApiClientError(res.status, {
      code: 'UNKNOWN_ERROR',
      message: `Request failed with status ${res.status}`,
      details: null,
    })
  }

  if (res.status === 204) {
    return undefined as T
  }

  return (await res.json()) as T
}
