import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApiMutation } from '@/lib/hooks';
import { Modal } from './ui/dialog';
import { Button } from './ui/button';
import { Input } from './ui/primitives';
import { Field } from './common';

export const passwordRule = z
  .string()
  .min(8, 'At least 8 characters')
  .regex(/[A-Za-z]/, 'Must contain a letter')
  .regex(/\d/, 'Must contain a number');

const schema = z
  .object({ currentPassword: z.string().min(1, 'Required'), newPassword: passwordRule, confirm: z.string() })
  .refine((d) => d.newPassword === d.confirm, { message: 'Passwords do not match', path: ['confirm'] });

export function ChangePasswordDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { login } = useAuth();
  const form = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });
  const m = useApiMutation(
    async (v: z.infer<typeof schema>) =>
      (await api.post<{ token: string }>('/auth/change-password', { currentPassword: v.currentPassword, newPassword: v.newPassword })).data,
    {
      success: 'Password changed',
      onSuccess: (r) => {
        login(r.token);
        form.reset();
        onOpenChange(false);
      },
    },
  );
  const e = form.formState.errors;
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Change password"
      description="Other sessions will be signed out."
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={m.isPending} onClick={form.handleSubmit((v) => m.mutate(v))}>
            Update password
          </Button>
        </>
      }
    >
      <form className="space-y-3" onSubmit={form.handleSubmit((v) => m.mutate(v))}>
        <Field label="Current password" error={e.currentPassword?.message}>
          <Input type="password" autoComplete="current-password" {...form.register('currentPassword')} />
        </Field>
        <Field label="New password" error={e.newPassword?.message} hint="At least 8 characters with a letter and a number">
          <Input type="password" autoComplete="new-password" {...form.register('newPassword')} />
        </Field>
        <Field label="Confirm new password" error={e.confirm?.message}>
          <Input type="password" autoComplete="new-password" {...form.register('confirm')} />
        </Field>
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}
