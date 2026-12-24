import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Calculator, Loader2, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { ErrorState, Field, LoadingState, PageHeader, errorMessage } from '@/components/states'
import { send } from '@/lib/api'
import { useMe } from '@/lib/auth'
import { date, label, money } from '@/lib/format'
import { keys, useProduct, useProductVersion } from '@/lib/queries'
import type { ProductVersion } from '@/lib/types'

function PublishDialog({ product }: { product: ProductVersion }) {
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const draft = () => {
    const { productId, line, name, coverages, riders, rating, claimRules } = product
    return JSON.stringify({ productId, line, name, coverages, riders, rating, claimRules }, null, 2)
  }
  const [text, setText] = useState(draft)
  const [parseError, setParseError] = useState<string | null>(null)
  const publish = useMutation({
    mutationFn: (body: unknown) => send<ProductVersion>('POST', '/v1/products', body),
    onSuccess: (p) => {
      toast.success(`Published ${p.productId} version ${p.version}`)
      qc.invalidateQueries({ queryKey: keys.products })
      qc.invalidateQueries({ queryKey: ['product', p.productId] })
      setOpen(false)
    },
  })

  function submit() {
    setParseError(null)
    let body: unknown
    try {
      body = JSON.parse(text)
    } catch (e) {
      setParseError(`Not valid JSON: ${(e as Error).message}`)
      return
    }
    publish.mutate(body)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (o) {
          setText(draft())
          publish.reset()
          setParseError(null)
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline">
          <Upload /> Publish new version
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Publish a new version of {product.productId}</DialogTitle>
          <DialogDescription>
            Edit the definition and publish. Versions are immutable; existing quotes and policies keep the version
            they were priced with. The API validates everything.
          </DialogDescription>
        </DialogHeader>
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="h-96 font-mono text-xs"
          spellCheck={false}
          aria-label="Product definition (JSON)"
        />
        {(parseError || publish.error) && (
          <Alert variant="destructive">
            <AlertDescription>{parseError ?? errorMessage(publish.error).detail}</AlertDescription>
          </Alert>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={publish.isPending}>
            {publish.isPending && <Loader2 className="animate-spin" />} Publish
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ProductBody({ p }: { p: ProductVersion }) {
  const r = p.rating
  const rules = p.claimRules
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>Coverages</CardTitle>
          <CardDescription>Per-claim limits are capped at the policy&apos;s sum insured.</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Code</TableHead>
                <TableHead>Name</TableHead>
                <TableHead className="text-right">Limit</TableHead>
                <TableHead className="text-right">Deductible</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {p.coverages.map((c) => (
                <TableRow key={c.code}>
                  <TableCell className="font-mono text-xs">{c.code}</TableCell>
                  <TableCell>{c.name}</TableCell>
                  <TableCell className="text-right tabular-nums">{money(c.limitMinor)}</TableCell>
                  <TableCell className="text-right tabular-nums">{money(c.deductibleMinor)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Riders</CardTitle>
        </CardHeader>
        <CardContent>
          {p.riders.length === 0 ? (
            <p className="text-sm text-muted-foreground">This product has no riders.</p>
          ) : (
            <ul className="divide-y text-sm">
              {p.riders.map((rd) => (
                <li key={rd.code} className="flex justify-between gap-2 py-2">
                  <span>{rd.name}</span>
                  <span className="tabular-nums text-muted-foreground">+{rd.loadingPct}%</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Claim rules</CardTitle>
          <CardDescription>When a claim may settle straight through.</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-2 gap-4">
            <Field label="Straight-through limit">{money(rules.stpLimitMinor)}</Field>
            <Field label="Waiting period">{rules.minPolicyAgeDays} days</Field>
            <Field label="Report within">{rules.maxReportDelayDays} days</Field>
            <Field label="Prior-claim window">{rules.priorClaimWindowDays} days</Field>
            <Field label="Documents required">{rules.documentsRequired}</Field>
            <Field label="Fraud score: STP / investigate">
              {rules.stpMaxFraudScore} / {rules.investigateFraudScore}
            </Field>
          </dl>
        </CardContent>
      </Card>

      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>Rating table</CardTitle>
          <CardDescription>
            Minimum premium {money(r.minPremiumMinor)}, tax {r.taxPct}%. Base rate is per 1,000 of sum insured, banded
            by sum insured in rupees.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          <BandList title="Base rate per mille" bands={r.baseRatePerMille.bands} />
          {Object.entries(r.bandFactors).map(([k, t]) => (
            <BandList key={k} title={`${label(k)} factor`} bands={t.bands} />
          ))}
          {Object.entries(r.categoryFactors).map(([k, m]) => (
            <div key={k}>
              <p className="mb-2 text-sm font-medium">{label(k)} factor</p>
              <ul className="space-y-1 text-sm">
                {Object.entries(m).map(([cat, v]) => (
                  <li key={cat} className="flex justify-between">
                    <span>{cat}</span>
                    <span className="tabular-nums text-muted-foreground">×{v}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}

function BandList({ title, bands }: { title: string; bands: { upTo: number | null; value: number }[] }) {
  return (
    <div>
      <p className="mb-2 text-sm font-medium">{title}</p>
      <ul className="space-y-1 text-sm">
        {bands.map((b, i) => (
          <li key={i} className="flex justify-between">
            <span>{b.upTo === null ? 'above' : `up to ${b.upTo.toLocaleString('en-IN')}`}</span>
            <span className="tabular-nums text-muted-foreground">{b.value}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function ProductDetailPage() {
  const { id = '' } = useParams()
  const me = useMe()
  const latest = useProduct(id)
  const [picked, setPicked] = useState<number | undefined>()
  const older = useProductVersion(id, picked !== latest.data?.version ? picked : undefined)

  if (latest.isPending) return <LoadingState rows={8} />
  if (latest.error) return <ErrorState error={latest.error} onRetry={() => latest.refetch()} />
  const product = latest.data
  const showing = picked && picked !== product.version ? older.data : product
  const canQuote = me.role !== 'ASSESSOR'

  return (
    <>
      <PageHeader
        title={product.name}
        description={
          <>
            <code>{product.productId}</code> · <Badge variant="outline">{label(product.line)}</Badge> · latest version{' '}
            {product.version}, published {date(product.createdAt)}
          </>
        }
        actions={
          <>
            {product.version > 1 && (
              <Select value={String(picked ?? product.version)} onValueChange={(v) => setPicked(Number(v))}>
                <SelectTrigger className="w-36" aria-label="Version">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Array.from({ length: product.version }, (_, i) => product.version - i).map((v) => (
                    <SelectItem key={v} value={String(v)}>
                      Version {v}
                      {v === product.version ? ' (latest)' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {me.role === 'MANAGER' && <PublishDialog product={product} />}
            {canQuote && (
              <Button asChild>
                <Link to={`/quotes/new?product=${product.productId}`}>
                  <Calculator /> Get a quote
                </Link>
              </Button>
            )}
          </>
        }
      />
      {older.isPending && picked && picked !== product.version ? (
        <LoadingState rows={8} />
      ) : older.error && picked !== product.version ? (
        <ErrorState error={older.error} onRetry={() => older.refetch()} />
      ) : (
        showing && <ProductBody p={showing} />
      )}
    </>
  )
}
