import { forwardRef, useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { BarChart3, Boxes, Eye, EyeOff, Receipt, ShieldCheck, ShoppingCart } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { User } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/primitives';
import { Field } from '@/components/common';

const schema = z.object({
  email: z.string().email('Enter a valid email'),
  password: z.string().min(1, 'Password is required'),
});

const HIGHLIGHTS = [
  { icon: Receipt, title: 'Fast checkout', text: 'Point of sale with printable and PDF receipts' },
  { icon: Boxes, title: 'Live stock', text: 'Every sale and delivery updates inventory instantly' },
  { icon: BarChart3, title: 'Real profit', text: 'Revenue, cost of goods, expenses and net profit' },
  { icon: ShieldCheck, title: 'Staff control', text: 'Role-based access, discount limits and audit log' },
];

export function AuthShell({ children, title, subtitle }: { children: React.ReactNode; title: string; subtitle: string }) {
  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <aside className="relative hidden overflow-hidden bg-sidebar p-10 text-sidebar-foreground lg:flex lg:flex-col">
        <div className="pointer-events-none absolute -right-32 -top-32 h-[28rem] w-[28rem] rounded-full bg-[#2a78d6]/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 -left-24 h-[28rem] w-[28rem] rounded-full bg-[#2a78d6]/10 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-accent-foreground">
            <ShoppingCart className="h-5 w-5" />
          </div>
          <span className="text-lg font-semibold text-white">Shop Manager</span>
        </div>
        <div className="relative my-auto max-w-md py-12">
          <h2 className="text-3xl font-semibold leading-tight tracking-tight text-white">
            Run your household equipment shop from one place.
          </h2>
          <p className="mt-3 text-sidebar-foreground/70">Sales, stock, expenses and profit, always up to date.</p>
          <ul className="mt-10 space-y-5">
            {HIGHLIGHTS.map((h) => (
              <li key={h.title} className="flex gap-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/10 text-accent ring-1 ring-white/10">
                  <h.icon className="h-5 w-5" />
                </div>
                <div>
                  <p className="font-medium text-white">{h.title}</p>
                  <p className="text-sm text-sidebar-foreground/65">{h.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-sidebar-foreground/45">© {new Date().getFullYear()} Shop Manager</p>
      </aside>
      <main className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-sm animate-in fade-in-0 slide-in-from-bottom-2 duration-500">
          <div className="mb-8">
            <div className="mb-6 flex h-11 w-11 items-center justify-center rounded-xl bg-accent text-accent-foreground lg:hidden">
              <ShoppingCart className="h-5 w-5" />
            </div>
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
            <p className="mt-1.5 text-sm text-muted-foreground">{subtitle}</p>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}

/** Password input with a show / hide toggle. */
export const PasswordInput = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function PasswordInput(
  { className, ...props },
  ref,
) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input {...props} ref={ref} type={show ? 'text' : 'password'} className={`pr-10 ${className ?? ''}`} />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted-foreground hover:text-foreground"
        aria-label={show ? 'Hide password' : 'Show password'}
        tabIndex={-1}
      >
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
});

export default function LoginPage() {
  const { token, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/';

  const setup = useQuery({
    queryKey: ['setup-status'],
    queryFn: async () => (await api.get<{ needsSetup: boolean }>('/auth/setup-status')).data,
    retry: 1,
  });

  useEffect(() => {
    if (setup.data?.needsSetup) navigate('/setup', { replace: true });
  }, [setup.data, navigate]);

  const form = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });
  const m = useMutation({
    mutationFn: async (v: z.infer<typeof schema>) => (await api.post<{ token: string; user: User }>('/auth/login', v)).data,
    onSuccess: (r) => {
      login(r.token);
      toast.success(`Welcome back, ${r.user.name}`);
      navigate(from, { replace: true });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  if (token) return <Navigate to="/" replace />;

  return (
    <AuthShell title="Welcome back" subtitle="Sign in to your shop account to continue.">
      <form className="space-y-4" onSubmit={form.handleSubmit((v) => m.mutate(v))} noValidate>
        <Field label="Email" error={form.formState.errors.email?.message}>
          <Input type="email" autoComplete="email" autoFocus placeholder="you@shop.com" className="h-10" {...form.register('email')} />
        </Field>
        <Field label="Password" error={form.formState.errors.password?.message}>
          <PasswordInput autoComplete="current-password" className="h-10" {...form.register('password')} />
        </Field>
        <Button type="submit" className="w-full" size="lg" loading={m.isPending}>
          Sign in
        </Button>
      </form>
      <p className="mt-8 text-center text-xs text-muted-foreground">
        Forgot your password? Ask the shop administrator to reset it.
        {setup.data?.needsSetup && (
          <>
            {' '}
            <Link to="/setup" className="text-primary underline">
              Run first-time setup
            </Link>
          </>
        )}
      </p>
    </AuthShell>
  );
}
