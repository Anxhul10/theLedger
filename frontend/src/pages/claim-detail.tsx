import { useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { BadgeCheck, CheckCircle2, Circle, Gavel, Loader2, Send, Upload as UploadIcon, Wallet } from 'lucide-react'
import { toast } from 'sonner'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { ErrorState, Field, LoadingState, PageHeader, errorMessage } from '@/components/states'
import { StatusBadge } from '@/components/status-badge'
import { idempotencyKey, request, send, uploadToPresigned } from '@/lib/api'
import { useMe, worksClaims } from '@/lib/auth'
import { bytes, dateTime, label, money, toMinor } from '@/lib/format'
import { keys, useClaim } from '@/lib/queries'
import type { ApproveResult, ClaimDocument, ClaimView, Upload } from '@/lib/types'

function useClaimAction<T>(claim: ClaimView, fn: (vars: T) => Promise<ClaimView>, success: (c: ClaimView) => string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: (c) => {
      qc.setQueryData(keys.claim(claim.id), c)
      qc.invalidateQueries({ queryKey: ['claims'] })
      toast.success(success(c))
    },
    onError: (e) => toast.error(errorMessage(e).detail),
  })
}

function DocumentRow({ claim, doc }: { claim: ClaimView; doc: ClaimDocument }) {
  const input = useRef<HTMLInputElement>(null)
  const upload = useClaimAction<File>(
    claim,
    async (file) => {
      if (file.size !== doc.sizeBytes) {
        throw new Error(`This document was declared as ${bytes(doc.sizeBytes)}; the chosen file is ${bytes(file.size)}.`)
      }
      const u = await send<Upload>('POST', `/v1/claims/${claim.id}/documents/${doc.id}/upload-url`)
      await uploadToPresigned(u.url, u.headers, file)
      return send<ClaimView>('POST', `/v1/claims/${claim.id}/documents/${doc.id}/uploaded`)
    },
    (c) => `${doc.fileName} uploaded; claim is ${label(c.status).toLowerCase()}`,
  )
  return (
    <li className="flex flex-wrap items-center gap-2 py-2 text-sm">
      {doc.uploaded ? <CheckCircle2 className="size-4 text-emerald-600" /> : <Circle className="size-4 text-muted-foreground" />}
      <span className="min-w-0 flex-1 truncate">{doc.fileName}</span>
      <span className="text-muted-foreground">{bytes(doc.sizeBytes)}</span>
      {!doc.uploaded && (
        <>
          <input
            ref={input}
            type="file"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) upload.mutate(f)
              e.target.value = ''
            }}
          />
          <Button size="sm" variant="outline" disabled={upload.isPending} onClick={() => input.current?.click()}>
            {upload.isPending ? <Loader2 className="animate-spin" /> : <UploadIcon />} Upload
          </Button>
        </>
      )}
    </li>
  )
}

function AssessForm({ claim }: { claim: ClaimView }) {
  const [amount, setAmount] = useState(claim.assessedMinor ? String(claim.assessedMinor / 100) : String(claim.claimedMinor / 100))
  const [outcome, setOutcome] = useState<'APPROVE' | 'INVESTIGATE' | 'REJECT'>('APPROVE')
  const [note, setNote] = useState('')
  const assess = useClaimAction<void>(
    claim,
    () => {
      const minor = toMinor(amount)
      if (minor === null) throw new Error('Enter the assessed amount.')
      return send<ClaimView>('POST', `/v1/claims/${claim.id}/assess`, { assessedMinor: minor, outcome, note: note.trim() || undefined })
    },
    (c) => `Assessed; claim is ${label(c.status).toLowerCase()}`,
  )
  function submit(e: FormEvent) {
    e.preventDefault()
    assess.mutate()
  }
  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="space-y-2">
        <Label htmlFor="assessed">Assessed amount (₹)</Label>
        <Input id="assessed" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </div>
      <div className="space-y-2">
        <Label>Outcome</Label>
        <Select value={outcome} onValueChange={(v) => setOutcome(v as typeof outcome)}>
          <SelectTrigger className="w-full" aria-label="Outcome">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="APPROVE">Recommend approval</SelectItem>
            <SelectItem value="INVESTIGATE">Send to investigation</SelectItem>
            <SelectItem value="REJECT">Reject</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="note">Note</Label>
        <Textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <Button type="submit" disabled={assess.isPending} className="w-full">
        {assess.isPending ? <Loader2 className="animate-spin" /> : <Gavel />} Record assessment
      </Button>
    </form>
  )
}

