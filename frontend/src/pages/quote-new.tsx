import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { useMutation } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { EmptyState, ErrorState, LoadingState, PageHeader, errorMessage } from '@/components/states'
import { send } from '@/lib/api'
import { sellsPolicies, useMe } from '@/lib/auth'
import { label, toMinor } from '@/lib/format'
import { useProduct, useProducts } from '@/lib/queries'
import type { ProductVersion, Quote } from '@/lib/types'

/** Numeric factors are banded; show the range the bands cover as a hint. */
function bandHint(p: ProductVersion, key: string): string {
  const bands = p.rating.bandFactors[key]?.bands ?? []
  const max = bands.filter((b) => b.upTo !== null).map((b) => b.upTo as number)
  if (max.length === 0) return ''
  const open = bands.some((b) => b.upTo === null)
  return open ? `Bands up to ${Math.max(...max)} and above` : `Rated up to ${Math.max(...max)}`
}

function QuoteForm({ product }: { product: ProductVersion }) {
  const me = useMe()
  const navigate = useNavigate()
  const agent = sellsPolicies(me.role)
  const numericKeys = Object.keys(product.rating.bandFactors)
  const categoryKeys = Object.keys(product.rating.categoryFactors)

  const [holderSubject, setHolderSubject] = useState('')
  const [holderName, setHolderName] = useState('')
  const [holderEmail, setHolderEmail] = useState(agent ? '' : me.subject.includes('@') ? me.subject : '')
  const [sumInsured, setSumInsured] = useState('')
  const [numeric, setNumeric] = useState<Record<string, string>>({})
  const [categorical, setCategorical] = useState<Record<string, string>>({})
  const [riders, setRiders] = useState<string[]>([])
  const [formError, setFormError] = useState<string | null>(null)

  const create = useMutation({
    mutationFn: (body: unknown) => send<Quote>('POST', '/v1/quotes', body),
    onSuccess: (q) => {
      toast.success('Quote ready')
      navigate(`/quotes/${q.id}`)
    },
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    setFormError(null)
    const si = toMinor(sumInsured)
    if (!si) return setFormError('Enter a sum insured greater than zero.')
    const num: Record<string, number> = {}
    for (const k of numericKeys) {
      const v = Number(numeric[k])
      if (numeric[k] === undefined || numeric[k] === '' || !Number.isFinite(v)) return setFormError(`Enter ${label(k).toLowerCase()}.`)
      num[k] = v
    }
    for (const k of categoryKeys) if (!categorical[k]) return setFormError(`Choose ${label(k).toLowerCase()}.`)
    create.mutate({
      productId: product.productId,
      holderSubject: agent ? holderSubject.trim() : undefined,
      holderName: holderName.trim(),
      holderEmail: holderEmail.trim(),
      inputs: { sumInsuredMinor: si, numeric: num, categorical, riders },
    })
  }

  return (
    <form onSubmit={submit}>
      <Card>
        <CardHeader>
          <CardTitle>{product.name}</CardTitle>
          <CardDescription>
            Priced on version {product.version}. The API rates the quote and keeps a line-by-line breakdown.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <fieldset className="grid gap-4 sm:grid-cols-2">
            <legend className="mb-2 text-sm font-medium">Policy holder</legend>
            {agent && (
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="holderSubject">Customer identity (token subject)</Label>
                <Input id="holderSubject" value={holderSubject} onChange={(e) => setHolderSubject(e.target.value)} required />
                <p className="text-xs text-muted-foreground">Agents and managers quote on behalf of a customer.</p>
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="holderName">Full name</Label>
              <Input id="holderName" value={holderName} onChange={(e) => setHolderName(e.target.value)} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="holderEmail">Email</Label>
              <Input id="holderEmail" type="email" value={holderEmail} onChange={(e) => setHolderEmail(e.target.value)} required />
            </div>
          </fieldset>

          <fieldset className="grid gap-4 sm:grid-cols-2">
            <legend className="mb-2 text-sm font-medium">Rating inputs</legend>
            <div className="space-y-2">
              <Label htmlFor="sumInsured">Sum insured (₹)</Label>
              <Input id="sumInsured" inputMode="decimal" value={sumInsured} onChange={(e) => setSumInsured(e.target.value)} required />
            </div>
            {numericKeys.map((k) => (
              <div key={k} className="space-y-2">
                <Label htmlFor={`n-${k}`}>{label(k)}</Label>
                <Input
                  id={`n-${k}`}
                  type="number"
                  min={0}
                  step="any"
                  value={numeric[k] ?? ''}
                  onChange={(e) => setNumeric({ ...numeric, [k]: e.target.value })}
                  required
                />
                <p className="text-xs text-muted-foreground">{bandHint(product, k)}</p>
              </div>
            ))}
            {categoryKeys.map((k) => (
              <div key={k} className="space-y-2">
                <Label>{label(k)}</Label>
                <Select value={categorical[k] ?? ''} onValueChange={(v) => setCategorical({ ...categorical, [k]: v })}>
                  <SelectTrigger className="w-full" aria-label={label(k)}>
                    <SelectValue placeholder={`Choose ${label(k).toLowerCase()}`} />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.keys(product.rating.categoryFactors[k]).map((c) => (
                      <SelectItem key={c} value={c}>
                        {label(c)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ))}
          </fieldset>

          {product.riders.length > 0 && (
            <fieldset className="space-y-3">
              <legend className="mb-2 text-sm font-medium">Riders</legend>
              {product.riders.map((r) => (
                <label key={r.code} className="flex items-center gap-3 text-sm">
                  <Checkbox
                    checked={riders.includes(r.code)}
                    onCheckedChange={(c) => setRiders(c ? [...riders, r.code] : riders.filter((x) => x !== r.code))}
                  />
                  <span className="flex-1">{r.name}</span>
                  <span className="tabular-nums text-muted-foreground">+{r.loadingPct}%</span>
                </label>
              ))}
            </fieldset>
          )}

          {(formError || create.error) && (
            <Alert variant="destructive">
              <AlertDescription>{formError ?? errorMessage(create.error).detail}</AlertDescription>
            </Alert>
          )}
        </CardContent>
        <CardFooter>
          <Button type="submit" className="ml-auto" disabled={create.isPending}>
            {create.isPending && <Loader2 className="animate-spin" />} Get quote
          </Button>
        </CardFooter>
      </Card>
    </form>
  )
}

export function NewQuotePage() {
  const me = useMe()
  const [params, setParams] = useSearchParams()
  const products = useProducts()
  const productId = params.get('product') ?? undefined
  const product = useProduct(productId)

  const ids = useMemo(() => products.data?.map((p) => p.productId) ?? [], [products.data])
  useEffect(() => {
    if (!productId && ids.length > 0) setParams({ product: ids[0] }, { replace: true })
  }, [productId, ids, setParams])

  if (me.role === 'ASSESSOR') {
    return (
      <EmptyState title="Assessors don't quote">
        Quotes are made by customers for themselves, or by agents and managers for a customer.
      </EmptyState>
    )
  }

  return (
    <>
      <PageHeader
        title="New quote"
        description="Choose a product and fill in the rating inputs it asks for."
        actions={
          products.data &&
          products.data.length > 0 && (
            <Select value={productId ?? ''} onValueChange={(v) => setParams({ product: v })}>
              <SelectTrigger className="w-64" aria-label="Product">
                <SelectValue placeholder="Choose a product" />
              </SelectTrigger>
              <SelectContent>
                {products.data.map((p) => (
                  <SelectItem key={p.productId} value={p.productId}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )
        }
      />
      {products.isPending ? (
        <LoadingState rows={6} />
      ) : products.error ? (
        <ErrorState error={products.error} onRetry={() => products.refetch()} />
      ) : products.data.length === 0 ? (
        <EmptyState title="No products to quote">Nothing has been published yet.</EmptyState>
      ) : product.isPending ? (
        <LoadingState rows={6} />
      ) : product.error ? (
        <ErrorState error={product.error} onRetry={() => product.refetch()} />
      ) : (
        <QuoteForm key={product.data.productId + product.data.version} product={product.data} />
      )}
    </>
  )
}
