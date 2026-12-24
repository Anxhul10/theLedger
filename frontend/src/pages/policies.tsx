import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Calculator, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { EmptyState, PageHeader, QueryView } from '@/components/states'
import { StatusBadge } from '@/components/status-badge'
import { useMe } from '@/lib/auth'
import { date } from '@/lib/format'
import { usePolicies } from '@/lib/queries'
import type { PolicyStatus } from '@/lib/types'

const STATUSES: PolicyStatus[] = ['ACTIVE', 'GRACE', 'LAPSED', 'CANCELLED', 'EXPIRED']

/** Lets staff open any policy by id: the API has no "all policies" listing for them. */
function OpenById() {
  const navigate = useNavigate()
  const [id, setId] = useState('')
  const valid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id.trim())
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (valid) navigate(`/policies/${id.trim()}`)
      }}
    >
      <Input placeholder="Policy id (UUID)" value={id} onChange={(e) => setId(e.target.value)} className="w-80 max-w-full" />
      <Button type="submit" variant="outline" disabled={!valid}>
        Open
      </Button>
    </form>
  )
}

export function PoliciesPage() {
  const me = useMe()
  const policies = usePolicies()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<'ALL' | PolicyStatus>('ALL')
  const canQuote = me.role !== 'ASSESSOR'
  const staffNote =
    me.role === 'ASSESSOR' || me.role === 'MANAGER'
      ? 'The API lists only policies you hold or sold. Open others by id, or from a claim.'
      : undefined

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase()
    return (policies.data ?? []).filter(
      (p) =>
        (status === 'ALL' || p.status === status) &&
        (!s || [p.number, p.holderName, p.holderEmail, p.productId].some((v) => v.toLowerCase().includes(s))),
    )
  }, [policies.data, search, status])

  return (
    <>
      <PageHeader
        title="Policies"
        description={me.role === 'AGENT' ? 'Policies you sold or hold.' : staffNote ?? 'Your policies.'}
        actions={
          canQuote && (
            <Button asChild>
              <Link to="/quotes/new">
                <Calculator /> New quote
              </Link>
            </Button>
          )
        }
      />
      {staffNote && <OpenById />}
      <QueryView query={policies}>
        {(list) =>
          list.length === 0 ? (
            <EmptyState
              title="No policies to list"
              action={
                canQuote && (
                  <Button asChild variant="outline">
                    <Link to="/quotes/new">Get a quote</Link>
                  </Button>
                )
              }
            >
              {staffNote ?? 'Policies appear here once a quote is bound.'}
            </EmptyState>
          ) : (
            <Card>
              <CardContent className="space-y-4">
                <div className="flex flex-col gap-2 sm:flex-row">
                  <div className="relative flex-1">
                    <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      placeholder="Search number, holder or product"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="pl-8"
                    />
                  </div>
                  <Select value={status} onValueChange={(v) => setStatus(v as typeof status)}>
                    <SelectTrigger className="sm:w-44" aria-label="Status">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">All statuses</SelectItem>
                      {STATUSES.map((s) => (
                        <SelectItem key={s} value={s}>
                          <StatusBadge status={s} />
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Number</TableHead>
                        <TableHead>Holder</TableHead>
                        <TableHead className="hidden md:table-cell">Product</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="hidden sm:table-cell">Term</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filtered.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                            No policies match these filters.
                          </TableCell>
                        </TableRow>
                      ) : (
                        filtered.map((p) => (
                          <TableRow key={p.id}>
                            <TableCell>
                              <Link to={`/policies/${p.id}`} className="font-medium hover:underline">
                                {p.number}
                              </Link>
                            </TableCell>
                            <TableCell>
                              <div className="truncate">{p.holderName}</div>
                              <div className="truncate text-xs text-muted-foreground">{p.holderEmail}</div>
                            </TableCell>
                            <TableCell className="hidden md:table-cell">{p.productId}</TableCell>
                            <TableCell>
                              <StatusBadge status={p.status} />
                            </TableCell>
                            <TableCell className="hidden whitespace-nowrap sm:table-cell">
                              {date(p.termStart)} – {date(p.termEnd)}
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
                <p className="text-xs text-muted-foreground">
                  Showing {filtered.length} of {list.length}
                  {list.length === 200 ? ' (the API returns at most 200)' : ''}.
                </p>
              </CardContent>
            </Card>
          )
        }
      </QueryView>
    </>
  )
}
