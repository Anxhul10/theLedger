import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/states'

export function NotFoundPage() {
  return (
    <EmptyState
      title="Page not found"
      action={
        <Button asChild variant="outline">
          <Link to="/">Back to the dashboard</Link>
        </Button>
      }
    >
      There is no page at this address.
    </EmptyState>
  )
}
