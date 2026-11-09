import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApiMutation } from '@/lib/hooks';
import type { Settings } from '@/lib/types';
import { Field, PageHeader } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Input, NativeSelect, Textarea } from '@/components/ui/primitives';

const schema = z.object({
  shopName: z.string().trim().min(2, 'Required'),
  address: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email('Invalid email').optional().or(z.literal('')),
  taxId: z.string().optional(),
  currency: z.string().trim().length(3, '3-letter code (e.g. USD)'),
  timezone: z.string().min(1),
  receiptFooter: z.string().trim().min(1, 'Required'),
  defaultMinStockLevel: z.coerce.number().int().min(0),
  adjustmentAlertThreshold: z.coerce.number().int().min(1),
});
type Form = z.infer<typeof schema>;

const zones = (() => {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return ['UTC'];
  }
})();

export default function SettingsPage() {
  const { settings } = useAuth();
  const form = useForm<Form>({ resolver: zodResolver(schema) });
  useEffect(() => {
    if (settings)
      form.reset({
        ...settings,
        address: settings.address ?? '',
        phone: settings.phone ?? '',
        email: settings.email ?? '',
        taxId: settings.taxId ?? '',
      });
  }, [settings]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = useApiMutation(async (v: Form) => (await api.put<Settings>('/settings', v)).data, {
    success: 'Settings saved',
    invalidate: [['auth'], ['dashboard'], ['reports']],
  });
  const e = form.formState.errors;

  return (
    <div className="max-w-3xl">
      <PageHeader title="Settings" description="Business information shown on receipts and reports" />
      <form onSubmit={form.handleSubmit((v) => save.mutate(v))} className="space-y-6" noValidate>
        <Card>
          <CardHeader>
            <CardTitle>Shop details</CardTitle>
            <CardDescription>Printed on every receipt</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Shop name" error={e.shopName?.message} required className="sm:col-span-2">
              <Input {...form.register('shopName')} />
            </Field>
            <Field label="Address" className="sm:col-span-2">
              <Input {...form.register('address')} />
            </Field>
            <Field label="Phone">
              <Input {...form.register('phone')} />
            </Field>
            <Field label="Email" error={e.email?.message}>
              <Input type="email" {...form.register('email')} />
            </Field>
            <Field label="Tax ID / TIN">
              <Input {...form.register('taxId')} />
            </Field>
            <Field label="Receipt thank-you message" error={e.receiptFooter?.message} className="sm:col-span-2">
              <Textarea rows={2} {...form.register('receiptFooter')} />
            </Field>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Regional</CardTitle>
            <CardDescription>Reports use this timezone to define “today”, “this week” and “this month”</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Currency code" error={e.currency?.message}>
              <Input {...form.register('currency')} maxLength={3} className="uppercase" />
            </Field>
            <Field label="Timezone">
              <NativeSelect {...form.register('timezone')}>
                {zones.map((z) => (
                  <option key={z}>{z}</option>
                ))}
              </NativeSelect>
            </Field>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Inventory alerts</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Default minimum stock level" hint="Pre-filled for new products" error={e.defaultMinStockLevel?.message}>
              <Input type="number" min={0} {...form.register('defaultMinStockLevel')} />
            </Field>
            <Field
              label="Unusual adjustment threshold"
              hint="Adjustments of this many units or more create an alert"
              error={e.adjustmentAlertThreshold?.message}
            >
              <Input type="number" min={1} {...form.register('adjustmentAlertThreshold')} />
            </Field>
          </CardContent>
        </Card>
        <div className="flex justify-end">
          <Button type="submit" loading={save.isPending}>
            Save settings
          </Button>
        </div>
      </form>
    </div>
  );
}
