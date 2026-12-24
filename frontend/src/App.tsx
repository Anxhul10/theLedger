import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ThemeProvider } from '@/lib/theme'
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { AppLayout } from '@/components/app-layout'
import { ApiError } from '@/lib/api'
import { AuthProvider, useAuth } from '@/lib/auth'
import { LoginPage } from '@/pages/login'
import { DashboardPage } from '@/pages/dashboard'
import { PoliciesPage } from '@/pages/policies'
import { PolicyDetailPage } from '@/pages/policy-detail'
import { NewQuotePage } from '@/pages/quote-new'
import { QuotePage } from '@/pages/quote'
import { ClaimsPage } from '@/pages/claims'
import { NewClaimPage } from '@/pages/claim-new'
import { ClaimDetailPage } from '@/pages/claim-detail'
import { ProductsPage } from '@/pages/products'
import { ProductDetailPage } from '@/pages/product-detail'
import { PaymentsPage } from '@/pages/payments'
import { DocumentsPage } from '@/pages/documents'
import { ReportsPage } from '@/pages/reports'
import { StaffPage } from '@/pages/staff'
import { NotFoundPage } from '@/pages/not-found'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: false,
      // Don't retry what retrying can't fix (auth, permissions, missing, validation).
      retry: (count, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && count < 2,
    },
  },
})

function RequireSession() {
  const { session } = useAuth()
  const location = useLocation()
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  return <Outlet />
}

export default function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <TooltipProvider>
            <BrowserRouter>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route element={<RequireSession />}>
                  <Route element={<AppLayout />}>
                    <Route index element={<DashboardPage />} />
                    <Route path="policies" element={<PoliciesPage />} />
                    <Route path="policies/:id" element={<PolicyDetailPage />} />
                    <Route path="quotes/new" element={<NewQuotePage />} />
                    <Route path="quotes/:id" element={<QuotePage />} />
                    <Route path="claims" element={<ClaimsPage />} />
                    <Route path="claims/new" element={<NewClaimPage />} />
                    <Route path="claims/:id" element={<ClaimDetailPage />} />
                    <Route path="products" element={<ProductsPage />} />
                    <Route path="products/:id" element={<ProductDetailPage />} />
                    <Route path="payments" element={<PaymentsPage />} />
                    <Route path="documents" element={<DocumentsPage />} />
                    <Route path="reports" element={<ReportsPage />} />
                    <Route path="staff" element={<StaffPage />} />
                    <Route path="*" element={<NotFoundPage />} />
                  </Route>
                </Route>
              </Routes>
            </BrowserRouter>
            <Toaster richColors position="top-right" />
          </TooltipProvider>
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  )
}
