import { useQueries, useQuery } from '@tanstack/react-query'
import { get } from './api'
import type {
  ClaimStatus,
  ClaimView,
  History,
  Payment,
  PolicyView,
  ProductVersion,
  Quote,
  Renewal,
  Role,
} from './types'

// One hook per GET endpoint the app reads. Keys are shared so mutations can invalidate them.

export const keys = {
  products: ['products'] as const,
  product: (id: string) => ['product', id] as const,
  policies: ['policies'] as const,
  policy: (id: string, validAt?: string, asOf?: string) => ['policy', id, validAt ?? null, asOf ?? null] as const,
  policyHistory: (id: string) => ['policy', id, 'history'] as const,
  policyPayments: (id: string) => ['policy', id, 'payments'] as const,
  policyRenewals: (id: string) => ['policy', id, 'renewals'] as const,
  claims: (status?: ClaimStatus) => ['claims', status ?? 'all'] as const,
  claim: (id: string) => ['claim', id] as const,
  quote: (id: string) => ['quote', id] as const,
  staff: ['staff'] as const,
  metrics: ['metrics'] as const,
}

export const useProducts = () => useQuery({ queryKey: keys.products, queryFn: () => get<ProductVersion[]>('/v1/products') })

export const useProduct = (id: string | undefined) =>
  useQuery({
    queryKey: keys.product(id ?? ''),
    queryFn: () => get<ProductVersion>(`/v1/products/${encodeURIComponent(id!)}`),
    enabled: !!id,
  })

export const useProductVersion = (id: string, version: number | undefined) =>
  useQuery({
    queryKey: ['product', id, 'v', version ?? 0],
    queryFn: () => get<ProductVersion>(`/v1/products/${encodeURIComponent(id)}/versions/${version}`),
    enabled: !!id && !!version,
  })

/** Policies the caller holds or sold (the API scopes this; it has no "all policies" listing). */
export const usePolicies = () => useQuery({ queryKey: keys.policies, queryFn: () => get<PolicyView[]>('/v1/policies') })

export function usePolicy(id: string | undefined, validAt?: string, asOf?: string) {
  const q = new URLSearchParams()
  if (validAt) q.set('validAt', validAt)
  if (asOf) q.set('asOf', asOf)
  const qs = q.toString()
  return useQuery({
    queryKey: keys.policy(id ?? '', validAt, asOf),
    queryFn: () => get<PolicyView>(`/v1/policies/${id}${qs ? `?${qs}` : ''}`),
    enabled: !!id,
  })
}

export const usePolicyHistory = (id: string) =>
  useQuery({ queryKey: keys.policyHistory(id), queryFn: () => get<History>(`/v1/policies/${id}/history`) })

export const usePolicyPayments = (id: string) =>
  useQuery({ queryKey: keys.policyPayments(id), queryFn: () => get<Payment[]>(`/v1/policies/${id}/payments`) })

export const usePolicyRenewals = (id: string) =>
  useQuery({ queryKey: keys.policyRenewals(id), queryFn: () => get<Renewal[]>(`/v1/policies/${id}/renewals`) })

/** Payments across every policy the caller can list, one request per policy. */
export function useAllPayments(policies: PolicyView[] | undefined) {
  return useQueries({
    queries: (policies ?? []).map((p) => ({
      queryKey: keys.policyPayments(p.id),
      queryFn: () => get<Payment[]>(`/v1/policies/${p.id}/payments`),
    })),
    combine: (results) => ({
      data: results.flatMap((r) => r.data ?? []),
      isPending: results.some((r) => r.isPending),
      error: results.find((r) => r.error)?.error ?? null,
      refetch: () => results.forEach((r) => r.refetch()),
    }),
  })
}

export const useClaims = (status?: ClaimStatus) =>
  useQuery({
    queryKey: keys.claims(status),
    queryFn: () => get<ClaimView[]>(`/v1/claims${status ? `?status=${status}` : ''}`),
  })

export const useClaim = (id: string | undefined) =>
  useQuery({ queryKey: keys.claim(id ?? ''), queryFn: () => get<ClaimView>(`/v1/claims/${id}`), enabled: !!id })

export const useQuote = (id: string | undefined) =>
  useQuery({ queryKey: keys.quote(id ?? ''), queryFn: () => get<Quote>(`/v1/quotes/${id}`), enabled: !!id })

export const useStaff = (enabled: boolean) =>
  useQuery({ queryKey: keys.staff, queryFn: () => get<Record<string, Exclude<Role, 'CUSTOMER'>>>('/v1/staff'), enabled })

// ---------------------------------------------------------------- Prometheus metrics

export interface Sample {
  name: string
  labels: Record<string, string>
  value: number
}

/** Parses the Prometheus text exposition format (enough of it for counters and gauges). */
export function parsePrometheus(text: string): Sample[] {
  const out: Sample[] = []
  for (const line of text.split('\n')) {
    if (!line || line.startsWith('#')) continue
    const m = line.match(/^([a-zA-Z_:][a-zA-Z0-9_:]*)(\{(.*)\})?\s+(\S+)/)
    if (!m) continue
    const labels: Record<string, string> = {}
    if (m[3]) {
      for (const l of m[3].matchAll(/([a-zA-Z_][a-zA-Z0-9_]*)="((?:[^"\\]|\\.)*)"/g)) labels[l[1]] = l[2]
    }
    const value = Number(m[4])
    if (Number.isFinite(value)) out.push({ name: m[1], labels, value })
  }
  return out
}

export const useMetrics = () =>
  useQuery({
    queryKey: keys.metrics,
    queryFn: async () => {
      const res = await fetch('/actuator/prometheus')
      if (!res.ok) throw new Error(`metrics endpoint returned ${res.status}`)
      return parsePrometheus(await res.text())
    },
    refetchInterval: 30_000,
  })
