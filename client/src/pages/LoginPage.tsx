import { useEffect } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { ShoppingCart } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { User } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Card, Input } from '@/components/ui/primitives';
import { Field } from '@/components/common';

const schema = z.object({
  email: z.string().email('Enter a valid email'),
  password: z.string().min(1, 'Password is required'),
});

export function AuthShell({ children, title, subtitle }: { children: React.ReactNode; title: string; subtitle: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-sidebar via-primary to-sidebar p-4">
      <Card className="w-full max-w-md p-8 shadow-2xl">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-accent text-accent-foreground">
            <ShoppingCart className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-semibold">{title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
        </div>
        {children}
      </Card>
    </div>
  );
}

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
    <AuthShell title="Sign in" subtitle="Household Equipment Shop Management">
      <form className="space-y-4" onSubmit={form.handleSubmit((v) => m.mutate(v))} noValidate>
        <Field label="Email" error={form.formState.errors.email?.message}>
          <Input type="email" autoComplete="email" autoFocus {...form.register('email')} />
        </Field>
        <Field label="Password" error={form.formState.errors.password?.message}>
          <Input type="password" autoComplete="current-password" {...form.register('password')} />
        </Field>
        <Button type="submit" className="w-full" size="lg" loading={m.isPending}>
          Sign in
        </Button>
      </form>
      <p className="mt-6 text-center text-xs text-muted-foreground">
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
