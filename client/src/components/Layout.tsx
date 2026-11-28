import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  Bell,
  Boxes,
  ClipboardList,
  FileText,
  FolderTree,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PackagePlus,
  Package,
  Receipt,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Sun,
  Truck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { getTimezone } from '@/lib/format';
import { useTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { Button } from './ui/button';
import { Dropdown, DropdownContent, DropdownItem, DropdownLabel, DropdownSeparator, DropdownTrigger } from './ui/dropdown';
import { ChangePasswordDialog } from './ChangePasswordDialog';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
}
interface NavGroup {
  label?: string;
  items: NavItem[];
}

const ADMIN_NAV: NavGroup[] = [
  { items: [{ to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true }] },
  {
    label: 'Catalog & stock',
    items: [
      { to: '/products', label: 'Products', icon: Package },
      { to: '/categories', label: 'Categories', icon: FolderTree },
      { to: '/inventory', label: 'Inventory', icon: Boxes },
      { to: '/stock-in', label: 'Stock In', icon: PackagePlus },
      { to: '/suppliers', label: 'Suppliers', icon: Truck },
    ],
  },
  {
    label: 'Sales & finance',
    items: [
      { to: '/pos', label: 'Point of Sale', icon: ShoppingCart },
      { to: '/transactions', label: 'Transactions', icon: Receipt },
      { to: '/expenses', label: 'Expenses', icon: Wallet },
      { to: '/reports', label: 'Reports', icon: BarChart3 },
    ],
  },
  {
    label: 'Administration',
    items: [
      { to: '/salespeople', label: 'Salespeople', icon: Users },
      { to: '/notifications', label: 'Notifications', icon: Bell },
      { to: '/audit-logs', label: 'Audit Log', icon: ShieldCheck },
      { to: '/settings', label: 'Settings', icon: Settings },
    ],
  },
];

const SALES_NAV: NavGroup[] = [
  {
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
      { to: '/pos', label: 'New Sale', icon: ShoppingCart },
      { to: '/products', label: 'Products', icon: Package },
      { to: '/my-sales', label: 'My Sales', icon: ClipboardList },
      { to: '/my-reports', label: 'My Reports', icon: FileText },
    ],
  },
];

/** Title for the current route, shown in the header on small screens. */
function routeTitle(pathname: string, groups: NavGroup[]) {
  if (pathname.startsWith('/sales/')) return 'Sale details';
  if (pathname.startsWith('/salespeople/')) return 'Salesperson';
  const items = groups.flatMap((g) => g.items);
  const hit = items.find((i) => (i.end ? pathname === i.to : pathname === i.to || pathname.startsWith(`${i.to}/`)));
  return hit?.label ?? '';
}

function todayLabel() {
  try {
    return new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long', timeZone: getTimezone() }).format(new Date());
  } catch {
    return new Date().toDateString();
  }
}

