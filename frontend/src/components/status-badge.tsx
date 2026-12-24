import { Badge } from '@/components/ui/badge'
import { label } from '@/lib/format'
import { cn } from '@/lib/utils'

const tone: Record<string, string> = {
  // policies
  ACTIVE: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  GRACE: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
  LAPSED: 'bg-red-500/15 text-red-700 dark:text-red-400',
  CANCELLED: 'bg-muted text-muted-foreground',
  EXPIRED: 'bg-muted text-muted-foreground',
  // claims
  FNOL: 'bg-sky-500/15 text-sky-700 dark:text-sky-400',
  TRIAGE: 'bg-sky-500/15 text-sky-700 dark:text-sky-400',
  STP_APPROVED: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  ASSESSMENT: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
  INVESTIGATION: 'bg-orange-500/15 text-orange-700 dark:text-orange-400',
  APPROVED: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  REJECTED: 'bg-red-500/15 text-red-700 dark:text-red-400',
  SETTLED: 'bg-violet-500/15 text-violet-700 dark:text-violet-400',
  // quotes, payments, renewals
  QUOTED: 'bg-sky-500/15 text-sky-700 dark:text-sky-400',
  BOUND: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  PAID: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  FAILED: 'bg-red-500/15 text-red-700 dark:text-red-400',
  RENEWED: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  PAYMENT_FAILED: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
  COMPLETED: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
}

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <Badge variant="secondary" className={cn('border-transparent font-medium', tone[status], className)}>
      {label(status)}
    </Badge>
  )
}
