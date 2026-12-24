import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import { ArrowRight, Calculator, FilePlus2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState, ErrorState, PageHeader } from '@/components/states'
import { StatusBadge } from '@/components/status-badge'
import { useMe, worksClaims } from '@/lib/auth'
import { date, label, money } from '@/lib/format'
import { useAllPayments, useClaims, usePolicies, useProducts } from '@/lib/queries'
import { CLAIM_STATUSES, type ClaimView } from '@/lib/types'

const chartConfig = { count: { label: 'Claims', color: 'var(--chart-1)' } } satisfies ChartConfig

function Kpi({ title, value, hint, loading }: { title: string; value: ReactNode; hint?: ReactNode; loading?: boolean }) {
  return (
    <Card>
      <CardHeader>
        <CardDescription>{title}</CardDescription>
        <CardTitle className="text-2xl tabular-nums">{loading ? <Skeleton className="h-8 w-24" /> : value}</CardTitle>
      </CardHeader>
      {hint && <CardContent className="text-xs text-muted-foreground">{hint}</CardContent>}
    </Card>
  )
}

function ClaimsByStatus({ claims }: { claims: ClaimView[] }) {
  const data = CLAIM_STATUSES.map((s) => ({ status: label(s), count: claims.filter((c) => c.status === s).length })).filter((d) => d.count > 0)
  return (
    <ChartContainer config={chartConfig} className="h-56 w-full">
      <BarChart data={data} margin={{ left: 0, right: 12 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="status" tickLine={false} axisLine={false} interval={0} fontSize={11} />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} />
        <ChartTooltip content={<ChartTooltipContent />} />
        <Bar isAnimationActive={false} dataKey="count" fill="var(--color-count)" radius={4} />
      </BarChart>
    </ChartContainer>
  )
}

function ClaimList({ claims, empty }: { claims: ClaimView[]; empty: string }) {
  if (claims.length === 0) return <p className="py-6 text-center text-sm text-muted-foreground">{empty}</p>
  return (
    <ul className="divide-y">
      {claims.map((c) => (
        <li key={c.id} className="flex items-center gap-3 py-2 text-sm">
          <Link to={`/claims/${c.id}`} className="font-medium hover:underline">
            {c.number}
          </Link>
          <span className="hidden text-muted-foreground sm:inline">{label(c.coverageCode)}</span>
          <span className="ml-auto tabular-nums">{money(c.claimedMinor)}</span>
          <StatusBadge status={c.status} />
        </li>
      ))}
    </ul>
  )
}

function StaffDashboard() {
  const claims = useClaims()
  const products = useProducts()
  const list = claims.data ?? []
  const waiting = list.filter((c) => c.status === 'ASSESSMENT' || c.status === 'INVESTIGATION')
  const payable = list.filter((c) => c.status === 'APPROVED' || c.status === 'STP_APPROVED')
  const early = list.filter((c) => c.status === 'FNOL')

  return (
    <>
      <PageHeader title="Dashboard" description="The claims work queue, from the newest 200 claims." />
      {claims.error && <ErrorState error={claims.error} onRetry={() => claims.refetch()} />}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi title="Waiting for assessment" value={waiting.length} loading={claims.isPending} hint="In assessment or investigation" />
        <Kpi title="Ready to settle" value={payable.length} loading={claims.isPending} hint="Approved, not yet paid" />
        <Kpi title="Awaiting documents" value={early.length} loading={claims.isPending} hint="Still at first notice" />
        <Kpi title="Products" value={products.data?.length ?? 0} loading={products.isPending} />
      </div>
      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Needs a decision</CardTitle>
            <CardDescription>Oldest first.</CardDescription>
            <CardAction>
              <Button asChild variant="ghost" size="sm">
                <Link to="/claims?status=ASSESSMENT">
                  All <ArrowRight />
                </Link>
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent>
            {claims.isPending ? (
              <Skeleton className="h-32 w-full" />
            ) : (
              <ClaimList
                claims={[...waiting, ...payable].sort((a, b) => a.reportedAt.localeCompare(b.reportedAt)).slice(0, 8)}
                empty="Nothing is waiting for a decision."
              />
            )}
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Claims by status</CardTitle>
          </CardHeader>
          <CardContent>
            {claims.isPending ? <Skeleton className="h-56 w-full" /> : list.length === 0 ? <EmptyState title="No claims yet" /> : <ClaimsByStatus claims={list} />}
          </CardContent>
        </Card>
      </div>
    </>
  )
}

function HolderDashboard() {
  const me = useMe()
  const policies = usePolicies()
  const claims = useClaims()
  const payments = useAllPayments(policies.data)
  const inForce = (policies.data ?? []).filter((p) => p.status === 'ACTIVE' || p.status === 'GRACE')
  const openClaims = (claims.data ?? []).filter((c) => c.status !== 'SETTLED' && c.status !== 'REJECTED')
  const paid = payments.data.filter((p) => p.succeeded && p.amountMinor > 0).reduce((t, p) => t + p.amountMinor, 0)
  const nextEnd = inForce.map((p) => p.termEnd).sort()[0]
  const grace = inForce.filter((p) => p.status === 'GRACE')

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={me.role === 'AGENT' ? 'Policies you sold and their claims.' : 'Your cover at a glance.'}
        actions={
          <>
            <Button asChild variant="outline">
              <Link to="/claims/new">
                <FilePlus2 /> File a claim
              </Link>
            </Button>
            <Button asChild>
              <Link to="/quotes/new">
                <Calculator /> New quote
              </Link>
            </Button>
          </>
        }
      />
      {(policies.error || claims.error) && (
        <ErrorState error={policies.error ?? claims.error} onRetry={() => { policies.refetch(); claims.refetch() }} />
      )}
      {grace.length > 0 && (
        <Card className="border-amber-500/50">
          <CardHeader>
            <CardTitle>Renewal payment due</CardTitle>
            <CardDescription>
              {grace.map((p) => (
                <span key={p.id} className="mr-3">
                  <Link to={`/policies/${p.id}`} className="font-medium hover:underline">
                    {p.number}
                  </Link>{' '}
                  (grace until {date(p.graceUntil)})
                </span>
              ))}
            </CardDescription>
          </CardHeader>
        </Card>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi title="Policies in force" value={inForce.length} loading={policies.isPending} hint={`${policies.data?.length ?? 0} in total`} />
        <Kpi title="Open claims" value={openClaims.length} loading={claims.isPending} />
        <Kpi title="Premiums paid" value={money(paid)} loading={policies.isPending || payments.isPending} />
        <Kpi title="Next term ends" value={nextEnd ? date(nextEnd) : '—'} loading={policies.isPending} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Policies</CardTitle>
            <CardAction>
              <Button asChild variant="ghost" size="sm">
                <Link to="/policies">
                  All <ArrowRight />
                </Link>
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent>
            {policies.isPending ? (
              <Skeleton className="h-32 w-full" />
            ) : (policies.data ?? []).length === 0 ? (
              <EmptyState title="No policies yet">Get a quote and bind it to start cover.</EmptyState>
            ) : (
              <ul className="divide-y">
                {policies.data!.slice(0, 6).map((p) => (
                  <li key={p.id} className="flex items-center gap-3 py-2 text-sm">
                    <Link to={`/policies/${p.id}`} className="font-medium hover:underline">
                      {p.number}
                    </Link>
                    <span className="hidden truncate text-muted-foreground sm:inline">{p.holderName}</span>
                    <span className="ml-auto text-muted-foreground">to {date(p.termEnd)}</span>
                    <StatusBadge status={p.status} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Recent claims</CardTitle>
            <CardAction>
              <Button asChild variant="ghost" size="sm">
                <Link to="/claims">
                  All <ArrowRight />
                </Link>
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent>
            {claims.isPending ? <Skeleton className="h-32 w-full" /> : <ClaimList claims={(claims.data ?? []).slice(0, 6)} empty="No claims filed." />}
          </CardContent>
        </Card>
      </div>
    </>
  )
}

export function DashboardPage() {
  const me = useMe()
  return worksClaims(me.role) ? <StaffDashboard /> : <HolderDashboard />
}