export function Layout() {
  const { user, settings, isAdmin, logout } = useAuth();
  const { theme, toggle } = useTheme();
  const [open, setOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const location = useLocation();
  useEffect(() => setOpen(false), [location.pathname]);

  const unread = useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: async () => (await api.get<{ unread: number }>('/notifications/unread-count')).data.unread,
    enabled: isAdmin,
    refetchInterval: 30_000,
  });

  const nav = isAdmin ? ADMIN_NAV : SALES_NAV;
  const title = routeTitle(location.pathname, nav);
  const initials = (user?.name ?? '?')
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const sidebar = (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <Link to="/" className="flex h-16 shrink-0 items-center gap-3 px-5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground shadow-sm">
          <ShoppingCart className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-white">{settings?.shopName ?? 'Shop Manager'}</p>
          <p className="text-xs text-sidebar-foreground/60">{isAdmin ? 'Owner console' : 'Sales counter'}</p>
        </div>
      </Link>
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-3">
        {nav.map((group, gi) => (
          <div key={gi}>
            {group.label && (
              <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-sidebar-foreground/45">{group.label}</p>
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      'group relative flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors',
                      isActive ? 'bg-white/10 font-medium text-white' : 'text-sidebar-foreground/75 hover:bg-white/6 hover:text-white',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span
                        className={cn(
                          'absolute inset-y-1.5 left-0 w-[3px] rounded-r-full bg-accent transition-opacity',
                          isActive ? 'opacity-100' : 'opacity-0',
                        )}
                      />
                      <item.icon className={cn('h-4 w-4 shrink-0', isActive ? 'text-accent' : 'text-sidebar-foreground/60 group-hover:text-white')} />
                      <span className="flex-1 truncate">{item.label}</span>
                      {item.to === '/notifications' && !!unread.data && (
                        <span className="rounded-full bg-accent px-1.5 text-[11px] font-semibold leading-[18px] text-accent-foreground">
                          {unread.data > 99 ? '99+' : unread.data}
                        </span>
                      )}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className="border-t border-white/10 p-3">
        <div className="flex items-center gap-3 rounded-md px-2 py-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-white">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-white">{user?.name}</p>
            <p className="truncate text-xs text-sidebar-foreground/60">{isAdmin ? 'Administrator' : 'Salesperson'}</p>
          </div>
          <button
            onClick={() => logout()}
            className="rounded-md p-1.5 text-sidebar-foreground/70 transition-colors hover:bg-white/10 hover:text-white"
            aria-label="Log out"
            title="Log out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen">
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-60 lg:block">{sidebar}</aside>
      {open && (
        <div className="no-print fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/50 animate-in fade-in-0" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-64 shadow-xl animate-in slide-in-from-left duration-200">{sidebar}</div>
          <button
            className="absolute left-[16.75rem] top-4 rounded-full bg-card p-1.5 shadow-md"
            onClick={() => setOpen(false)}
            aria-label="Close menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col lg:pl-60">
        <header className="no-print sticky top-0 z-20 flex h-16 items-center gap-2 border-b bg-card/90 px-4 backdrop-blur supports-[backdrop-filter]:bg-card/75 sm:px-6">
          <Button variant="ghost" size="icon" className="-ml-2 lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu />
          </Button>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold lg:hidden">{title}</p>
            <p className="hidden text-sm text-muted-foreground lg:block">{todayLabel()}</p>
          </div>
          {location.pathname !== '/pos' && (
            <Button size="sm" asChild className="hidden sm:inline-flex">
              <Link to="/pos">
                <ShoppingCart /> New sale
              </Link>
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            onClick={toggle}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
          >
            {theme === 'dark' ? <Sun /> : <Moon />}
          </Button>
          {isAdmin && (
            <Button variant="ghost" size="icon" asChild aria-label="Notifications">
              <Link to="/notifications" className="relative">
                <Bell />
                {!!unread.data && <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-destructive ring-2 ring-card" />}
              </Link>
            </Button>
          )}
          <Dropdown>
            <DropdownTrigger asChild>
              <button className="flex items-center gap-2 rounded-md px-1.5 py-1.5 text-left transition-colors hover:bg-muted sm:px-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                  {initials}
                </div>
                <div className="hidden sm:block">
                  <p className="text-sm font-medium leading-tight">{user?.name}</p>
                  <p className="text-xs text-muted-foreground">{isAdmin ? 'Administrator' : 'Salesperson'}</p>
                </div>
              </button>
            </DropdownTrigger>
            <DropdownContent>
              <DropdownLabel>{user?.email}</DropdownLabel>
              <DropdownSeparator />
              <DropdownItem onSelect={() => setPwOpen(true)}>
                <KeyRound /> Change password
              </DropdownItem>
              {isAdmin && (
                <DropdownItem asChild>
                  <Link to="/settings">
                    <Settings /> Settings
                  </Link>
                </DropdownItem>
              )}
              <DropdownSeparator />
              <DropdownItem destructive onSelect={() => logout()}>
                <LogOut /> Log out
              </DropdownItem>
            </DropdownContent>
          </Dropdown>
        </header>
        <main className="mx-auto w-full max-w-[1600px] flex-1 p-4 sm:p-6">
          <div key={location.pathname} className="animate-in fade-in-0 slide-in-from-bottom-1 duration-300">
            <Outlet />
          </div>
        </main>
      </div>
      <ChangePasswordDialog open={pwOpen} onOpenChange={setPwOpen} />
    </div>
  );
}
