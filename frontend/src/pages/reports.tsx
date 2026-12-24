import { useMemo, useState, type FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis } from 'recharts'
import { Loader2, Play } from 'lucide-react'
import { toast } from 'sonner'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { EmptyState, Field, PageHeader, QueryView, errorMessage } from '@/components/states'
import { StatusBadge } from '@/components/status-badge'
import { ApiError, send } from '@/lib/api'
import { useMe, worksClaims } from '@/lib/auth'
import { dateTime, label, money, moneyCompact } from '@/lib/format'
import { useClaims, useMetrics, type Sample } from '@/lib/queries'
import { CLAIM_STATUSES, type ClaimView, type RenewalRun } from '@/lib/types'

const statusConfig = { count: { label: 'Claims', color: 'var(--chart-1)' } } satisfies ChartConfig
const amountConfig = {
  claimed: { label: 'Claimed', color: 'var(--chart-2)' },
  approved: { label: 'Approved', color: 'var(--chart-1)' },
} satisfies ChartConfig
const routeConfig = {
  stp: { label: 'Straight through', color: 'var(--chart-1)' },
  manual: { label: 'To an assessor', color: 'var(--chart-3)' },
} satisfies ChartConfig

function ClaimsAnalytics({ claims }: { claims: ClaimView[] }) {
  const byStatus = CLAIM_STATUSES.map((s) => ({ status: label(s), count: claims.filter((c) => c.status === s).length })).filter(
    (r) => r.count > 0,
  )
  const amounts = CLAIM_STATUSES.map((s) => {
    const xs = claims.filter((c) => c.status === s)
    return {
      status: label(s),
      claimed: xs.reduce((t, c) => t + c.claimedMinor, 0) / 100,
      approved: xs.reduce((t, c) => t + (c.approvedMinor ?? 0), 0) / 100,
    }
  }).filter((r) => r.claimed > 0)
  const triaged = claims.filter((c) => c.straightThrough !== null)
  const stp = triaged.filter((c) => c.straightThrough).length
  const paid = claims.reduce((t, c) => t + (c.status === 'SETTLED' ? (c.approvedMinor ?? 0) : 0), 0)
  const open = claims.filter((c) => c.status === 'ASSESSMENT' || c.status === 'INVESTIGATION').length

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader>
            <CardDescription>Claims in this sample</CardDescription>
            <CardTitle className="text-2xl tabular-nums">{claims.length}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Waiting for a person</CardDescription>
            <CardTitle className="text-2xl tabular-nums">{open}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Straight-through rate</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {triaged.length ? `${Math.round((stp / triaged.length) * 100)}%` : '—'}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {stp} of {triaged.length} triaged claims
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>Paid out (settled)</CardDescription>
            <CardTitle className="text-2xl tabular-nums">{money(paid)}</CardTitle>
          </CardHeader>
        </Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Claims by status</CardTitle>
          </CardHeader>
          <CardContent>
            <ChartContainer config={statusConfig} className="h-64 w-full">
              <BarChart data={byStatus} margin={{ left: 0, right: 12 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="status" tickLine={false} axisLine={false} interval={0} fontSize={11} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={32} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Bar isAnimationActive={false} dataKey="count" fill="var(--color-count)" radius={4} />
              </BarChart>
            </ChartContainer>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Claimed and approved amounts</CardTitle>
          </CardHeader>
          <CardContent>
            <ChartContainer config={amountConfig} className="h-64 w-full">
              <BarChart data={amounts} margin={{ left: 12, right: 12 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="status" tickLine={false} axisLine={false} interval={0} fontSize={11} />
                <YAxis tickLine={false} axisLine={false} width={64} tickFormatter={(v: number) => moneyCompact(v * 100)} />
                <ChartTooltip content={<ChartTooltipContent formatter={(v, n) => `${amountConfig[n as 'claimed' | 'approved']?.label}: ${money(Number(v) * 100)}`} />} />
                <Bar isAnimationActive={false} dataKey="claimed" fill="var(--color-claimed)" radius={4} />
                <Bar isAnimationActive={false} dataKey="approved" fill="var(--color-approved)" radius={4} />
              </BarChart>
            </ChartContainer>
          </CardContent>
        </Card>
      </div>
    </>
  )
}

function sum(samples: Sample[], name: string, match: Record<string, string> = {}) {
  return samples
    .filter((s) => s.name === name && Object.entries(match).every(([k, v]) => s.labels[k] === v))
    .reduce((t, s) => t + s.value, 0)
}

function Operations({ samples }: { samples: Sample[] }) {
  const routes = ['stp', 'manual']
    .map((r) => ({ route: r, value: sum(samples, 'theLedger_claims_triaged_total', { route: r }), fill: `var(--color-${r})` }))
    .filter((r) => r.value > 0)
  const renewals = samples.filter((s) => s.name === 'theLedger_renewals_total')
  const notifications = samples.filter((s) => s.name === 'theLedger_notifications_total')
  const outbox = sum(samples, 'theLedger_outbox_published_total')
  const clusters = samples.find((s) => s.name === 'theLedger_fraud_clusters')?.value

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card>
        <CardHeader>
          <CardTitle>Triage routes</CardTitle>
          <CardDescription>Claims triaged since the API instance started.</CardDescription>
        </CardHeader>
        <CardContent>
          {routes.length === 0 ? (
            <p className="text-sm text-muted-foreground">No claims triaged since start-up.</p>
          ) : (
            <ChartContainer config={routeConfig} className="mx-auto h-52 w-full">
              <PieChart>
                <ChartTooltip content={<ChartTooltipContent nameKey="route" />} />
                <Pie isAnimationActive={false} data={routes} dataKey="value" nameKey="route" innerRadius={45}>
                  {routes.map((r) => (
                    <Cell key={r.route} fill={r.fill} />
                  ))}
                </Pie>
              </PieChart>
            </ChartContainer>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Renewals and events</CardTitle>
          <CardDescription>Counters since start-up.</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-2 gap-4">
            {renewals.map((s) => (
              <Field key={s.labels.outcome} label={`Renewals: ${s.labels.outcome}`}>
                {s.value}
              </Field>
            ))}
            {renewals.length === 0 && <Field label="Renewals">0</Field>}
            <Field label="Events published">{outbox}</Field>
            <Field label="Fraud clusters (now)">{clusters ?? '—'}</Field>
          </dl>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Emails</CardTitle>
          <CardDescription>Notifications by type and result since start-up.</CardDescription>
        </CardHeader>
        <CardContent>
          {notifications.length === 0 ? (
            <p className="text-sm text-muted-foreground">No emails since start-up.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {notifications.map((s, i) => (
                <li key={i} className="flex justify-between gap-2">
                  <span className="truncate">{s.labels.type ?? 'duplicates skipped'}</span>
                  <span className="tabular-nums text-muted-foreground">
                    {s.value} {s.labels.result}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function RenewalRunner() {
  const [day, setDay] = useState(() => new Date().toISOString().slice(0, 10))
  const [result, setResult] = useState<RenewalRun | null>(null)
  const run = useMutation({
    mutationFn: () => send<RenewalRun>('POST', `/v1/renewals/run?date=${day}`),
    onSuccess: (r) => {
      setResult(r)
      toast.success(r.replayed ? `Renewals for ${r.date} already ran; showing that run` : `Renewals for ${r.date} completed`)
    },
    onError: (e) => {
      // A failed job comes back as 500 with its run report in the body.
      if (e instanceof ApiError && e.body && typeof e.body === 'object' && 'jobExecutionId' in e.body) setResult(e.body as RenewalRun)
      else setResult(null)
    },
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    run.mutate()
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Run renewals</CardTitle>
        <CardDescription>
          Lapses unpaid policies past grace, renews autopay policies, marks the rest payment-due and sends reminders.
          Each business date runs once; running it again returns the first run. The job runs on the request, so a
          large run can take a while.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="space-y-2">
            <Label htmlFor="runDate">Business date</Label>
            <Input id="runDate" type="date" value={day} onChange={(e) => setDay(e.target.value)} required />
          </div>
          <Button type="submit" disabled={run.isPending || !day}>
            {run.isPending ? <Loader2 className="animate-spin" /> : <Play />} Run
          </Button>
        </form>
        {run.error && !result && (
          <Alert variant="destructive">
            <AlertDescription>{errorMessage(run.error).detail}</AlertDescription>
          </Alert>
        )}
        {result && (
          <div className="space-y-4 rounded-lg border p-4">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={result.status} />
              {result.replayed && <span className="text-sm text-muted-foreground">replayed</span>}
              <span className="text-sm text-muted-foreground">
                {result.date} · started {dateTime(result.startedAt)}
                {result.durationMs !== null && ` · ${result.durationMs} ms`}
              </span>
            </div>
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Field label="Renewed">{result.renewed}</Field>
              <Field label="Payment due">{result.paymentDue}</Field>
              <Field label="Lapsed">{result.lapsed}</Field>
              <Field label="Reminders">{result.reminders}</Field>
            </dl>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Step</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Read</TableHead>
                    <TableHead className="text-right">Written</TableHead>
                    <TableHead className="text-right">Commits</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.steps.map((s) => (
                    <TableRow key={s.name}>
                      <TableCell className="font-mono text-xs">{s.name}</TableCell>
                      <TableCell>
                        <StatusBadge status={s.status} />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{s.read}</TableCell>
                      <TableCell className="text-right tabular-nums">{s.written}</TableCell>
                      <TableCell className="text-right tabular-nums">{s.commits}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export function ReportsPage() {
  const me = useMe()
  const claims = useClaims()
  const metrics = useMetrics()
  const sample = useMemo(() => claims.data ?? [], [claims.data])

  if (!worksClaims(me.role)) {
    return <EmptyState title="Reports are for assessors and managers" />
  }

  return (
    <>
      <PageHeader
        title="Reports"
        description="Computed from live API data. The claims list returns at most the 200 newest claims, so figures describe that sample, not all time."
      />
      <section className="space-y-4">
        <h2 className="font-heading text-lg font-semibold">Claims</h2>
        <QueryView query={claims}>
          {() => (sample.length === 0 ? <EmptyState title="No claims yet" /> : <ClaimsAnalytics claims={sample} />)}
        </QueryView>
      </section>
      <section className="space-y-4">
        <h2 className="font-heading text-lg font-semibold">Operations</h2>
        <p className="text-sm text-muted-foreground">
          From the API&apos;s Prometheus metrics: counters reset when the API restarts and cover only the instance that
          answered.
        </p>
        <QueryView query={metrics}>{(samples) => <Operations samples={samples} />}</QueryView>
      </section>
      {me.role === 'MANAGER' && (
        <section className="space-y-4">
          <h2 className="font-heading text-lg font-semibold">Renewals</h2>
          <RenewalRunner />
        </section>
      )}
    </>
  )
}
