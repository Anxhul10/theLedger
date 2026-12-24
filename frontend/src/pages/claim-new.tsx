import { useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Loader2, Plus, Trash2, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { EmptyState, ErrorState, LoadingState, PageHeader, errorMessage } from '@/components/states'
import { idempotencyKey, request, send, uploadToPresigned } from '@/lib/api'
import { useMe } from '@/lib/auth'
import { bytes, fromLocalInput, label, money, toLocalInput, toMinor } from '@/lib/format'
import { keys, usePolicies, usePolicy } from '@/lib/queries'
import { PARTY_TYPES, type ClaimView, type FnolResult, type PartyType } from '@/lib/types'

type UploadState = { name: string; state: 'pending' | 'uploading' | 'done' | 'failed'; error?: string }

export function NewClaimPage() {
  const me = useMe()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [params] = useSearchParams()
  const policies = usePolicies()
  const [policyId, setPolicyId] = useState(params.get('policy') ?? '')
  const policy = usePolicy(policyId || undefined)

  const [coverageCode, setCoverageCode] = useState('')
  const [lossAt, setLossAt] = useState(() => toLocalInput(new Date()))
  const [claimed, setClaimed] = useState('')
  const [description, setDescription] = useState('')
  const [payoutToken, setPayoutToken] = useState('')
  const [parties, setParties] = useState<{ type: PartyType; value: string }[]>([])
  const [files, setFiles] = useState<File[]>([])
  const [uploads, setUploads] = useState<UploadState[]>([])
  const [formError, setFormError] = useState<string | null>(null)
  const [key, setKey] = useState(() => idempotencyKey('fnol'))

  const fnol = useMutation({
    mutationFn: async (body: unknown) => {
      const { data } = await request<FnolResult>('/v1/claims', { method: 'POST', headers: { 'Idempotency-Key': key }, body })
      // Upload each declared document to its presigned URL, then tell the API it arrived. The last one
      // triggers triage, so the final claim view may already be settled or with an assessor.
      let latest: ClaimView = data.claim
      const states: UploadState[] = data.uploads.map((u) => ({ name: u.fileName, state: 'pending' }))
      setUploads([...states])
      for (let i = 0; i < data.uploads.length; i++) {
        const u = data.uploads[i]
        const file = files[i]?.name === u.fileName ? files[i] : files.find((f) => f.name === u.fileName)
        if (!file) {
          states[i] = { ...states[i], state: 'failed', error: 'file not found' }
          continue
        }
        states[i] = { ...states[i], state: 'uploading' }
        setUploads([...states])
        try {
          await uploadToPresigned(u.url, u.headers, file)
          latest = await send<ClaimView>('POST', `/v1/claims/${data.claim.id}/documents/${u.documentId}/uploaded`)
          states[i] = { ...states[i], state: 'done' }
        } catch (e) {
          states[i] = { ...states[i], state: 'failed', error: errorMessage(e).detail }
        }
        setUploads([...states])
      }
      return { claim: latest, failed: states.filter((s) => s.state === 'failed').length }
    },
    onSuccess: ({ claim, failed }) => {
      qc.invalidateQueries({ queryKey: ['claims'] })
      qc.setQueryData(keys.claim(claim.id), undefined)
      if (failed) toast.warning(`Claim ${claim.number} filed, but ${failed} upload(s) failed. Retry them from the claim.`)
      else toast.success(`Claim ${claim.number} filed: ${label(claim.status)}`)
      navigate(`/claims/${claim.id}`)
    },
    onError: () => setKey(idempotencyKey('fnol')),
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    setFormError(null)
    const amount = toMinor(claimed)
    if (!policyId) return setFormError('Choose a policy.')
    if (!coverageCode) return setFormError('Choose the coverage the claim is under.')
    if (!amount) return setFormError('Enter the amount claimed.')
    fnol.mutate({
      policyId,
      coverageCode,
      lossAt: fromLocalInput(lossAt),
      claimedMinor: amount,
      description: description.trim(),
      parties: parties.filter((p) => p.value.trim()).map((p) => ({ type: p.type, value: p.value.trim() })),
      payoutToken: payoutToken.trim(),
      documents: files.map((f) => ({ fileName: f.name, contentType: f.type || 'application/octet-stream', sizeBytes: f.size })),
    })
  }

  if (me.role === 'ASSESSOR') {
    return <EmptyState title="Assessors don't file claims">Claims are reported by the policy holder, their agent or a manager.</EmptyState>
  }
  if (policies.isPending) return <LoadingState rows={6} />
  if (policies.error) return <ErrorState error={policies.error} onRetry={() => policies.refetch()} />

  const inForce = policies.data.filter((p) => p.status === 'ACTIVE' || p.status === 'GRACE')
  const listed = inForce.some((p) => p.id === policyId)
  const coverages = policy.data?.cover?.coverage.coverages ?? []

  return (
    <>
      <PageHeader title="File a claim" description="Report a loss. The documents you attach are uploaded straight to storage." />
      {inForce.length === 0 && !policyId ? (
        <EmptyState title="No policy in force">You need an active policy to file a claim.</EmptyState>
      ) : (
        <form onSubmit={submit}>
          <Card>
            <CardHeader>
              <CardTitle>First notice of loss</CardTitle>
              <CardDescription>Triage runs as soon as the last document is uploaded.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Policy</Label>
                  <Select
                    value={policyId}
                    onValueChange={(v) => {
                      setPolicyId(v)
                      setCoverageCode('')
                    }}
                  >
                    <SelectTrigger className="w-full" aria-label="Policy">
                      <SelectValue placeholder="Choose a policy" />
                    </SelectTrigger>
                    <SelectContent>
                      {!listed && policyId && policy.data && <SelectItem value={policyId}>{policy.data.number}</SelectItem>}
                      {inForce.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.number} · {p.holderName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Coverage</Label>
                  <Select value={coverageCode} onValueChange={setCoverageCode} disabled={!policy.data}>
                    <SelectTrigger className="w-full" aria-label="Coverage">
                      <SelectValue placeholder={policyId && policy.isPending ? 'Loading…' : 'Choose a coverage'} />
                    </SelectTrigger>
                    <SelectContent>
                      {coverages.map((c) => (
                        <SelectItem key={c.code} value={c.code}>
                          {c.name} (limit {money(c.limitMinor)})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {policy.error && <p className="text-xs text-destructive">{errorMessage(policy.error).detail}</p>}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="lossAt">When did the loss happen?</Label>
                  <Input id="lossAt" type="datetime-local" value={lossAt} onChange={(e) => setLossAt(e.target.value)} required />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="claimed">Amount claimed (₹)</Label>
                  <Input id="claimed" inputMode="decimal" value={claimed} onChange={(e) => setClaimed(e.target.value)} required />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="description">What happened?</Label>
                  <Textarea id="description" value={description} onChange={(e) => setDescription(e.target.value)} required />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="payout">Payout token</Label>
                  <Input id="payout" value={payoutToken} onChange={(e) => setPayoutToken(e.target.value)} required />
                  <p className="text-xs text-muted-foreground">
                    Where the settlement is paid. Normally issued by the payment provider; the test gateway declines
                    tokens starting with <code>tok_decline</code>.
                  </p>
                </div>
              </div>

              <fieldset className="space-y-3">
                <legend className="text-sm font-medium">Parties involved (optional)</legend>
                <p className="text-xs text-muted-foreground">
                  Phone numbers, bank accounts, devices, garages or hospitals. The API stores them only as keyed
                  hashes, for fraud-ring detection.
                </p>
                {parties.map((p, i) => (
                  <div key={i} className="flex gap-2">
                    <Select
                      value={p.type}
                      onValueChange={(v) => setParties(parties.map((x, j) => (j === i ? { ...x, type: v as PartyType } : x)))}
                    >
                      <SelectTrigger className="w-40" aria-label="Party type">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PARTY_TYPES.map((t) => (
                          <SelectItem key={t} value={t}>
                            {label(t)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Input
                      value={p.value}
                      aria-label="Party value"
                      onChange={(e) => setParties(parties.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))}
                    />
                    <Button type="button" variant="ghost" size="icon" aria-label="Remove party" onClick={() => setParties(parties.filter((_, j) => j !== i))}>
                      <Trash2 />
                    </Button>
                  </div>
                ))}
                <Button type="button" variant="outline" size="sm" onClick={() => setParties([...parties, { type: 'PHONE', value: '' }])}>
                  <Plus /> Add party
                </Button>
              </fieldset>

              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Documents</legend>
                <Input type="file" multiple onChange={(e) => setFiles(Array.from(e.target.files ?? []))} aria-label="Documents" />
                {files.length > 0 && (
                  <ul className="space-y-1 text-sm">
                    {files.map((f, i) => {
                      const u = uploads[i]
                      return (
                        <li key={i} className="flex items-center gap-2">
                          {u?.state === 'done' && <CheckCircle2 className="size-4 text-emerald-600" />}
                          {u?.state === 'failed' && <XCircle className="size-4 text-destructive" />}
                          {u?.state === 'uploading' && <Loader2 className="size-4 animate-spin" />}
                          <span className="truncate">{f.name}</span>
                          <span className="text-muted-foreground">{bytes(f.size)}</span>
                          {u?.error && <span className="text-xs text-destructive">{u.error}</span>}
                        </li>
                      )
                    })}
                  </ul>
                )}
                <p className="text-xs text-muted-foreground">
                  The product decides how many documents a claim needs; until that many are uploaded the claim waits
                  in FNOL. Documents are declared now and can&apos;t be added later, but a failed upload can be retried
                  from the claim. Each file must be non-empty and within the storage size limit (10 MB by default).
                </p>
              </fieldset>

              {(formError || fnol.error) && (
                <Alert variant="destructive">
                  <AlertDescription>{formError ?? errorMessage(fnol.error).detail}</AlertDescription>
                </Alert>
              )}
            </CardContent>
            <CardFooter>
              <Button type="submit" className="ml-auto" disabled={fnol.isPending}>
                {fnol.isPending && <Loader2 className="animate-spin" />} File claim
              </Button>
            </CardFooter>
          </Card>
        </form>
      )}
    </>
  )
}
