import { Link } from 'react-router'
import { ArrowRight } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { EmptyState, PageHeader, QueryView } from '@/components/states'
import { useProducts } from '@/lib/queries'
import { label, money } from '@/lib/format'

export function ProductsPage() {
  const products = useProducts()
  return (
    <>
      <PageHeader title="Products" description="The latest published version of every product in the catalogue." />
      <QueryView query={products}>
        {(list) =>
          list.length === 0 ? (
            <EmptyState title="No products published">A manager can publish products through the API.</EmptyState>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {list.map((p) => (
                <Card key={p.productId} className="flex flex-col">
                  <CardHeader>
                    <div className="flex items-start justify-between gap-2">
                      <CardTitle className="leading-snug">{p.name}</CardTitle>
                      <Badge variant="outline">{label(p.line)}</Badge>
                    </div>
                    <CardDescription>
                      <code>{p.productId}</code> · version {p.version}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex-1 space-y-2 text-sm">
                    <p className="text-muted-foreground">
                      {p.coverages.length} coverage{p.coverages.length === 1 ? '' : 's'}, {p.riders.length} rider
                      {p.riders.length === 1 ? '' : 's'}
                    </p>
                    <ul className="space-y-1">
                      {p.coverages.map((c) => (
                        <li key={c.code} className="flex justify-between gap-2">
                          <span className="truncate">{c.name}</span>
                          <span className="shrink-0 tabular-nums text-muted-foreground">up to {money(c.limitMinor)}</span>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                  <CardFooter>
                    <Button asChild variant="outline" size="sm" className="ml-auto">
                      <Link to={`/products/${p.productId}`}>
                        Details <ArrowRight />
                      </Link>
                    </Button>
                  </CardFooter>
                </Card>
              ))}
            </div>
          )
        }
      </QueryView>
    </>
  )
}
