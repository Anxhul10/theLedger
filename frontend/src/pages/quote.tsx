import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import { ArrowRight, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { ErrorState, Field, LoadingState, PageHeader, errorMessage } from '@/components/states'
import { StatusBadge } from '@/components/status-badge'
import { idempotencyKey, request } from '@/lib/api'
import { dateTime, fromLocalInput, label, money, moneyCompact } from '@/lib/format'
import { keys, useQuote } from '@/lib/queries'
import type { BindResult, Quote } from '@/lib/types'

const chartConfig = { running: { label: 'Premium after step', color: 'var(--chart-1)' } } satisfies ChartConfig

function Breakdown({ quote }: { quote: Quote }) {
  const data = quote.premium.breakdown.map((b) => ({ step: b.step, running: b.runningMinor / 100 }))
  return (
    <Card>
      <CardHeader>
        <CardTitle>How the premium was built</CardTitle>
        <CardDescription>Each rating step and the running annual premium after it.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <ChartContainer config={chartConfig} className="h-56 w-full">
          <BarChart data={data} margin={{ left: 12, right: 12 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="step" tickLine={false} axisLine={false} interval={0} fontSize={11} />
            <YAxis tickLine={false} axisLine={false} width={64} tickFormatter={(v: number) => moneyCompact(v * 100)} />
            <ChartTooltip content={<ChartTooltipContent formatter={(v) => money(Number(v) * 100)} />} />
            <Bar isAnimationActive={false} dataKey="running" fill="var(--color-running)" radius={4} />
          </BarChart>
        </ChartContainer>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Step</TableHead>
                <TableHead>Detail</TableHead>
                <TableHead className="text-right">Running premium</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {quote.premium.breakdown.map((b, i) => (
                <TableRow key={i}>
                  <TableCell className="font-medium">{b.step}</TableCell>
                  <TableCell className="text-muted-foreground">{b.detail}</TableCell>
                  <TableCell className="text-right tabular-nums">{money(b.runningMinor)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  )
}

function BindForm({ quote }: { quote: Quote }) {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [paymentToken, setPaymentToken] = useState('')
  const [autopay, setAutopay] = useState(true)
  const [startAt, setStartAt] = useState('')
  // One key per attempt: a double submit replays the same bind; a failed attempt gets a fresh key.
  const [key, setKey] = useState(() => idempotencyKey(`bind-${quote.id}`))
  const bind = useMutation({
    mutationFn: () =>
      request<BindResult>(`/v1/quotes/${quote.id}/bind`, {
        method: 'POST',
        headers: { 'Idempotency-Key': key },
        body: { paymentToken: paymentToken.trim(), autopay, startAt: startAt ? fromLocalInput(startAt) : undefined },
      }),
    onSuccess: ({ data, headers }) => {
      toast.success(
        headers.get('Idempotent-Replayed') === 'true'
          ? `Already bound as ${data.number}`
          : `Policy ${data.number} issued, receipt ${data.receiptNo}`,
      )
      qc.invalidateQueries({ queryKey: keys.policies })
      qc.invalidateQueries({ queryKey: keys.quote(quote.id) })
      navigate(`/policies/${data.policyId}`)
    },
    onError: () => setKey(idempotencyKey(`bind-${quote.id}`)),
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    bind.mutate()
  }

  return (
    <form onSubmit={submit}>
      <Card>
        <CardHeader>
          <CardTitle>Bind and pay</CardTitle>
          <CardDescription>
            Charges the first annual premium of {money(quote.premium.totalMinor)} and issues the policy.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="paymentToken">Payment token</Label>
            <Input id="paymentToken" value={paymentToken} onChange={(e) => setPaymentToken(e.target.value)} required />
            <p className="text-xs text-muted-foreground">
              Normally produced by the payment provider&apos;s card form. This backend uses a test gateway: tokens
              starting with <code>tok_decline</code> are declined, other tokens are approved.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="startAt">Start (optional)</Label>
            <Input id="startAt" type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)} />
            <p className="text-xs text-muted-foreground">Leave empty to start cover now.</p>
          </div>
          <label className="flex items-center gap-3 text-sm">
            <Checkbox checked={autopay} onCheckedChange={(c) => setAutopay(c === true)} />
            Renew automatically with this payment method
          </label>
          {bind.error && (
            <Alert variant="destructive">
              <AlertDescription>{errorMessage(bind.error).detail}</AlertDescription>
            </Alert>
          )}
        </CardContent>
        <CardFooter>
          <Button type="submit" className="ml-auto" disabled={bind.isPending || !paymentToken.trim()}>
            {bind.isPending && <Loader2 className="animate-spin" />} Bind policy
          </Button>
        </CardFooter>
      </Card>
    </form>
  )
}

export function QuotePage() {
  const { id } = useParams()
  const quote = useQuote(id)
  if (quote.isPending) return <LoadingState rows={8} />
  if (quote.error) return <ErrorState error={quote.error} onRetry={() => quote.refetch()} />
  const q = quote.data
  const expired = new Date(q.expiresAt).getTime() <= Date.now()
  const inputs = q.inputs

  return (
    <>
      <PageHeader
        title={`Quote for ${q.holderName}`}
        description={
          <>
            {q.productId} v{q.productVersion} · created {dateTime(q.createdAt)}
          </>
        }
        actions={<StatusBadge status={expired && q.status === 'QUOTED' ? 'EXPIRED' : q.status} />}
      />
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-3xl tabular-nums">{money(q.premium.totalMinor)}</CardTitle>
              <CardDescription>
                Annual premium: {money(q.premium.netMinor)} net + {money(q.premium.taxMinor)} tax
              </CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                <Field label="Holder">{q.holderEmail}</Field>
                <Field label="Sum insured">{money(inputs.sumInsuredMinor)}</Field>
                {Object.entries(inputs.numeric).map(([k, v]) => (
                  <Field key={k} label={label(k)}>
                    {v}
                  </Field>
                ))}
                {Object.entries(inputs.categorical).map(([k, v]) => (
                  <Field key={k} label={label(k)}>
                    {label(v)}
                  </Field>
                ))}
                <Field label="Riders">{inputs.riders.length ? inputs.riders.map(label).join(', ') : 'None'}</Field>
                <Field label="Valid until">{dateTime(q.expiresAt)}</Field>
              </dl>
            </CardContent>
          </Card>
          <Breakdown quote={q} />
        </div>
        <div>
          {q.status === 'BOUND' && q.policyId ? (
            <Card>
              <CardHeader>
                <CardTitle>Bound</CardTitle>
                <CardDescription>This quote has been turned into a policy.</CardDescription>
              </CardHeader>
              <CardFooter>
                <Button asChild className="w-full">
                  <Link to={`/policies/${q.policyId}`}>
                    Open policy <ArrowRight />
                  </Link>
                </Button>
              </CardFooter>
            </Card>
          ) : expired ? (
            <Alert>
              <AlertDescription>This quote has expired. Request a new quote to bind.</AlertDescription>
            </Alert>
          ) : (
            <BindForm quote={q} />
          )}
        </div>
      </div>
    </>
  )
}
