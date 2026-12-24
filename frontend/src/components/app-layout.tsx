import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { useTheme } from '@/lib/theme'
import {
  BarChart3,
  FileText,
  FolderOpen,
  LayoutDashboard,
  LogOut,
  Moon,
  Package,
  ReceiptIndianRupee,
  ShieldCheck,
  Stethoscope,
  Sun,
  Users,
  type LucideIcon,
  Calculator,
} from 'lucide-react'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Separator } from '@/components/ui/separator'
import { useAuth, useMe } from '@/lib/auth'
import { label } from '@/lib/format'
import type { Role } from '@/lib/types'

interface NavItem {
  to: string
  title: string
  icon: LucideIcon
  roles?: Role[]
}

// Items are hidden from roles the API would refuse anyway; the API stays the only authority.
const NAV: { group: string; items: NavItem[] }[] = [
  { group: 'Overview', items: [{ to: '/', title: 'Dashboard', icon: LayoutDashboard }] },
  {
    group: 'Insurance',
    items: [
      { to: '/policies', title: 'Policies', icon: ShieldCheck },
      { to: '/quotes/new', title: 'New quote', icon: Calculator, roles: ['CUSTOMER', 'AGENT', 'MANAGER'] },
      { to: '/claims', title: 'Claims', icon: Stethoscope },
      { to: '/products', title: 'Products', icon: Package },
    ],
  },
  {
    group: 'Money',
    items: [
      { to: '/payments', title: 'Payments & receipts', icon: ReceiptIndianRupee },
      { to: '/documents', title: 'Documents', icon: FolderOpen },
    ],
  },
  {
    group: 'Administration',
    items: [
      { to: '/reports', title: 'Reports', icon: BarChart3, roles: ['ASSESSOR', 'MANAGER'] },
      { to: '/staff', title: 'Staff & roles', icon: Users, roles: ['MANAGER'] },
    ],
  },
]

function NavLinkItem({ item }: { item: NavItem }) {
  const { pathname } = useLocation()
  const { setOpenMobile } = useSidebar()
  const active = item.to === '/' ? pathname === '/' : pathname === item.to || pathname.startsWith(item.to + '/')
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={active} tooltip={item.title}>
        <NavLink to={item.to} onClick={() => setOpenMobile(false)}>
          <item.icon />
          <span>{item.title}</span>
        </NavLink>
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}

function UserMenu() {
  const me = useMe()
  const { logout } = useAuth()
  const { resolvedTheme, setTheme } = useTheme()
  const initials = me.subject.slice(0, 2).toUpperCase()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent">
          <Avatar className="size-8 rounded-lg">
            <AvatarFallback className="rounded-lg">{initials}</AvatarFallback>
          </Avatar>
          <div className="grid flex-1 text-left text-sm leading-tight">
            <span className="truncate font-medium">{me.subject}</span>
            <span className="truncate text-xs text-muted-foreground">{label(me.role)}</span>
          </div>
        </SidebarMenuButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-64">
        <DropdownMenuLabel className="truncate font-normal text-muted-foreground">{me.subject}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}>
          {resolvedTheme === 'dark' ? <Sun /> : <Moon />}
          {resolvedTheme === 'dark' ? 'Light theme' : 'Dark theme'}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={logout}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function AppLayout() {
  const me = useMe()
  return (
    <SidebarProvider>
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton size="lg" asChild>
                <Link to="/">
                  <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                    <FileText className="size-4" />
                  </div>
                  <div className="grid flex-1 text-left leading-tight">
                    <span className="font-heading font-semibold">theLedger</span>
                    <span className="text-xs text-muted-foreground">Policies &amp; claims</span>
                  </div>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>
        <SidebarContent>
          {NAV.map(({ group, items }) => {
            const visible = items.filter((i) => !i.roles || i.roles.includes(me.role))
            if (visible.length === 0) return null
            return (
              <SidebarGroup key={group}>
                <SidebarGroupLabel>{group}</SidebarGroupLabel>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {visible.map((item) => (
                      <NavLinkItem key={item.to} item={item} />
                    ))}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            )
          })}
        </SidebarContent>
        <SidebarFooter>
          <SidebarMenu>
            <SidebarMenuItem>
              <UserMenu />
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>
      <SidebarInset>
        <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-4" />
          <span className="text-sm text-muted-foreground">
            Signed in as <span className="font-medium text-foreground">{label(me.role)}</span>
          </span>
        </header>
        <div className="mx-auto w-full max-w-7xl flex-1 space-y-6 p-4 md:p-6">
          <Outlet />
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}
