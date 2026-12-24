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

export function LoginPage() {
  const { session, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [subject, setSubject] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<unknown>(null)

  const from = (location.state as { from?: string } | null)?.from ?? '/'
  if (session) return <Navigate to={from} replace />

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!subject.trim()) return
    setPending(true)
    setError(null)
    try {
      await login(subject)
      navigate(from, { replace: true })
    } catch (err) {
      setError(err)
    } finally {
      setPending(false)
    }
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
