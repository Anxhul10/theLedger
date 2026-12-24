import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { FileDown, FilePlus2, History as HistoryIcon, Loader2, PencilLine, Receipt, Wallet } from 'lucide-react'
import { toast } from 'sonner'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { EmptyState, ErrorState, Field, LoadingState, PageHeader, QueryView, errorMessage } from '@/components/states'
import { StatusBadge } from '@/components/status-badge'
import { get, idempotencyKey, openAuthenticatedFile, request } from '@/lib/api'
import { date, dateTime, fromLocalInput, label, money, toLocalInput, toMinor } from '@/lib/format'
import { keys, usePolicy, usePolicyHistory, usePolicyPayments, usePolicyRenewals, useProductVersion } from '@/lib/queries'
import type { DocumentLink, EndorsementResult, PaymentResult, PolicyView, VersionView } from '@/lib/types'

export async function openReceipt(paymentId: string) {
  try {
    await openAuthenticatedFile(`/v1/payments/${paymentId}/receipt`)
  } catch (e) {
    toast.error(errorMessage(e).detail)
  }
}

export async function openSchedule(policyId: string) {
  try {
    const link = await get<DocumentLink>(`/v1/policies/${policyId}/schedule`)
    window.open(link.url, '_blank', 'noopener')
  } catch (e) {
    toast.error(errorMessage(e).detail)
  }
}

