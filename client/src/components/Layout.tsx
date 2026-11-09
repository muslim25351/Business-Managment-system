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
  PackagePlus,
  Package,
  Receipt,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Truck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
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

const ADMIN_NAV: NavItem[][] = [
  [{ to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true }],
  [
    { to: '/products', label: 'Products', icon: Package },
    { to: '/categories', label: 'Categories', icon: FolderTree },
    { to: '/inventory', label: 'Inventory', icon: Boxes },
    { to: '/stock-in', label: 'Stock In', icon: PackagePlus },
    { to: '/suppliers', label: 'Suppliers', icon: Truck },
  ],
  [
    { to: '/pos', label: 'Sales (POS)', icon: ShoppingCart },
    { to: '/transactions', label: 'Transactions', icon: Receipt },
    { to: '/expenses', label: 'Expenses', icon: Wallet },
    { to: '/reports', label: 'Reports', icon: BarChart3 },
  ],
  [
    { to: '/salespeople', label: 'Salespeople', icon: Users },
    { to: '/notifications', label: 'Notifications', icon: Bell },
    { to: '/audit-logs', label: 'Audit Log', icon: ShieldCheck },
    { to: '/settings', label: 'Settings', icon: Settings },
  ],
];

const SALES_NAV: NavItem[][] = [
  [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/pos', label: 'New Sale / POS', icon: ShoppingCart },
    { to: '/products', label: 'Products', icon: Package },
    { to: '/my-sales', label: 'My Sales', icon: ClipboardList },
    { to: '/my-reports', label: 'My Reports', icon: FileText },
  ],
];

export function Layout() {
  const { user, settings, isAdmin, logout } = useAuth();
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

  const sidebar = (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex h-16 items-center gap-3 px-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-accent-foreground">
          <ShoppingCart className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-white">{settings?.shopName ?? 'Shop Manager'}</p>
          <p className="text-xs text-sidebar-foreground/70">{isAdmin ? 'Owner console' : 'Sales counter'}</p>
        </div>
      </div>
      <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-2">
        {nav.map((group, gi) => (
          <div key={gi} className="space-y-0.5">
            {group.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors',
                    isActive ? 'bg-white/12 font-medium text-white' : 'text-sidebar-foreground/80 hover:bg-white/6 hover:text-white',
                  )
                }
              >
                <item.icon className="h-4 w-4" />
                <span className="flex-1">{item.label}</span>
                {item.to === '/notifications' && !!unread.data && (
                  <span className="rounded-full bg-accent px-1.5 text-[11px] font-semibold text-accent-foreground">
                    {unread.data > 99 ? '99+' : unread.data}
                  </span>
                )}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <div className="border-t border-white/10 p-3">
        <button
          onClick={() => logout()}
          className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm text-sidebar-foreground/80 hover:bg-white/6 hover:text-white"
        >
          <LogOut className="h-4 w-4" /> Logout
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen">
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-60 lg:block">{sidebar}</aside>
      {open && (
        <div className="no-print fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-64 shadow-xl">{sidebar}</div>
          <button className="absolute left-[16.5rem] top-4 rounded-full bg-card p-1.5" onClick={() => setOpen(false)} aria-label="Close menu">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col lg:pl-60">
        <header className="no-print sticky top-0 z-20 flex h-16 items-center gap-3 border-b bg-card/95 px-4 backdrop-blur sm:px-6">
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu />
          </Button>
          <div className="flex-1" />
          {isAdmin && (
            <Button variant="ghost" size="icon" asChild aria-label="Notifications">
              <Link to="/notifications" className="relative">
                <Bell />
                {!!unread.data && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-destructive" />}
              </Link>
            </Button>
          )}
          <Dropdown>
            <DropdownTrigger asChild>
              <button className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-muted">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
                  {user?.name.slice(0, 1).toUpperCase()}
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
                <LogOut /> Logout
              </DropdownItem>
            </DropdownContent>
          </Dropdown>
        </header>
        <main className="flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
      <ChangePasswordDialog open={pwOpen} onOpenChange={setPwOpen} />
    </div>
  );
}
