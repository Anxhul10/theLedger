// Thin client for the theLedger API. Requests go to the same origin and the dev server proxies them (see
// vite.config.ts). Errors arrive as RFC 9457 problem+json with a stable `code`, which ApiError keeps.

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly detail: string
  /** The parsed response body, when there was one (some errors still carry a useful report). */
  readonly body: unknown

  constructor(status: number, code: string, detail: string, body?: unknown) {
    super(detail)
    this.status = status
    this.code = code
    this.detail = detail
    this.body = body
  }
}

let token: string | null = null
let onUnauthorized: () => void = () => {}

export function setToken(t: string | null) {
  token = t
}

export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn
}

async function toError(res: Response): Promise<ApiError> {
  let code = 'http-' + res.status
  let detail = res.statusText || 'Request failed'
  let body: unknown
  try {
    body = await res.json()
    if (body && typeof body === 'object') {
      const b = body as { code?: string; detail?: string; title?: string }
      code = b.code ?? code
      detail = b.detail ?? b.title ?? detail
    }
  } catch {
    // not JSON; keep the status text
  }
  return new ApiError(res.status, code, detail, body)
}

interface Options {
  method?: string
  body?: unknown
  headers?: Record<string, string>
}

export interface ApiResponse<T> {
  data: T
  status: number
  headers: Headers
}

/** Sends one request; resolves with the parsed body, status and headers, or rejects with ApiError. */
export async function request<T>(path: string, opts: Options = {}): Promise<ApiResponse<T>> {
  const headers: Record<string, string> = { Accept: 'application/json', ...opts.headers }
  if (token) headers.Authorization = `Bearer ${token}`
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json'
  let res: Response
  try {
    res = await fetch(path, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    })
  } catch {
    throw new ApiError(0, 'network', 'Cannot reach the theLedger API. Is the backend running?')
  }
  if (res.status === 401) onUnauthorized()
  if (!res.ok) throw await toError(res)
  const text = await res.text()
  return { data: (text ? JSON.parse(text) : undefined) as T, status: res.status, headers: res.headers }
}

export async function get<T>(path: string): Promise<T> {
  return (await request<T>(path)).data
}

export async function send<T>(method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
  return (await request<T>(path, { method, body, headers })).data
}

/** A fresh Idempotency-Key. Generate one per user action so a retried click replays instead of repeating. */
export function idempotencyKey(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`
}

/** Downloads an authenticated binary (e.g. a receipt PDF) and opens it in a new tab. */
export async function openAuthenticatedFile(path: string): Promise<void> {
  const res = await fetch(path, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
  if (res.status === 401) onUnauthorized()
  if (!res.ok) throw await toError(res)
  const url = URL.createObjectURL(await res.blob())
  window.open(url, '_blank', 'noopener')
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/**
 * Uploads a file to a presigned object-storage URL. The store sends no CORS headers, so the request goes to
 * /s3 on this origin with the same path and query, and the dev proxy forwards it (the signature still matches).
 */
export async function uploadToPresigned(url: string, headers: Record<string, string[]>, file: File): Promise<void> {
  const u = new URL(url)
  const h: Record<string, string> = {}
  for (const [k, v] of Object.entries(headers)) {
    const name = k.toLowerCase()
    if (name === 'host' || name === 'content-length') continue
    h[k] = v[0]
  }
  let res: Response
  try {
    res = await fetch(`/s3${u.pathname}${u.search}`, { method: 'PUT', headers: h, body: file })
  } catch {
    throw new ApiError(0, 'network', 'Cannot reach object storage')
  }
  if (!res.ok) throw new ApiError(res.status, 'upload-failed', `Upload of ${file.name} failed (${res.status})`)
}
