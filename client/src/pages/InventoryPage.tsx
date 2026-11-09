import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Download, SlidersHorizontal } from 'lucide-react';
import { api } from '@/lib/api';
import { dateTime, money, MOVEMENT_LABELS, number } from '@/lib/format';
import { STOCK_KEYS, useApiMutation, useCategories, useDebounce, usePaged } from '@/lib/hooks';
import type { InventoryRow, Movement, MovementType } from '@/lib/types';
import { downloadCsv } from '@/lib/export';
import { Field, PageHeader, Pagination, QueryState, SearchInput, StatCard, StockBadge, EmptyState } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import {
  Badge,
  Card,
  Input,
  NativeSelect,
  Table,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  TBody,
  TD,
  TH,
  THead,
  TR,
  Textarea,
} from '@/components/ui/primitives';
import { cn } from '@/lib/utils';

interface Valuation {
  categories: { categoryId: string; category: string; products: number; units: number; costValue: number; retailValue: number }[];
  totals: { products: number; units: number; costValue: number; retailValue: number };
}

export default function InventoryPage() {
  const valuation = useQuery({
    queryKey: ['inventory', 'valuation'],
    queryFn: async () => (await api.get<Valuation>('/inventory/valuation')).data,
  });
  const t = valuation.data?.totals;

  return (
    <div className="space-y-6">
      <PageHeader title="Inventory" description="Stock levels, movement history and valuation. Quantities update automatically after every sale and stock entry." />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Active products" value={number(t?.products)} loading={valuation.isLoading} />
        <StatCard label="Units on hand" value={number(t?.units)} loading={valuation.isLoading} />
        <StatCard label="Value at cost" value={money(t?.costValue)} hint="Inventory valuation" tone="primary" loading={valuation.isLoading} />
        <StatCard label="Value at selling price" value={money(t?.retailValue)} loading={valuation.isLoading} />
      </div>
      <Tabs defaultValue="levels">
        <TabsList>
          <TabsTrigger value="levels">Stock levels</TabsTrigger>
          <TabsTrigger value="movements">Movement history</TabsTrigger>
          <TabsTrigger value="valuation">Valuation by category</TabsTrigger>
        </TabsList>
        <TabsContent value="levels">
          <StockLevels />
        </TabsContent>
        <TabsContent value="movements">
          <MovementHistory />
        </TabsContent>
        <TabsContent value="valuation">
          <Card>
            <Table>
              <THead>
                <TR>
                  <TH>Category</TH>
                  <TH className="text-right">Products</TH>
                  <TH className="text-right">Units</TH>
                  <TH className="text-right">Value at cost</TH>
                  <TH className="text-right">Value at selling price</TH>
                </TR>
              </THead>
              <TBody>
                {valuation.data?.categories.map((c) => (
                  <TR key={c.categoryId}>
                    <TD className="font-medium">{c.category}</TD>
                    <TD className="text-right tabular">{c.products}</TD>
                    <TD className="text-right tabular">{number(c.units)}</TD>
                    <TD className="text-right tabular">{money(c.costValue)}</TD>
                    <TD className="text-right tabular">{money(c.retailValue)}</TD>
                  </TR>
                ))}
                {t && (
                  <TR className="bg-muted/50 font-semibold">
                    <TD>Total</TD>
                    <TD className="text-right tabular">{t.products}</TD>
                    <TD className="text-right tabular">{number(t.units)}</TD>
                    <TD className="text-right tabular">{money(t.costValue)}</TD>
                    <TD className="text-right tabular">{money(t.retailValue)}</TD>
                  </TR>
                )}
              </TBody>
            </Table>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function StockLevels() {
  const categories = useCategories();
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const debounced = useDebounce(search);
  useEffect(() => setPage(1), [debounced, categoryId, status]);
  const [adjusting, setAdjusting] = useState<InventoryRow | null>(null);
  const params = { search: debounced, categoryId, status };
  const q = usePaged<InventoryRow>('inventory', '/inventory/summary', { ...params, page, pageSize: 20 });

  async function exportCsv() {
    const { data } = await api.get<{ data: InventoryRow[] }>('/inventory/summary', {
      params: { ...Object.fromEntries(Object.entries(params).filter(([, v]) => v)), pageSize: 200 },
    });
    downloadCsv(
      'inventory.csv',
      ['Product', 'SKU', 'Category', 'Initial', 'Received', 'Sold', 'Returned', 'Adjusted', 'Remaining', 'Min level', 'Status', 'Unit cost', 'Stock value'],
      data.data.map((r) => [r.name, r.sku, r.category, r.initialStock, r.stockReceived, r.quantitySold, r.returned, r.adjustments, r.remaining, r.minStockLevel, r.status, r.purchasePrice, r.stockValue]),
    );
  }

  return (
    <Card>
      <div className="flex flex-col gap-2 border-b p-4 md:flex-row md:items-center">
        <SearchInput value={search} onChange={setSearch} placeholder="Search product or SKU" className="md:w-72" />
        <NativeSelect className="md:w-48" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label="Category">
          <option value="">All categories</option>
          {categories.data?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect className="md:w-40" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          <option value="">All statuses</option>
          <option value="IN_STOCK">In stock</option>
          <option value="LOW_STOCK">Low stock</option>
          <option value="OUT_OF_STOCK">Out of stock</option>
        </NativeSelect>
        <Button variant="outline" className="md:ml-auto" onClick={exportCsv}>
          <Download /> Export CSV
        </Button>
      </div>
      <QueryState query={q} isEmpty={!q.data?.data.length} cols={8} empty={<EmptyState title="No products match" />}>
        <Table>
          <THead>
            <TR>
              <TH>Product</TH>
              <TH className="text-right">Initial</TH>
              <TH className="text-right">Received</TH>
              <TH className="text-right">Sold</TH>
              <TH className="text-right">Returned</TH>
              <TH className="text-right">Adjusted</TH>
              <TH className="text-right">Remaining</TH>
              <TH>Status</TH>
              <TH className="text-right">Value at cost</TH>
              <TH className="w-10" />
            </TR>
          </THead>
          <TBody>
            {q.data?.data.map((r) => (
              <TR key={r.id}>
                <TD>
                  <div className="font-medium">{r.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {r.sku} · {r.category}
                  </div>
                </TD>
                <TD className="text-right tabular">{r.initialStock}</TD>
                <TD className="text-right tabular">{r.stockReceived}</TD>
                <TD className="text-right tabular">{r.quantitySold}</TD>
                <TD className="text-right tabular">{r.returned || '—'}</TD>
                <TD className={cn('text-right tabular', r.adjustments < 0 && 'text-destructive')}>
                  {r.adjustments ? (r.adjustments > 0 ? `+${r.adjustments}` : r.adjustments) : '—'}
                </TD>
                <TD className="text-right text-base font-semibold tabular">{r.remaining}</TD>
                <TD>
                  <StockBadge status={r.status} />
                </TD>
                <TD className="text-right tabular">{money(r.stockValue)}</TD>
                <TD>
                  <Button variant="ghost" size="icon" title="Adjust stock" onClick={() => setAdjusting(r)}>
                    <SlidersHorizontal />
                  </Button>
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </QueryState>
      <Pagination meta={q.data?.meta} onPage={setPage} />
      {adjusting && (
        <AdjustStockDialog productId={adjusting.id} productName={adjusting.name} current={adjusting.remaining} onClose={() => setAdjusting(null)} />
      )}
    </Card>
  );
}

const MOVE_VARIANT: Record<MovementType, 'default' | 'success' | 'secondary' | 'warning' | 'destructive'> = {
  INITIAL: 'secondary',
  STOCK_IN: 'success',
  SALE: 'default',
  SALE_REVERSAL: 'warning',
  ADJUSTMENT: 'destructive',
};

function MovementHistory() {
  const [type, setType] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [type, from, to]);
  const q = usePaged<Movement>('inventory-movements', '/inventory/movements', { type, from, to, page, pageSize: 25 });

  return (
    <Card>
      <div className="flex flex-col gap-2 border-b p-4 md:flex-row md:items-center">
        <NativeSelect className="md:w-44" value={type} onChange={(e) => setType(e.target.value)} aria-label="Movement type">
          <option value="">All movements</option>
          {(Object.keys(MOVEMENT_LABELS) as MovementType[]).map((t) => (
            <option key={t} value={t}>
              {MOVEMENT_LABELS[t]}
            </option>
          ))}
        </NativeSelect>
        <Input type="date" className="md:w-40" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" />
        <Input type="date" className="md:w-40" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" />
      </div>
      <QueryState query={q} isEmpty={!q.data?.data.length} cols={6} empty={<EmptyState title="No movements recorded" />}>
        <Table>
          <THead>
            <TR>
              <TH>Date</TH>
              <TH>Product</TH>
              <TH>Type</TH>
              <TH className="text-right">Change</TH>
              <TH className="text-right">Balance</TH>
              <TH>Reason / reference</TH>
              <TH>By</TH>
            </TR>
          </THead>
          <TBody>
            {q.data?.data.map((m) => (
              <TR key={m.id}>
                <TD className="whitespace-nowrap text-muted-foreground">{dateTime(m.createdAt)}</TD>
                <TD>
                  <div className="font-medium">{m.product.name}</div>
                  <div className="text-xs text-muted-foreground">{m.product.sku}</div>
                </TD>
                <TD>
                  <Badge variant={MOVE_VARIANT[m.type]}>{MOVEMENT_LABELS[m.type]}</Badge>
                </TD>
                <TD className={cn('text-right font-medium tabular', m.quantityChange < 0 ? 'text-destructive' : 'text-success')}>
                  {m.quantityChange > 0 ? `+${m.quantityChange}` : m.quantityChange}
                </TD>
                <TD className="text-right tabular">{m.balanceAfter}</TD>
                <TD className="max-w-xs truncate text-muted-foreground" title={m.reason ?? ''}>
                  {m.reason || '—'}
                </TD>
                <TD className="text-muted-foreground">{m.performedBy.name}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </QueryState>
      <Pagination meta={q.data?.meta} onPage={setPage} />
    </Card>
  );
}

const adjustSchema = z.object({
  mode: z.enum(['CHANGE', 'SET']),
  quantity: z.coerce.number({ invalid_type_error: 'Required' }).int('Whole numbers only'),
  reason: z.string().trim().min(5, 'Describe the reason (min 5 characters)'),
});

/** Admin-only stock correction with a mandatory reason (recorded in the ledger and audit log). */
export function AdjustStockDialog({
  productId,
  productName,
  current,
  onClose,
}: {
  productId: string;
  productName: string;
  current: number;
  onClose: () => void;
}) {
  const form = useForm<z.infer<typeof adjustSchema>>({
    resolver: zodResolver(adjustSchema),
    defaultValues: { mode: 'CHANGE', reason: '' },
  });
  const mode = form.watch('mode');
  const qty = Number(form.watch('quantity'));
  const resulting = Number.isFinite(qty) ? (mode === 'SET' ? qty : current + qty) : current;

  const m = useApiMutation(
    async (v: z.infer<typeof adjustSchema>) =>
      (await api.post<{ unusual: boolean }>('/inventory/adjustments', { ...v, productId })).data,
    {
      success: (r) => (r.unusual ? 'Adjustment saved (flagged as unusual)' : 'Stock adjusted'),
      invalidate: [...STOCK_KEYS, ['inventory-movements']],
      onSuccess: onClose,
    },
  );
  const e = form.formState.errors;
  const submit = form.handleSubmit((v) => m.mutate(v));

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title="Adjust stock"
      description={`${productName} · current quantity ${current}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={m.isPending} onClick={submit} disabled={resulting < 0}>
            Save adjustment
          </Button>
        </>
      }
    >
      <form className="space-y-3" onSubmit={submit}>
        <Field label="Adjustment type">
          <NativeSelect {...form.register('mode')}>
            <option value="CHANGE">Add or remove units (e.g. -2 for breakage)</option>
            <option value="SET">Set counted quantity (stock take)</option>
          </NativeSelect>
        </Field>
        <Field label={mode === 'SET' ? 'Counted quantity' : 'Quantity change (+/-)'} error={e.quantity?.message} required>
          <Input type="number" step="1" {...form.register('quantity')} autoFocus />
        </Field>
        <p className={cn('text-sm', resulting < 0 ? 'text-destructive' : 'text-muted-foreground')}>
          Resulting quantity: <span className="font-semibold tabular">{resulting}</span>
          {resulting < 0 && ' (stock cannot be negative)'}
        </p>
        <Field label="Reason" error={e.reason?.message} required>
          <Textarea rows={3} {...form.register('reason')} placeholder="e.g. 2 cups broken during unpacking" />
        </Field>
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}
