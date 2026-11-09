import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { date } from '@/lib/format';
import { useApiMutation, useCategories } from '@/lib/hooks';
import type { Category } from '@/lib/types';
import { EmptyState, Field, PageHeader, QueryState } from '@/components/common';
import { Button } from '@/components/ui/button';
import { ConfirmDialog, Modal } from '@/components/ui/dialog';
import { Card, Input, Table, TBody, TD, TH, THead, TR, Textarea } from '@/components/ui/primitives';

const schema = z.object({ name: z.string().trim().min(2, 'Name is required'), description: z.string().optional() });

export default function CategoriesPage() {
  const q = useCategories();
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Category | null>(null);
  const del = useApiMutation(async (c: Category) => api.delete(`/categories/${c.id}`), {
    success: 'Category deleted',
    invalidate: [['categories']],
    onSuccess: () => setDeleting(null),
  });

  return (
    <div>
      <PageHeader
        title="Categories"
        description="Group products into categories for filtering and reporting"
        actions={
          <Button onClick={() => setEditing('new')}>
            <Plus /> Add category
          </Button>
        }
      />
      <Card>
        <QueryState query={q} isEmpty={!q.data?.length} empty={<EmptyState title="No categories yet" />} cols={4}>
          <Table>
            <THead>
              <TR>
                <TH>Name</TH>
                <TH>Description</TH>
                <TH className="text-right">Products</TH>
                <TH>Created</TH>
                <TH className="w-24" />
              </TR>
            </THead>
            <TBody>
              {q.data?.map((c) => (
                <TR key={c.id}>
                  <TD className="font-medium">{c.name}</TD>
                  <TD className="text-muted-foreground">{c.description || '—'}</TD>
                  <TD className="text-right tabular">{c.productCount}</TD>
                  <TD className="text-muted-foreground">{date(c.createdAt)}</TD>
                  <TD>
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon" onClick={() => setEditing(c)} aria-label="Edit">
                        <Pencil />
                      </Button>
                      <Button variant="ghost" size="icon" onClick={() => setDeleting(c)} aria-label="Delete">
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
      {editing && <CategoryDialog category={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete "${deleting?.name}"?`}
        description="Categories that still contain products cannot be deleted."
        destructive
        confirmLabel="Delete"
        loading={del.isPending}
        onConfirm={() => deleting && del.mutate(deleting)}
      />
    </div>
  );
}

function CategoryDialog({ category, onClose }: { category: Category | null; onClose: () => void }) {
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { name: category?.name ?? '', description: category?.description ?? '' },
  });
  const save = useApiMutation(
    async (v: z.infer<typeof schema>) =>
      category ? api.patch(`/categories/${category.id}`, v) : api.post('/categories', v),
    { success: category ? 'Category updated' : 'Category added', invalidate: [['categories'], ['products']], onSuccess: onClose },
  );
  const submit = form.handleSubmit((v) => save.mutate(v));
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={category ? 'Edit category' : 'Add category'}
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
      <form className="space-y-3" onSubmit={submit}>
        <Field label="Name" error={form.formState.errors.name?.message} required>
          <Input {...form.register('name')} autoFocus />
        </Field>
        <Field label="Description">
          <Textarea rows={3} {...form.register('description')} />
        </Field>
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}