function StaffActions({ claim }: { claim: ClaimView }) {
  const qc = useQueryClient()
  const [payoutToken, setPayoutToken] = useState('')
  const [approveKey, setApproveKey] = useState(() => idempotencyKey(`approve-${claim.id}`))

  const triage = useClaimAction<void>(claim, () => send<ClaimView>('POST', `/v1/claims/${claim.id}/triage`), (c) => `Triaged: ${label(c.status)}`)
  const settle = useClaimAction<void>(
    claim,
    () => send<ClaimView>('POST', `/v1/claims/${claim.id}/settle`, payoutToken.trim() ? { payoutToken: payoutToken.trim() } : undefined),
    (c) => `Settled ${money(c.settlement?.amountMinor)}`,
  )
  const approve = useMutation({
    mutationFn: () =>
      request<ApproveResult>(`/v1/claims/${claim.id}/approve`, { method: 'POST', headers: { 'Idempotency-Key': approveKey } }),
    onSuccess: ({ data, status }) => {
      qc.setQueryData(keys.claim(claim.id), data.claim)
      qc.invalidateQueries({ queryKey: ['claims'] })
      if (status === 202) toast.info(`Sign-off recorded; still needs ${label(data.pendingAuthority ?? 'more authority').toLowerCase()} approval`)
      else toast.success('Claim approved')
      setApproveKey(idempotencyKey(`approve-${claim.id}`))
    },
    onError: (e) => {
      toast.error(errorMessage(e).detail)
      setApproveKey(idempotencyKey(`approve-${claim.id}`))
    },
  })

  const open = claim.status === 'ASSESSMENT' || claim.status === 'INVESTIGATION'
  const payable = claim.status === 'APPROVED' || claim.status === 'STP_APPROVED'
  if (!open && !payable && claim.status !== 'FNOL') return null

  return (
    <Card>
      <CardHeader>
        <CardTitle>Work this claim</CardTitle>
        <CardDescription>Actions the claim&apos;s current status allows. The API checks your authority.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {claim.status === 'FNOL' && (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">
              Triage now, without waiting for documents. A claim triaged early can&apos;t settle straight through.
            </p>
            <Button onClick={() => triage.mutate()} disabled={triage.isPending} className="w-full">
              {triage.isPending ? <Loader2 className="animate-spin" /> : <Send />} Triage now
            </Button>
          </div>
        )}
        {open && <AssessForm claim={claim} />}
        {open && (claim.assessedMinor ?? 0) > 0 && (
          <Button variant="secondary" onClick={() => approve.mutate()} disabled={approve.isPending} className="w-full">
            {approve.isPending ? <Loader2 className="animate-spin" /> : <BadgeCheck />} Approve {money(claim.assessedMinor)}
          </Button>
        )}
        {payable && (
          <div className="space-y-2">
            <Label htmlFor="newPayout">New payout token (only if the last payout was declined)</Label>
            <Input id="newPayout" value={payoutToken} onChange={(e) => setPayoutToken(e.target.value)} />
            <Button onClick={() => settle.mutate()} disabled={settle.isPending} className="w-full">
              {settle.isPending ? <Loader2 className="animate-spin" /> : <Wallet />} Settle {money(claim.approvedMinor)}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export function ClaimDetailPage() {
  const { id } = useParams()
  const me = useMe()
  const claim = useClaim(id)
  if (claim.isPending) return <LoadingState rows={8} />
  if (claim.error) return <ErrorState error={claim.error} onRetry={() => claim.refetch()} />
  const c = claim.data
  const staff = worksClaims(me.role)
  const uploaded = c.documents?.filter((d) => d.uploaded).length ?? 0

  return (
    <>
      <PageHeader
        title={`Claim ${c.number}`}
        description={
          <>
            {label(c.coverageCode)} · loss {dateTime(c.lossAt)} · <Link to={`/policies/${c.policyId}`} className="hover:underline">open policy</Link>
          </>
        }
        actions={<StatusBadge status={c.status} className="text-sm" />}
      />
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card>
            <CardContent>
              <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <Field label="Claimed">{money(c.claimedMinor)}</Field>
                <Field label="Reserve">{money(c.reserveMinor)}</Field>
                <Field label="Assessed">{money(c.assessedMinor)}</Field>
                <Field label="Approved">{money(c.approvedMinor)}</Field>
                <Field label="Reported">{dateTime(c.reportedAt)}</Field>
                <Field label="Straight through">{c.straightThrough === null ? '—' : c.straightThrough ? 'Yes' : 'No'}</Field>
                <Field label="Documents">
                  {uploaded} of {c.documentsRequired} required
                </Field>
                <Field label="Settled">{dateTime(c.settledAt)}</Field>
                {staff && <Field label="Fraud score">{c.fraudScore === null ? '—' : c.fraudScore.toFixed(2)}</Field>}
                {staff && <Field label="Assessed by">{c.assessedBy ?? '—'}</Field>}
              </dl>
            </CardContent>
          </Card>

          {c.triageReasons && c.triageReasons.length > 0 && (
            <Alert>
              <AlertTitle>{c.straightThrough ? 'Triage result' : 'Why it needs a person'}</AlertTitle>
              <AlertDescription>
                <ul className="list-disc pl-4">
                  {c.triageReasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          )}
          {staff && c.fraudReasons && c.fraudReasons.length > 0 && (
            <Alert variant="destructive">
              <AlertTitle>Fraud signals</AlertTitle>
              <AlertDescription>
                <ul className="list-disc pl-4">
                  {c.fraudReasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Timeline</CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="relative space-y-4 border-l pl-6">
                {(c.history ?? []).map((t, i) => (
                  <li key={i}>
                    <span className="absolute -left-1.5 mt-1.5 size-3 rounded-full border bg-background" />
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={t.to} />
                      <span className="text-xs text-muted-foreground">{dateTime(t.at)}</span>
                    </div>
                    <p className="mt-1 text-sm">
                      <span className="text-muted-foreground">by</span> {t.actor}
                      {t.note && <span className="text-muted-foreground"> · {t.note}</span>}
                    </p>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          {staff && <StaffActions claim={c} />}
          <Card>
            <CardHeader>
              <CardTitle>Documents</CardTitle>
              <CardDescription>Stored in object storage; uploads use short-lived links.</CardDescription>
            </CardHeader>
            <CardContent>
              {c.documents && c.documents.length > 0 ? (
                <ul className="divide-y">
                  {c.documents.map((d) => (
                    <DocumentRow key={d.id} claim={c} doc={d} />
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No documents were declared for this claim.</p>
              )}
            </CardContent>
          </Card>
          {c.approvals && c.approvals.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Sign-offs</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-1 text-sm">
                  {c.approvals.map((a, i) => (
                    <li key={i} className="flex justify-between gap-2">
                      <span className="truncate">{a.approver}</span>
                      <span className="text-muted-foreground">{label(a.authority)}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
          {c.settlement && (
            <Card>
              <CardHeader>
                <CardTitle>Settlement</CardTitle>
              </CardHeader>
              <CardContent>
                <dl className="grid grid-cols-2 gap-4">
                  <Field label="Paid">{money(c.settlement.amountMinor)}</Field>
                  <Field label="On">{dateTime(c.settlement.at)}</Field>
                  <Field label="Reference">{c.settlement.gatewayRef}</Field>
                  <Field label="By">{c.settlement.settledBy}</Field>
                </dl>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </>
  )
}
