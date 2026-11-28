import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { PackagePlus } from 'lucide-react';
import { api } from '@/lib/api';
import { date, money, todayISO } from '@/lib/format';
import { STOCK_KEYS, useApiMutation, useDebounce, usePaged, useProductSearch, useSuppliers } from '@/lib/hooks';
import type { Product, StockEntry } from '@/lib/types';
import { EmptyState, Field, PageHeader, Pagination, QueryState, SearchInput } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, Input, NativeSelect, Table, TBody, TD, TH, THead, TR, Textarea } from '@/components/ui/primitives';

const schema = z.object({
  productId: z.string().min(1, 'Select a product'),
  quantity: z.coerce.number({ invalid_type_error: 'Required' }).int('Whole numbers only').positive('Must be at least 1'),
  unitCost: z.coerce.number({ invalid_type_error: 'Required' }).min(0, 'Must be 0 or more'),
  supplierName: z.string().optional(),
  receivedAt: z.string().min(1, 'Select a date'),
  referenceNo: z.string().optional(),
  notes: z.string().optional(),
});
type Form = z.infer<typeof schema>;

export default function StockInPage() {
  const [params] = useSearchParams();
  const preselect = params.get('productId');
  const [productSearch, setProductSearch] = useState('');
  const products = useProductSearch(productSearch);
  const suppliers = useSuppliers();

  const preselected = useQuery({
    queryKey: ['products', preselect],
    queryFn: async () => (await api.get<Product>(`/products/${preselect}`)).data,
    enabled: !!preselect,
  });

  const form = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: { receivedAt: todayISO(), productId: preselect ?? '', supplierName: '', referenceNo: '', notes: '' },
  });
  const productId = form.watch('productId');
  const quantity = Number(form.watch('quantity')) || 0;
  const unitCost = Number(form.watch('unitCost')) || 0;

  const options = [...(products.data?.data ?? [])];
  if (preselected.data && !options.some((p) => p.id === preselected.data.id)) options.unshift(preselected.data);
  const selected = options.find((p) => p.id === productId);

  // Pre-fill cost and supplier from the selected product
  useEffect(() => {
    if (!selected) return;
    if (!form.getValues('unitCost')) form.setValue('unitCost', Number(selected.purchasePrice ?? 0));
    if (!form.getValues('supplierName') && selected.supplier) form.setValue('supplierName', selected.supplier.name);
  }, [selected?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = useApiMutation(
    async (v: Form) => {
      const receivedAt =
        v.receivedAt === todayISO() ? new Date().toISOString() : new Date(`${v.receivedAt}T12:00:00`).toISOString();
      return (await api.post<{ product: { name: string; quantity: number } }>('/inventory/stock-entries', { ...v, receivedAt })).data;
    },
    {
      success: (r) => `Stock recorded. ${r.product.name} now has ${r.product.quantity} units.`,
      invalidate: [...STOCK_KEYS, ['stock-entries'], ['suppliers'], ['inventory-movements']],
      onSuccess: () =>
        form.reset({ receivedAt: todayISO(), productId: '', supplierName: '', referenceNo: '', notes: '', quantity: undefined, unitCost: undefined }),
    },
  );
  const e = form.formState.errors;

  return (
    <div className="space-y-6">
      <PageHeader title="Stock In" description="Record goods received from suppliers. Quantities are added to existing stock and every entry is kept in history." />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[420px_minmax(0,1fr)]">
        <Card className="h-fit min-w-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <PackagePlus className="h-4 w-4" /> New stock entry
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form className="space-y-3" onSubmit={form.handleSubmit((v) => save.mutate(v))} noValidate>
              <Field label="Product" error={e.productId?.message} required>
                <SearchInput value={productSearch} onChange={setProductSearch} placeholder="Search product…" />
                <NativeSelect {...form.register('productId')} className="mt-2" size={1}>
                  <option value="">Select a product…</option>
                  {options.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku}) · {p.quantity} in stock
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              {selected && (
                <div className="rounded-md bg-muted p-3 text-sm">
                  Current stock: <b className="tabular">{selected.quantity}</b>
                  {quantity > 0 && (
                    <>
                      {' '}
                      → after this entry: <b className="tabular text-success">{selected.quantity + quantity}</b>
                    </>
                  )}
                  <div className="text-xs text-muted-foreground">Current average cost {money(selected.purchasePrice)}</div>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <Field label="Quantity received" error={e.quantity?.message} required>
                  <Input type="number" min="1" step="1" {...form.register('quantity')} />
                </Field>
                <Field label="Cost per unit" error={e.unitCost?.message} required>
                  <Input type="number" min="0" step="0.01" {...form.register('unitCost')} />
                </Field>
              </div>
              <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
                <span className="text-muted-foreground">Total purchase cost</span>
                <span className="font-semibold tabular">{money(quantity * unitCost)}</span>
              </div>
              <Field label="Supplier">
                <Input list="stock-suppliers" {...form.register('supplierName')} placeholder="Type or pick a supplier" />
                <datalist id="stock-suppliers">
                  {suppliers.data?.map((s) => <option key={s.id} value={s.name} />)}
                </datalist>
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Date received" error={e.receivedAt?.message} required>
                  <Input type="date" max={todayISO()} {...form.register('receivedAt')} />
                </Field>
                <Field label="Reference no.">
                  <Input {...form.register('referenceNo')} placeholder="Invoice / delivery #" />
                </Field>
              </div>
              <Field label="Notes">
                <Textarea rows={2} {...form.register('notes')} />
              </Field>
              <Button type="submit" className="w-full" loading={save.isPending}>
                Record stock entry
              </Button>
            </form>
          </CardContent>
        </Card>
        <StockEntryHistory />
      </div>
    </div>
  );
}

function StockEntryHistory() {
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const debounced = useDebounce(search);
  useEffect(() => setPage(1), [debounced, from, to]);
  const q = usePaged<StockEntry>('stock-entries', '/inventory/stock-entries', { search: debounced, from, to, page, pageSize: 15 });
  const totals = (q.data as unknown as { totals?: { quantity: number; totalCost: number } })?.totals;

  return (
    <Card className="min-w-0">
      <CardHeader className="pb-0">
        <CardTitle>Stock entry history</CardTitle>
      </CardHeader>
      <div className="flex flex-col gap-2 border-b p-4 md:flex-row md:items-center">
        <SearchInput value={search} onChange={setSearch} placeholder="Product, SKU or reference" className="md:w-64" />
        <Input type="date" className="md:w-40" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" />
        <Input type="date" className="md:w-40" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" />
        {totals && (
          <span className="text-sm text-muted-foreground md:ml-auto">
            {totals.quantity} units · <b className="text-foreground">{money(totals.totalCost)}</b>
          </span>
        )}
      </div>
      <QueryState query={q} isEmpty={!q.data?.data.length} cols={6} empty={<EmptyState title="No stock entries yet" />}>
        <Table>
          <THead>
            <TR>
              <TH>Date</TH>
              <TH>Product</TH>
              <TH className="text-right">Qty</TH>
              <TH className="text-right">Unit cost</TH>
              <TH className="text-right">Total</TH>
              <TH className="min-w-[150px]">Supplier / ref</TH>
              <TH className="hidden 2xl:table-cell">By</TH>
            </TR>
          </THead>
          <TBody>
            {q.data?.data.map((s) => (
              <TR key={s.id}>
                <TD className="whitespace-nowrap text-muted-foreground">{date(s.receivedAt)}</TD>
                <TD>
                  <div className="font-medium">{s.product.name}</div>
                  <div className="text-xs text-muted-foreground">
                    #{s.entryNumber} · {s.product.sku}
                  </div>
                </TD>
                <TD className="text-right tabular font-medium text-success">+{s.quantity}</TD>
                <TD className="text-right tabular">{money(s.unitCost)}</TD>
                <TD className="text-right tabular">{money(s.totalCost)}</TD>
                <TD className="text-muted-foreground">
                  {s.supplier?.name ?? '—'}
                  {s.referenceNo && <div className="text-xs">Ref {s.referenceNo}</div>}
                </TD>
                <TD className="hidden whitespace-nowrap text-muted-foreground 2xl:table-cell">{s.receivedBy.name}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </QueryState>
      <Pagination meta={q.data?.meta} onPage={setPage} />
    </Card>
  );
}
