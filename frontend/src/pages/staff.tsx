import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Loader2, Trash2, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { EmptyState, PageHeader, QueryView, errorMessage } from '@/components/states'
import { send } from '@/lib/api'
import { useMe } from '@/lib/auth'
import { label } from '@/lib/format'
import { keys, useStaff } from '@/lib/queries'
import { STAFF_ROLES } from '@/lib/types'

type StaffRole = (typeof STAFF_ROLES)[number]

function useAssign() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ subject, role }: { subject: string; role: StaffRole }) =>
      send<void>('PUT', `/v1/staff/${encodeURIComponent(subject)}`, { role }),
    onSuccess: (_, v) => {
      toast.success(`${v.subject} is now ${label(v.role).toLowerCase()}`)
      qc.invalidateQueries({ queryKey: keys.staff })
    },
  })
}

export function StaffPage() {
  const me = useMe()
  const isManager = me.role === 'MANAGER'
  const staff = useStaff(isManager)
  const qc = useQueryClient()
  const assign = useAssign()
  const [subject, setSubject] = useState('')
  const [role, setRole] = useState<StaffRole>('AGENT')
  const [removing, setRemoving] = useState<string | null>(null)
  const remove = useMutation({
    mutationFn: (s: string) => send<void>('DELETE', `/v1/staff/${encodeURIComponent(s)}`),
    onSuccess: (_, s) => {
      toast.success(`${s} no longer has a staff role`)
      qc.invalidateQueries({ queryKey: keys.staff })
      setRemoving(null)
    },
  })

  if (!isManager) {
    return <EmptyState title="Managers only">Only managers can see and change staff roles.</EmptyState>
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!subject.trim()) return
    assign.mutate({ subject: subject.trim(), role }, { onSuccess: () => setSubject('') })
  }

  return (
    <>
      <PageHeader
        title="Staff & roles"
        description="Roles come from this list, not from the token. Anyone signed in who isn't listed is a customer."
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardContent>
            <QueryView query={staff}>
              {(map) => {
                const rows = Object.entries(map).sort(([a], [b]) => a.localeCompare(b))
                return rows.length === 0 ? (
                  <EmptyState title="No staff yet" />
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Identity</TableHead>
                          <TableHead>Role</TableHead>
                          <TableHead className="w-12" />
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {rows.map(([s, r]) => (
                          <TableRow key={s}>
                            <TableCell className="font-medium">
                              <div className="max-w-40 truncate sm:max-w-72" title={s}>
                                {s}
                                {s === me.subject && <span className="ml-2 text-xs text-muted-foreground">(you)</span>}
                              </div>
                            </TableCell>
                            <TableCell>
                              <Select
                                value={r}
                                onValueChange={(v) => assign.mutate({ subject: s, role: v as StaffRole })}
                                disabled={assign.isPending}
                              >
                                <SelectTrigger className="w-36" aria-label={`Role of ${s}`}>
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {STAFF_ROLES.map((x) => (
                                    <SelectItem key={x} value={x}>
                                      {label(x)}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </TableCell>
                            <TableCell>
                              <Button variant="ghost" size="icon" aria-label={`Remove ${s}`} onClick={() => setRemoving(s)}>
                                <Trash2 />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )
              }}
            </QueryView>
            {assign.error && !assign.isPending && (
              <Alert variant="destructive" className="mt-4">
                <AlertDescription>{errorMessage(assign.error).detail}</AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Add a staff member</CardTitle>
            <CardDescription>Use their identity exactly as it appears in their token&apos;s subject.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="subject">Identity</Label>
                <Input id="subject" value={subject} onChange={(e) => setSubject(e.target.value)} required />
              </div>
              <div className="space-y-2">
                <Label>Role</Label>
                <Select value={role} onValueChange={(v) => setRole(v as StaffRole)}>
                  <SelectTrigger className="w-full" aria-label="Role">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {STAFF_ROLES.map((x) => (
                      <SelectItem key={x} value={x}>
                        {label(x)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button type="submit" className="w-full" disabled={assign.isPending || !subject.trim()}>
                {assign.isPending ? <Loader2 className="animate-spin" /> : <UserPlus />} Assign role
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <Dialog open={removing !== null} onOpenChange={(o) => !o && setRemoving(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove staff role?</DialogTitle>
            <DialogDescription>
              {removing} will be treated as a customer from their next request. You can add them back later.
            </DialogDescription>
          </DialogHeader>
          {remove.error && (
            <Alert variant="destructive">
              <AlertDescription>{errorMessage(remove.error).detail}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoving(null)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={remove.isPending} onClick={() => removing && remove.mutate(removing)}>
              {remove.isPending && <Loader2 className="animate-spin" />} Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