function CoverCard({ cover, title }: { cover: VersionView | null; title: string }) {
  if (!cover) return <EmptyState title="No cover at that point">The policy had no cover valid at that time.</EmptyState>
  const inputs = cover.coverage.inputs
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>
          Valid {dateTime(cover.validFrom)} – {cover.validTo ? dateTime(cover.validTo) : 'open'} · recorded{' '}
          {dateTime(cover.recordedFrom)} · {cover.reason}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Field label="Annual premium">{money(cover.annualPremiumMinor)}</Field>
          <Field label="Sum insured">{money(inputs.sumInsuredMinor)}</Field>
          <Field label="Product version">{cover.coverage.productVersion}</Field>
          <Field label="Riders">{inputs.riders.length ? inputs.riders.map(label).join(', ') : 'None'}</Field>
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
        </dl>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Coverage</TableHead>
                <TableHead className="text-right">Limit</TableHead>
                <TableHead className="text-right">Deductible</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {cover.coverage.coverages.map((c) => (
                <TableRow key={c.code}>
                  <TableCell>
                    {c.name} <span className="font-mono text-xs text-muted-foreground">{c.code}</span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{money(c.limitMinor)}</TableCell>
                  <TableCell className="text-right tabular-nums">{money(c.deductibleMinor)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  )
}

/** Bitemporal view: what cover applied at validAt, as the system knew it at asOf. */
function CoverAsOf({ policy }: { policy: PolicyView }) {
  const [validAt, setValidAt] = useState('')
  const [asOf, setAsOf] = useState('')
  const at = usePolicy(policy.id, validAt ? fromLocalInput(validAt) : undefined, asOf ? fromLocalInput(asOf) : undefined)
  const custom = validAt || asOf
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Look at cover on another date</CardTitle>
          <CardDescription>
            &ldquo;Valid at&rdquo; picks the date the cover applies to; &ldquo;as recorded at&rdquo; shows what the
            system believed at that moment, before later endorsements were recorded.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div className="space-y-2">
            <Label htmlFor="validAt">Valid at</Label>
            <Input id="validAt" type="datetime-local" value={validAt} onChange={(e) => setValidAt(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="asOf">As recorded at</Label>
            <Input id="asOf" type="datetime-local" value={asOf} onChange={(e) => setAsOf(e.target.value)} />
          </div>
          <Button
            variant="outline"
            disabled={!custom}
            onClick={() => {
              setValidAt('')
              setAsOf('')
            }}
          >
            Now
          </Button>
        </CardContent>
      </Card>
      <QueryView query={at} rows={6}>
        {(p) => <CoverCard cover={p.cover} title={custom ? 'Cover at the chosen time' : 'Cover now'} />}
      </QueryView>
    </div>
  )
}

function HistoryTab({ id }: { id: string }) {
  const history = usePolicyHistory(id)
  return (
    <QueryView query={history}>
      {(h) => (
        <Card>
          <CardHeader>
            <CardTitle>Version history</CardTitle>
            <CardDescription>
              Every endorsement appends versions; superseded beliefs keep their recorded-until time.
            </CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Valid</TableHead>
                  <TableHead>Recorded</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead className="text-right">Sum insured</TableHead>
                  <TableHead className="text-right">Annual premium</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {h.versions.map((v, i) => (
                  <TableRow key={i} className={v.recordedTo ? 'text-muted-foreground' : ''}>
                    <TableCell className="whitespace-nowrap">
                      {date(v.validFrom)} – {v.validTo ? date(v.validTo) : 'open'}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {dateTime(v.recordedFrom)} – {v.recordedTo ? dateTime(v.recordedTo) : 'current'}
                    </TableCell>
                    <TableCell>{v.reason}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(v.coverage.inputs.sumInsuredMinor)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(v.annualPremiumMinor)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </QueryView>
  )
}

function PaymentsTab({ id }: { id: string }) {
  const payments = usePolicyPayments(id)
  return (
    <QueryView query={payments}>
      {(list) =>
        list.length === 0 ? (
          <EmptyState title="No payments yet" />
        ) : (
          <Card>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Kind</TableHead>
                    <TableHead className="hidden sm:table-cell">Period from</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Receipt</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {list.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell className="whitespace-nowrap">{dateTime(p.createdAt)}</TableCell>
                      <TableCell>{label(p.kind)}</TableCell>
                      <TableCell className="hidden sm:table-cell">{date(p.periodStart)}</TableCell>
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
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )
      }
    </QueryView>
  )
}

function RenewalsTab({ id }: { id: string }) {
  const renewals = usePolicyRenewals(id)
  return (
    <QueryView query={renewals}>
      {(list) =>
        list.length === 0 ? (
          <EmptyState title="Not renewed yet">Renewals appear after a manager runs the renewal job for the due date.</EmptyState>
        ) : (
          <Card>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Period from</TableHead>
                    <TableHead>Outcome</TableHead>
                    <TableHead className="text-right">Premium</TableHead>
                    <TableHead className="hidden sm:table-cell">Product version</TableHead>
                    <TableHead className="hidden sm:table-cell">Recorded</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {list.map((r) => (
                    <TableRow key={r.periodStart}>
                      <TableCell>{date(r.periodStart)}</TableCell>
                      <TableCell>
                        <StatusBadge status={r.status} />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{money(r.premiumMinor)}</TableCell>
                      <TableCell className="hidden sm:table-cell">{r.productVersion}</TableCell>
                      <TableCell className="hidden sm:table-cell">{dateTime(r.createdAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )
      }
    </QueryView>
  )
}

function EndorseDialog({ policy }: { policy: PolicyView }) {
  const qc = useQueryClient()
  const cover = policy.cover!
  const product = useProductVersion(policy.productId, cover.coverage.productVersion)
  const current = cover.coverage.inputs

  const [open, setOpen] = useState(false)
  const [effectiveFrom, setEffectiveFrom] = useState(() => {
    const t = new Date(Date.now() + 86_400_000)
    t.setSeconds(0, 0)
    return toLocalInput(t)
  })
  const [sumInsured, setSumInsured] = useState('')
  const [numeric, setNumeric] = useState<Record<string, string>>({})
  const [categorical, setCategorical] = useState<Record<string, string>>({})
  const [riders, setRiders] = useState<string[]>(current.riders)
  const [cancel, setCancel] = useState(false)
  const [paymentToken, setPaymentToken] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [key, setKey] = useState(() => idempotencyKey(`endorse-${policy.id}`))

  const endorse = useMutation({
    mutationFn: (body: unknown) =>
      request<EndorsementResult>(`/v1/policies/${policy.id}/endorsements`, {
        method: 'POST',
        // If-Match makes a stale screen fail with 412 instead of overwriting someone else's change.
        headers: { 'Idempotency-Key': key, 'If-Match': `"${policy.lockVersion}"` },
        body,
      }),
    onSuccess: ({ data }) => {
      const d = data.premiumDeltaMinor
      toast.success(
        d > 0 ? `Endorsed; charged ${money(d)}` : d < 0 ? `Endorsed; refund of ${money(-d)}` : 'Endorsed; no premium change',
      )
      qc.invalidateQueries({ queryKey: ['policy', policy.id] })
      qc.invalidateQueries({ queryKey: keys.policies })
      setOpen(false)
    },
    onError: () => setKey(idempotencyKey(`endorse-${policy.id}`)),
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    setFormError(null)
    const body: Record<string, unknown> = { effectiveFrom: fromLocalInput(effectiveFrom), cancel }
    if (sumInsured) {
      const si = toMinor(sumInsured)
      if (!si) return setFormError('Sum insured must be greater than zero.')
      body.sumInsuredMinor = si
    }
    const num: Record<string, number> = {}
    for (const [k, v] of Object.entries(numeric)) if (v !== '') num[k] = Number(v)
    if (Object.keys(num).length) body.numeric = num
    if (Object.keys(categorical).length) body.categorical = categorical
    const add = riders.filter((r) => !current.riders.includes(r))
    const remove = current.riders.filter((r) => !riders.includes(r))
    if (add.length) body.addRiders = add
    if (remove.length) body.removeRiders = remove
    if (paymentToken.trim()) body.paymentToken = paymentToken.trim()
    endorse.mutate(body)
  }

  const p = product.data
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (o) endorse.reset()
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline">
          <PencilLine /> Endorse
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Change policy {policy.number}</DialogTitle>
            <DialogDescription>
              Leave fields empty to keep them. The pro-rata premium difference is charged or refunded.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="effectiveFrom">Effective from</Label>
            <Input id="effectiveFrom" type="datetime-local" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} required />
          </div>
          <label className="flex items-center gap-3 text-sm">
            <Checkbox checked={cancel} onCheckedChange={(c) => setCancel(c === true)} />
            Cancel the policy from this date
          </label>
          {!cancel && (
            <>
              <div className="space-y-2">
                <Label htmlFor="si">Sum insured (₹)</Label>
                <Input id="si" inputMode="decimal" placeholder={String(current.sumInsuredMinor / 100)} value={sumInsured} onChange={(e) => setSumInsured(e.target.value)} />
              </div>
              {Object.entries(current.numeric).map(([k, v]) => (
                <div key={k} className="space-y-2">
                  <Label htmlFor={`e-${k}`}>{label(k)}</Label>
                  <Input id={`e-${k}`} type="number" step="any" placeholder={String(v)} value={numeric[k] ?? ''} onChange={(e) => setNumeric({ ...numeric, [k]: e.target.value })} />
                </div>
              ))}
              {p &&
                Object.entries(p.rating.categoryFactors).map(([k, options]) => (
                  <div key={k} className="space-y-2">
                    <Label htmlFor={`c-${k}`}>{label(k)}</Label>
                    <select
                      id={`c-${k}`}
                      className="h-9 w-full rounded-md border bg-transparent px-3 text-sm"
                      value={categorical[k] ?? current.categorical[k] ?? ''}
                      onChange={(e) => {
                        const next = { ...categorical }
                        if (e.target.value === current.categorical[k]) delete next[k]
                        else next[k] = e.target.value
                        setCategorical(next)
                      }}
                    >
                      {Object.keys(options).map((o) => (
                        <option key={o} value={o}>
                          {label(o)}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              {p && p.riders.length > 0 && (
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium">Riders</legend>
                  {p.riders.map((r) => (
                    <label key={r.code} className="flex items-center gap-3 text-sm">
                      <Checkbox
                        checked={riders.includes(r.code)}
                        onCheckedChange={(c) => setRiders(c ? [...riders, r.code] : riders.filter((x) => x !== r.code))}
                      />
                      {r.name}
                    </label>
                  ))}
                </fieldset>
              )}
            </>
          )}
          <div className="space-y-2">
            <Label htmlFor="ptok">Payment token (needed if the premium goes up)</Label>
            <Input id="ptok" value={paymentToken} onChange={(e) => setPaymentToken(e.target.value)} />
          </div>
          {(formError || endorse.error) && (
            <Alert variant="destructive">
              <AlertDescription>
                {formError ??
                  (endorse.error && 'status' in endorse.error && endorse.error.status === 412
                    ? 'Someone changed this policy since you opened it. Close this dialog to reload, then try again.'
                    : errorMessage(endorse.error).detail)}
              </AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Close
            </Button>
            <Button type="submit" disabled={endorse.isPending}>
              {endorse.isPending && <Loader2 className="animate-spin" />} Submit change
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function PayDialog({ policy }: { policy: PolicyView }) {
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [token, setToken] = useState('')
  const [key, setKey] = useState(() => idempotencyKey(`pay-${policy.id}`))
  const pay = useMutation({
    mutationFn: () =>
      request<PaymentResult>(`/v1/policies/${policy.id}/payments`, {
        method: 'POST',
        headers: { 'Idempotency-Key': key },
        body: { paymentToken: token.trim() },
      }),
    onSuccess: ({ data }) => {
      toast.success(`Paid ${money(data.amountMinor)}; policy is ${label(data.status).toLowerCase()}`)
      qc.invalidateQueries({ queryKey: ['policy', policy.id] })
      qc.invalidateQueries({ queryKey: keys.policies })
      setOpen(false)
    },
    onError: () => setKey(idempotencyKey(`pay-${policy.id}`)),
  })
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Wallet /> Pay renewal
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Pay the renewal premium</DialogTitle>
          <DialogDescription>
            The policy is in grace until {date(policy.graceUntil)}. Paying makes it active again.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="paytok">Payment token</Label>
          <Input id="paytok" value={token} onChange={(e) => setToken(e.target.value)} />
        </div>
        {pay.error && (
          <Alert variant="destructive">
            <AlertDescription>{errorMessage(pay.error).detail}</AlertDescription>
          </Alert>
        )}
        <DialogFooter>
          <Button onClick={() => pay.mutate()} disabled={pay.isPending || !token.trim()}>
            {pay.isPending && <Loader2 className="animate-spin" />} Pay
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function PolicyDetailPage() {
  const { id = '' } = useParams()
  const policy = usePolicy(id)
  if (policy.isPending) return <LoadingState rows={8} />
  if (policy.error) return <ErrorState error={policy.error} onRetry={() => policy.refetch()} />
  const p = policy.data
  const inForce = p.status === 'ACTIVE' || p.status === 'GRACE'

  return (
    <>
      <PageHeader
        title={p.number}
        description={
          <>
            {p.holderName} · {p.holderEmail} · <Link to={`/products/${p.productId}`} className="hover:underline">{p.productId}</Link>
          </>
        }
        actions={
          <>
            <Button variant="outline" onClick={() => openSchedule(p.id)}>
              <FileDown /> Schedule
            </Button>
            {inForce && p.cover && <EndorseDialog key={p.lockVersion} policy={p} />}
            {p.status === 'GRACE' && <PayDialog policy={p} />}
            {inForce && (
              <Button asChild variant="outline">
                <Link to={`/claims/new?policy=${p.id}`}>
                  <FilePlus2 /> File a claim
                </Link>
              </Button>
            )}
          </>
        }
      />
      <Card>
        <CardContent>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Field label="Status">
              <StatusBadge status={p.status} />
            </Field>
            <Field label="Term">
              {date(p.termStart)} – {date(p.termEnd)}
            </Field>
            <Field label="Grace until">{date(p.graceUntil)}</Field>
            <Field label="Annual premium">{money(p.cover?.annualPremiumMinor)}</Field>
          </dl>
        </CardContent>
      </Card>
      <Tabs defaultValue="cover">
        <TabsList className="max-w-full">
          <TabsTrigger value="cover">Cover</TabsTrigger>
          <TabsTrigger value="history">
            <HistoryIcon /> History
          </TabsTrigger>
          <TabsTrigger value="payments">Payments</TabsTrigger>
          <TabsTrigger value="renewals">Renewals</TabsTrigger>
        </TabsList>
        <TabsContent value="cover" className="mt-4">
          <CoverAsOf policy={p} />
        </TabsContent>
        <TabsContent value="history" className="mt-4">
          <HistoryTab id={p.id} />
        </TabsContent>
        <TabsContent value="payments" className="mt-4">
          <PaymentsTab id={p.id} />
        </TabsContent>
        <TabsContent value="renewals" className="mt-4">
          <RenewalsTab id={p.id} />
        </TabsContent>
      </Tabs>
    </>
  )
}
