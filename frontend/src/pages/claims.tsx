import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { FilePlus2, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { EmptyState, PageHeader, QueryView } from '@/components/states'
import { StatusBadge } from '@/components/status-badge'
import { useMe, worksClaims } from '@/lib/auth'
import { date, label, money } from '@/lib/format'
import { useClaims } from '@/lib/queries'
import { CLAIM_STATUSES, type ClaimStatus } from '@/lib/types'

export function ClaimsPage() {
  const me = useMe()
  const staff = worksClaims(me.role)
  const [params, setParams] = useSearchParams()
  const status = (params.get('status') as ClaimStatus | null) ?? undefined
  // The status filter is applied by the API; the text search filters what came back.
  const claims = useClaims(status)
  const [search, setSearch] = useState('')

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase()
    return (claims.data ?? []).filter((c) => !s || c.number.toLowerCase().includes(s) || c.coverageCode.toLowerCase().includes(s))
  }, [claims.data, search])

  return (
    <>
      <PageHeader
        title="Claims"
        description={staff ? 'All claims, newest first (the API returns up to 200).' : 'Claims on your policies.'}
        actions={
          me.role !== 'ASSESSOR' && (
            <Button asChild>
              <Link to="/claims/new">
                <FilePlus2 /> File a claim
              </Link>
            </Button>
          )
        }
      />
      <Card>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input placeholder="Search claim number or coverage" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-8" />
            </div>
            <Select value={status ?? 'ALL'} onValueChange={(v) => setParams(v === 'ALL' ? {} : { status: v })}>
              <SelectTrigger className="sm:w-48" aria-label="Status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All statuses</SelectItem>
                {CLAIM_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {label(s)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <QueryView query={claims}>
            {(list) =>
              list.length === 0 ? (
                <EmptyState title={status ? `No ${label(status).toLowerCase()} claims` : 'No claims yet'}>
                  {staff ? 'Claims appear here when customers report them.' : 'Report a loss with “File a claim”.'}
                </EmptyState>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Claim</TableHead>
                        <TableHead className="hidden md:table-cell">Coverage</TableHead>
                        <TableHead className="hidden sm:table-cell">Reported</TableHead>
                        <TableHead className="text-right">Claimed</TableHead>
                        <TableHead className="hidden text-right lg:table-cell">Approved</TableHead>
                        <TableHead>Status</TableHead>
                        {staff && <TableHead className="hidden text-right lg:table-cell">Fraud score</TableHead>}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filtered.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">
                            No claims match this search.
                          </TableCell>
                        </TableRow>
                      ) : (
                        filtered.map((c) => (
                          <TableRow key={c.id}>
                            <TableCell>
                              <Link to={`/claims/${c.id}`} className="font-medium hover:underline">
                                {c.number}
                              </Link>
                            </TableCell>
                            <TableCell className="hidden md:table-cell">{label(c.coverageCode)}</TableCell>
                            <TableCell className="hidden sm:table-cell">{date(c.reportedAt)}</TableCell>
                            <TableCell className="text-right tabular-nums">{money(c.claimedMinor)}</TableCell>
                            <TableCell className="hidden text-right tabular-nums lg:table-cell">{money(c.approvedMinor)}</TableCell>
                            <TableCell>
                              <StatusBadge status={c.status} />
                            </TableCell>
                            {staff && (
                              <TableCell className="hidden text-right tabular-nums lg:table-cell">
                                {c.fraudScore === null ? '—' : c.fraudScore.toFixed(2)}
                              </TableCell>
                            )}
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              )
            }
          </QueryView>
        </CardContent>
      </Card>
    </>
  )
}
