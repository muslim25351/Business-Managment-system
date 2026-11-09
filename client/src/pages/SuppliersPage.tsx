import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { money } from '@/lib/format';
import { useApiMutation, useSuppliers } from '@/lib/hooks';
import type { Supplier } from '@/lib/types';
import { EmptyState, Field, PageHeader, QueryState } from '@/components/common';
import { Button } from '@/components/ui/button';
import { ConfirmDialog, Modal } from '@/components/ui/dialog';
import { Card, Input, Table, TBody, TD, TH, THead, TR, Textarea } from '@/components/ui/primitives';

const schema = z.object({
  name: z.string().trim().min(2, 'Name is required'),
  phone: z.string().optional(),
  email: z.string().email('Invalid email').optional().or(z.literal('')),
  address: z.string().optional(),
});

export default function SuppliersPage() {
  const q = useSuppliers();
  const [editing, setEditing] = useState<Supplier | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Supplier | null>(null);
  const del = useApiMutation(async (s: Supplier) => api.delete(`/suppliers/${s.id}`), {
    success: 'Supplier deleted',
    invalidate: [['suppliers']],
    onSuccess: () => setDeleting(null),
  });

  return (
    <div>
      <PageHeader
        title="Suppliers"
        description="Who you buy stock from"
        actions={
          <Button onClick={() => setEditing('new')}>
            <Plus /> Add supplier
          </Button>
        }
      />
      <Card>
        <QueryState query={q} isEmpty={!q.data?.length} empty={<EmptyState title="No suppliers yet" description="Suppliers are also created automatically when you record stock." />} cols={5}>
          <Table>
            <THead>
              <TR>
                <TH>Name</TH>
                <TH>Contact</TH>
                <TH className="text-right">Products</TH>
                <TH className="text-right">Deliveries</TH>
                <TH className="text-right">Total purchased</TH>
                <TH className="w-24" />
              </TR>
            </THead>
            <TBody>
              {q.data?.map((s) => (
                <TR key={s.id}>
                  <TD>
                    <div className="font-medium">{s.name}</div>
                    {s.address && <div className="text-xs text-muted-foreground">{s.address}</div>}
                  </TD>
                  <TD className="text-muted-foreground">{[s.phone, s.email].filter(Boolean).join(' · ') || '—'}</TD>
                  <TD className="text-right tabular">{s.productCount}</TD>
                  <TD className="text-right tabular">{s.deliveries}</TD>
                  <TD className="text-right tabular">{money(s.totalPurchased)}</TD>
                  <TD>
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon" onClick={() => setEditing(s)} aria-label="Edit">
                        <Pencil />
                      </Button>
                      <Button variant="ghost" size="icon" onClick={() => setDeleting(s)} aria-label="Delete">
                        <Trash2 className="text-destructive" />
                      </Button>
                    </div>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </QueryState>
      </Card>
      {editing && <SupplierDialog supplier={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete "${deleting?.name}"?`}
        description="Suppliers with stock delivery history cannot be deleted."
        destructive
        confirmLabel="Delete"
        loading={del.isPending}
        onConfirm={() => deleting && del.mutate(deleting)}
      />
    </div>
  );
}

function SupplierDialog({ supplier, onClose }: { supplier: Supplier | null; onClose: () => void }) {
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: supplier?.name ?? '',
      phone: supplier?.phone ?? '',
      email: supplier?.email ?? '',
      address: supplier?.address ?? '',
    },
  });
  const save = useApiMutation(
    async (v: z.infer<typeof schema>) => (supplier ? api.patch(`/suppliers/${supplier.id}`, v) : api.post('/suppliers', v)),
    { success: 'Supplier saved', invalidate: [['suppliers']], onSuccess: onClose },
  );
  const e = form.formState.errors;
  const submit = form.handleSubmit((v) => save.mutate(v));
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={supplier ? 'Edit supplier' : 'Add supplier'}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={save.isPending} onClick={submit}>
            Save
          </Button>
        </>
      }
    >
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={submit}>
        <Field label="Name" error={e.name?.message} required className="sm:col-span-2">
          <Input {...form.register('name')} />
        </Field>
        <Field label="Phone">
          <Input {...form.register('phone')} />
        </Field>
        <Field label="Email" error={e.email?.message}>
          <Input type="email" {...form.register('email')} />
        </Field>
        <Field label="Address" className="sm:col-span-2">
          <Textarea rows={2} {...form.register('address')} />
        </Field>
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}
