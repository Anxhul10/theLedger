import { useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { FileText, Info, Loader2 } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { errorMessage } from '@/components/states'
import { useAuth } from '@/lib/auth'

// One-click identities for showing the app. The manager is made a manager by the compose stack; any other
// identity signs in as a new customer.
const DEMO_IDENTITIES = [
  { label: 'Manager: approve claims, staff, reports, renewals', subject: 'manager@demo.example.test' },
  { label: 'Customer: quote, buy and claim', subject: 'customer1@demo.example.test' },
]

export function LoginPage() {
  const { session, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [subject, setSubject] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<unknown>(null)

  const from = (location.state as { from?: string } | null)?.from ?? '/'
  if (session) return <Navigate to={from} replace />

  async function signIn(who: string) {
    if (!who.trim()) return
    setPending(true)
    setError(null)
    try {
      await login(who)
      navigate(from, { replace: true })
    } catch (err) {
      setError(err)
    } finally {
      setPending(false)
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    void signIn(subject)
  }

  return (
    <div className="flex min-h-svh items-center justify-center bg-muted/40 p-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex items-center justify-center gap-2">
          <div className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <FileText className="size-5" />
          </div>
          <span className="font-heading text-xl font-semibold">theLedger</span>
        </div>
        <Card>
          <CardHeader>
            <CardTitle>Sign in</CardTitle>
            <CardDescription>Get a token from the stack&apos;s identity provider.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="subject">Identity (token subject)</Label>
                <Input
                  id="subject"
                  autoComplete="username"
                  placeholder="name@example.test"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  required
                  autoFocus
                />
              </div>
              {error != null && (
                <Alert variant="destructive">
                  <AlertDescription>{errorMessage(error).detail}</AlertDescription>
                </Alert>
              )}
              <Button type="submit" className="w-full" disabled={pending || !subject.trim()}>
                {pending && <Loader2 className="animate-spin" />} Sign in
              </Button>
            </form>
            <div className="mt-6 space-y-2 border-t pt-4">
              <p className="text-xs text-muted-foreground">Or try the demo as</p>
              {DEMO_IDENTITIES.map((d) => (
                <Button
                  key={d.subject}
                  type="button"
                  variant="outline"
                  className="h-auto w-full justify-start py-2 text-left"
                  disabled={pending}
                  onClick={() => void signIn(d.subject)}
                >
                  <span className="flex flex-col items-start">
                    <span className="font-medium">{d.label}</span>
                    <span className="text-xs font-normal text-muted-foreground">{d.subject}</span>
                  </span>
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>
        <Alert>
          <Info />
          <AlertDescription className="text-xs">
            The local stack uses a mock identity provider: any identity gets a token, with no password. Your role
            comes from the API&apos;s staff table: unknown identities are customers, and the compose stack makes{' '}
            <code>manager@demo.example.test</code> a manager by default. Not for production use.
          </AlertDescription>
        </Alert>
      </div>
    </div>
  )
}
