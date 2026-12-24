import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import { Receipt } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/states'
import { StatusBadge } from '@/components/status-badge'
import { useMe } from '@/lib/auth'
import { dateTime, label, money, moneyCompact } from '@/lib/format'
import { useAllPayments, usePolicies } from '@/lib/queries'
import type { PaymentKind } from '@/lib/types'
import { openReceipt } from './policy-detail'

const KINDS: PaymentKind[] = ['PREMIUM', 'ENDORSEMENT', 'RENEWAL', 'REFUND']

const chartConfig = {
  PREMIUM: { label: 'Premium', color: 'var(--chart-1)' },
  ENDORSEMENT: { label: 'Endorsement', color: 'var(--chart-2)' },
  RENEWAL: { label: 'Renewal', color: 'var(--chart-3)' },
  REFUND: { label: 'Refund', color: 'var(--chart-5)' },
} satisfies ChartConfig

function monthKey(iso: string) {
  return iso.slice(0, 7)
}

export function PaymentsPage() {
  const me = useMe()
  const policies = usePolicies()
  const payments = useAllPayments(policies.data)
  const [kind, setKind] = useState<'ALL' | PaymentKind>('ALL')
  const [policyId, setPolicyId] = useState('ALL')

  const numbers = useMemo(() => new Map((policies.data ?? []).map((p) => [p.id, p.number])), [policies.data])
  const sorted = useMemo(() => [...payments.data].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [payments.data])
  const filtered = sorted.filter((p) => (kind === 'ALL' || p.kind === kind) && (policyId === 'ALL' || p.policyId === policyId))
  const ok = useMemo(() => payments.data.filter((p) => p.succeeded), [payments.data])
  const collected = ok.filter((p) => p.amountMinor > 0).reduce((s, p) => s + p.amountMinor, 0)
  const refunded = ok.filter((p) => p.amountMinor < 0).reduce((s, p) => s - p.amountMinor, 0)

  const monthly = useMemo(() => {
    const m = new Map<string, Record<string, number | string>>()
    for (const p of ok) {
      const k = monthKey(p.createdAt)
      const row = m.get(k) ?? { month: k }
      row[p.kind] = ((row[p.kind] as number) ?? 0) + Math.abs(p.amountMinor) / 100
      m.set(k, row)
    }
    return [...m.values()].sort((a, b) => String(a.month).localeCompare(String(b.month)))
  }, [ok])

  const staffWithoutPolicies = (me.role === 'ASSESSOR' || me.role === 'MANAGER') && policies.data?.length === 0

  return (
    <>
      <PageHeader
        title="Payments & receipts"
        description="Premiums, endorsement charges, renewals and refunds on the policies you can list. Receipts are PDFs issued by the API."
      />
      {policies.isPending || (policies.data && policies.data.length > 0 && payments.isPending) ? (
        <LoadingState rows={6} />
      ) : policies.error ? (
        <ErrorState error={policies.error} onRetry={() => policies.refetch()} />
      ) : payments.error ? (
        <ErrorState error={payments.error} onRetry={payments.refetch} />
      ) : staffWithoutPolicies ? (
        <EmptyState title="No ledger for this role">
          The API lists payments per policy, and only for policies you hold or sold; there is no organisation-wide
          payments endpoint. Open a policy (for example from a claim) to see its payments.
        </EmptyState>
      ) : payments.data.length === 0 ? (
        <EmptyState title="No payments yet">Payments appear when a policy is bound, changed or renewed.</EmptyState>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <CardHeader>
                <CardDescription>Collected</CardDescription>
                <CardTitle className="text-2xl tabular-nums">{money(collected)}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader>
                <CardDescription>Refunded</CardDescription>
                <CardTitle className="text-2xl tabular-nums">{money(refunded)}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader>
                <CardDescription>Payments</CardDescription>
                <CardTitle className="text-2xl tabular-nums">
                  {ok.length} <span className="text-sm font-normal text-muted-foreground">succeeded of {payments.data.length}</span>
                </CardTitle>
              </CardHeader>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>By month</CardTitle>
              <CardDescription>Successful payments, by kind (refunds shown as positive amounts).</CardDescription>
            </CardHeader>
            <CardContent>
              <ChartContainer config={chartConfig} className="h-64 w-full">
                <BarChart data={monthly} margin={{ left: 12, right: 12 }}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="month" tickLine={false} axisLine={false} />
                  <YAxis tickLine={false} axisLine={false} width={64} tickFormatter={(v: number) => moneyCompact(v * 100)} />
                  <ChartTooltip content={<ChartTooltipContent formatter={(v, n) => `${chartConfig[n as PaymentKind]?.label ?? n}: ${money(Number(v) * 100)}`} />} />
                  <ChartLegend content={<ChartLegendContent />} />
                  {KINDS.map((k) => (
                    <Bar isAnimationActive={false} key={k} dataKey={k} stackId="a" fill={`var(--color-${k})`} />
                  ))}
                </BarChart>
              </ChartContainer>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-4">
              <div className="flex flex-col gap-2 sm:flex-row">
                <Select value={kind} onValueChange={(v) => setKind(v as typeof kind)}>
                  <SelectTrigger className="sm:w-44" aria-label="Kind">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All kinds</SelectItem>
                    {KINDS.map((k) => (
                      <SelectItem key={k} value={k}>
                        {label(k)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={policyId} onValueChange={setPolicyId}>
                  <SelectTrigger className="sm:w-56" aria-label="Policy">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All policies</SelectItem>
                    {(policies.data ?? []).map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.number}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Policy</TableHead>
                      <TableHead>Kind</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Receipt</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                          No payments match these filters.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filtered.map((p) => (
                        <TableRow key={p.id}>
                          <TableCell className="whitespace-nowrap">{dateTime(p.createdAt)}</TableCell>
                          <TableCell>
                            <Link to={`/policies/${p.policyId}`} className="hover:underline">
                              {numbers.get(p.policyId) ?? p.policyId.slice(0, 8)}
                            </Link>
                          </TableCell>
                          <TableCell>{label(p.kind)}</TableCell>
                          <TableCell className="text-right tabular-nums">{money(p.amountMinor)}</TableCell>
                          <TableCell>
                            <StatusBadge status={p.succeeded ? 'PAID' : 'FAILED'} />
                          </TableCell>
                          <TableCell className="text-right">
                            {p.succeeded && p.receiptNo ? (
                              <Button variant="ghost" size="sm" onClick={() => openReceipt(p.id)}>
                                <Receipt /> {p.receiptNo}
                              </Button>
                            ) : (
                              '—'
                            )}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </>
  )
}
