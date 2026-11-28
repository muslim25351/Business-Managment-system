import { Navigate, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Button } from '@/components/ui/button';
import { Input, NativeSelect } from '@/components/ui/primitives';
import { Field } from '@/components/common';
import { passwordRule } from '@/components/ChangePasswordDialog';
import { AuthShell, PasswordInput } from './LoginPage';

const schema = z
  .object({
    shopName: z.string().trim().min(2, 'Shop name is required'),
    name: z.string().trim().min(2, 'Your name is required'),
    email: z.string().email('Enter a valid email'),
    password: passwordRule,
    confirm: z.string(),
    currency: z.string().trim().length(3, '3-letter code, e.g. USD'),
    timezone: z.string().min(1),
  })
  .refine((d) => d.password === d.confirm, { message: 'Passwords do not match', path: ['confirm'] });

const zones = (() => {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return ['UTC'];
  }
})();

export default function SetupPage() {
  const { login, token } = useAuth();
  const navigate = useNavigate();
  const status = useQuery({
    queryKey: ['setup-status'],
    queryFn: async () => (await api.get<{ needsSetup: boolean }>('/auth/setup-status')).data,
  });

  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { currency: 'USD', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' },
  });

  const m = useMutation({
    mutationFn: async (v: z.infer<typeof schema>) => {
      const { confirm: _c, ...body } = v;
      void _c;
      return (await api.post<{ token: string }>('/auth/setup', body)).data;
    },
    onSuccess: (r) => {
      login(r.token);
      toast.success('Setup complete. Welcome!');
      navigate('/', { replace: true });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  if (token) return <Navigate to="/" replace />;
  if (status.isLoading)
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  if (status.data && !status.data.needsSetup) return <Navigate to="/login" replace />;

  const e = form.formState.errors;
  return (
    <AuthShell title="Set up your shop" subtitle="Create the owner (administrator) account. This screen is shown only once.">
      <form className="space-y-3" onSubmit={form.handleSubmit((v) => m.mutate(v))} noValidate>
        <Field label="Shop name" error={e.shopName?.message} required>
          <Input {...form.register('shopName')} placeholder="e.g. Home & Kitchen Store" />
        </Field>
        <Field label="Your name" error={e.name?.message} required>
          <Input {...form.register('name')} autoComplete="name" />
        </Field>
        <Field label="Email" error={e.email?.message} required>
          <Input type="email" {...form.register('email')} autoComplete="email" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Password" error={e.password?.message} required>
            <PasswordInput {...form.register('password')} autoComplete="new-password" />
          </Field>
          <Field label="Confirm" error={e.confirm?.message} required>
            <PasswordInput {...form.register('confirm')} autoComplete="new-password" />
          </Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Currency" error={e.currency?.message}>
            <Input {...form.register('currency')} maxLength={3} className="uppercase" />
          </Field>
          <Field label="Timezone" className="col-span-2">
            <NativeSelect {...form.register('timezone')}>
              {zones.map((z) => (
                <option key={z}>{z}</option>
              ))}
            </NativeSelect>
          </Field>
        </div>
        <Button type="submit" className="w-full" size="lg" loading={m.isPending}>
          Create admin account
        </Button>
      </form>
    </AuthShell>
  );
}
