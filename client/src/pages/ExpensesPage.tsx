import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { date, EXPENSE_LABELS, money, todayISO } from '@/lib/format';
import { useApiMutation, useDebounce, usePaged } from '@/lib/hooks';
import type { Expense, ExpenseCategory } from '@/lib/types';
import { EmptyState, Field, PageHeader, Pagination, QueryState, SearchInput, StatCard } from '@/components/common';
import { Button } from '@/components/ui/button';
import { ConfirmDialog, Modal } from '@/components/ui/dialog';
import { Badge, Card, Input, NativeSelect, Table, TBody, TD, TH, THead, TR, Textarea } from '@/components/ui/primitives';

const CATS = Object.keys(EXPENSE_LABELS) as ExpenseCategory[];

export default function ExpensesPage() {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const debounced = useDebounce(search);
  useEffect(() => setPage(1), [debounced, category, from, to]);
  const q = usePaged<Expense>('expenses', '/expenses', { search: debounced, category, from, to, page, pageSize: 20 });
  const totals = (q.data as unknown as { totals?: { amount: number; byCategory: { category: ExpenseCategory; amount: number }[] } })?.totals;

  const [editing, setEditing] = useState<Expense | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Expense | null>(null);
  const del = useApiMutation(async (e: Expense) => api.delete(`/expenses/${e.id}`), {
    success: 'Expense deleted',
    invalidate: [['expenses'], ['dashboard'], ['reports']],
    onSuccess: () => setDeleting(null),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Expenses"
        description="Operating costs such as rent, electricity, transport and salaries. Used in net profit."
        actions={
          <Button onClick={() => setEditing('new')}>
            <Plus /> Record expense
          </Button>
        }
      />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Total (filtered)" value={money(totals?.amount)} tone="warning" loading={q.isLoading} />
        {totals?.byCategory
          .sort((a, b) => b.amount - a.amount)
          .slice(0, 3)
          .map((c) => <StatCard key={c.category} label={EXPENSE_LABELS[c.category]} value={money(c.amount)} />)}
      </div>
      <Card>
        <div className="flex flex-col gap-2 border-b p-4 md:flex-row md:items-center">
          <SearchInput value={search} onChange={setSearch} placeholder="Search title or description" className="md:w-64" />
          <NativeSelect className="md:w-48" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
            <option value="">All categories</option>
            {CATS.map((c) => (
              <option key={c} value={c}>
                {EXPENSE_LABELS[c]}
              </option>
            ))}
          </NativeSelect>
          <Input type="date" className="md:w-40" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" />
          <Input type="date" className="md:w-40" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" />
        </div>
        <QueryState query={q} isEmpty={!q.data?.data.length} cols={6} empty={<EmptyState title="No expenses recorded" />}>
          <Table>
            <THead>
              <TR>
                <TH>Date</TH>
                <TH>Title</TH>
                <TH>Category</TH>
                <TH className="text-right">Amount</TH>
                <TH>Recorded by</TH>
                <TH className="w-24" />
              </TR>
            </THead>
            <TBody>
              {q.data?.data.map((e) => (
                <TR key={e.id}>
                  <TD className="whitespace-nowrap text-muted-foreground">{date(e.expenseDate)}</TD>
                  <TD>
                    <div className="font-medium">{e.title}</div>
                    {e.description && <div className="max-w-sm truncate text-xs text-muted-foreground">{e.description}</div>}
                  </TD>
                  <TD>
                    <Badge variant="secondary">{EXPENSE_LABELS[e.category]}</Badge>
                  </TD>
                  <TD className="text-right font-medium tabular">{money(e.amount)}</TD>
                  <TD className="text-muted-foreground">{e.recordedBy.name}</TD>
                  <TD>
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon" onClick={() => setEditing(e)} aria-label="Edit">
                        <Pencil />
                      </Button>
                      <Button variant="ghost" size="icon" onClick={() => setDeleting(e)} aria-label="Delete">
                        <Trash2 className="text-destructive" />
                      </Button>
                    </div>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </QueryState>
        <Pagination meta={q.data?.meta} onPage={setPage} />
      </Card>
      {editing && <ExpenseDialog expense={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete expense?"
        description={`"${deleting?.title}" (${money(deleting?.amount)}) will be removed from profit calculations. A copy is kept in the audit log.`}
        destructive
        confirmLabel="Delete"
        loading={del.isPending}
        onConfirm={() => deleting && del.mutate(deleting)}
      />
    </div>
  );
}

const schema = z.object({
  title: z.string().trim().min(2, 'Title is required'),
  category: z.enum(['RENT', 'ELECTRICITY', 'TRANSPORTATION', 'SALARIES', 'MAINTENANCE', 'OTHER']),
  amount: z.coerce.number({ invalid_type_error: 'Required' }).positive('Must be greater than 0'),
  date: z.string().min(1, 'Select a date'),
  description: z.string().optional(),
});

function ExpenseDialog({ expense, onClose }: { expense: Expense | null; onClose: () => void }) {
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: expense
      ? { title: expense.title, category: expense.category, amount: Number(expense.amount), date: expense.date, description: expense.description ?? '' }
      : { category: 'OTHER', date: todayISO(), description: '' },
  });
  const save = useApiMutation(
    async (v: z.infer<typeof schema>) => (expense ? api.patch(`/expenses/${expense.id}`, v) : api.post('/expenses', v)),
    { success: 'Expense saved', invalidate: [['expenses'], ['dashboard'], ['reports']], onSuccess: onClose },
  );
  const e = form.formState.errors;
  const submit = form.handleSubmit((v) => save.mutate(v));
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={expense ? 'Edit expense' : 'Record expense'}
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
        <Field label="Title" error={e.title?.message} required className="sm:col-span-2">
          <Input {...form.register('title')} placeholder="e.g. Shop rent – March" />
        </Field>
        <Field label="Category" required>
          <NativeSelect {...form.register('category')}>
            {CATS.map((c) => (
              <option key={c} value={c}>
                {EXPENSE_LABELS[c]}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Amount" error={e.amount?.message} required>
          <Input type="number" min="0" step="0.01" {...form.register('amount')} />
        </Field>
        <Field label="Date" error={e.date?.message} required>
          <Input type="date" max={todayISO()} {...form.register('date')} />
        </Field>
        <Field label="Description" className="sm:col-span-2">
          <Textarea rows={3} {...form.register('description')} />
        </Field>
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}
