import { useMemo, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CheckCircle2, Download, Minus, Plus, Printer, ShoppingCart, Trash2, X } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { money, PAYMENT_LABELS } from '@/lib/format';
import { STOCK_KEYS, useCategories, useProductSearch } from '@/lib/hooks';
import type { PaymentMethod, Product, Sale } from '@/lib/types';
import { cn } from '@/lib/utils';
import { EmptyState, PageHeader, SearchInput, StockBadge } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/dialog';
import { Card, CardContent, CardHeader, CardTitle, Input, NativeSelect, Skeleton } from '@/components/ui/primitives';
import { Receipt, downloadReceiptPdf } from '@/components/Receipt';
import { ProductThumb } from './ProductsPage';

interface CartLine {
  product: Product;
  quantity: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export default function PosPage() {
  const { user, isAdmin, settings } = useAuth();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const products = useProductSearch(search, { categoryId, status: 'AVAILABLE' });
  const categories = useCategories();

  const [cart, setCart] = useState<CartLine[]>([]);
  const [discountType, setDiscountType] = useState<'PERCENT' | 'AMOUNT'>('PERCENT');
  const [discountValue, setDiscountValue] = useState('');
  const [payment, setPayment] = useState<PaymentMethod>('CASH');
  const [paymentRef, setPaymentRef] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [amountTendered, setAmountTendered] = useState('');
  const [completed, setCompleted] = useState<Sale | null>(null);
  // One idempotency key per checkout attempt: retries / double-clicks reuse it
  const requestId = useRef<string>(crypto.randomUUID());

  const canDiscount = isAdmin || !!user?.canApplyDiscount;
  const maxPct = isAdmin ? 100 : Number(user?.maxDiscountPercent ?? 0);

  const subtotal = useMemo(() => round2(cart.reduce((s, l) => s + Number(l.product.sellingPrice) * l.quantity, 0)), [cart]);
  const dv = Number(discountValue) || 0;
  const discount = canDiscount ? round2(discountType === 'PERCENT' ? (subtotal * dv) / 100 : dv) : 0;
  const discountPct = subtotal > 0 ? (discount / subtotal) * 100 : 0;
  const discountError =
    discount > subtotal ? 'Discount exceeds subtotal' : discountPct > maxPct + 1e-9 ? `Your limit is ${maxPct}%` : null;
  const total = round2(Math.max(0, subtotal - discount));
  const change = payment === 'CASH' && amountTendered ? round2(Number(amountTendered) - total) : null;

  function add(p: Product) {
    setCart((c) => {
      const existing = c.find((l) => l.product.id === p.id);
      if (existing) {
        if (existing.quantity >= p.quantity) {
          toast.warning(`Only ${p.quantity} "${p.name}" in stock`);
          return c;
        }
        return c.map((l) => (l.product.id === p.id ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [...c, { product: p, quantity: 1 }];
    });
  }

  function setQty(id: string, qty: number) {
    setCart((c) =>
      c.map((l) => {
        if (l.product.id !== id) return l;
        const q = Math.max(1, Math.min(Math.floor(qty) || 1, l.product.quantity));
        if (qty > l.product.quantity) toast.warning(`Only ${l.product.quantity} available`);
        return { ...l, quantity: q };
      }),
    );
  }

  function reset() {
    setCart([]);
    setDiscountValue('');
    setPaymentRef('');
    setCustomerName('');
    setAmountTendered('');
    setPayment('CASH');
    requestId.current = crypto.randomUUID();
  }

  const checkout = useMutation({
    mutationFn: async () =>
      (
        await api.post<Sale>('/sales', {
          clientRequestId: requestId.current,
          items: cart.map((l) => ({ productId: l.product.id, quantity: l.quantity })),
          discount: discount > 0 ? { type: 'AMOUNT', value: discount } : null,
          paymentMethod: payment,
          paymentReference: paymentRef || null,
          customerName: customerName || null,
        })
      ).data,
    onSuccess: (sale) => {
      for (const key of STOCK_KEYS) void qc.invalidateQueries({ queryKey: key });
      setCompleted(sale);
      reset();
      toast.success(`Sale ${sale.receiptNo} completed`);
    },
    onError: (err) => {
      toast.error(errorMessage(err));
      // Stock may have changed: refresh product availability
      void qc.invalidateQueries({ queryKey: ['products'] });
    },
  });

  const canCheckout = cart.length > 0 && !discountError && !checkout.isPending;

  return (
    <div>
      <PageHeader title="Point of Sale" description="Search products, build the cart and complete the sale" />
      <div className="grid gap-6 xl:grid-cols-[1fr_420px]">
        {/* Product picker */}
        <Card>
          <div className="flex flex-col gap-2 border-b p-4 sm:flex-row">
            <SearchInput value={search} onChange={setSearch} placeholder="Search by name or SKU…" className="flex-1" autoFocus />
            <NativeSelect className="sm:w-48" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label="Category">
              <option value="">All categories</option>
              {categories.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 2xl:grid-cols-4">
            {products.isLoading &&
              Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-36" />)}
            {products.data?.data.map((p) => {
              const inCart = cart.find((l) => l.product.id === p.id)?.quantity ?? 0;
              const left = p.quantity - inCart;
              return (
                <button
                  key={p.id}
                  onClick={() => add(p)}
                  disabled={left <= 0}
                  className={cn(
                    'group flex flex-col rounded-lg border bg-card p-3 text-left transition hover:border-primary hover:shadow-md disabled:cursor-not-allowed disabled:opacity-50',
                    inCart > 0 && 'border-primary ring-1 ring-primary',
                  )}
                >
                  <ProductThumb url={p.imageUrl} size={48} />
                  <p className="mt-2 line-clamp-2 text-sm font-medium leading-tight">{p.name}</p>
                  <p className="text-xs text-muted-foreground">{p.sku}</p>
                  <div className="mt-auto flex items-end justify-between gap-1 pt-2">
                    <span className="font-semibold tabular">{money(p.sellingPrice)}</span>
                    <StockBadge status={p.stockStatus} quantity={left} />
                  </div>
                </button>
              );
            })}
          </div>
          {products.data && products.data.data.length === 0 && (
            <EmptyState title="No products available" description="Products that are out of stock are hidden here." />
          )}
        </Card>

        {/* Cart */}
        <Card className="h-fit xl:sticky xl:top-20">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="flex items-center gap-2">
              <ShoppingCart className="h-4 w-4" /> Cart
              {cart.length > 0 && <span className="text-sm font-normal text-muted-foreground">({cart.length})</span>}
            </CardTitle>
            {cart.length > 0 && (
              <Button variant="ghost" size="sm" onClick={reset}>
                <X /> Clear
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            {cart.length === 0 ? (
              <p className="rounded-md border border-dashed py-10 text-center text-sm text-muted-foreground">
                Tap a product to add it to the cart
              </p>
            ) : (
              <div className="max-h-[38vh] space-y-2 overflow-y-auto pr-1">
                {cart.map((l) => (
                  <div key={l.product.id} className="flex items-center gap-2 rounded-md border p-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{l.product.name}</p>
                      <p className="text-xs text-muted-foreground tabular">
                        {money(l.product.sellingPrice)} · {l.product.quantity} available
                      </p>
                    </div>
                    <div className="flex items-center">
                      <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => setQty(l.product.id, l.quantity - 1)} aria-label="Decrease">
                        <Minus />
                      </Button>
                      <Input
                        className="h-7 w-12 px-1 text-center tabular"
                        type="number"
                        min={1}
                        max={l.product.quantity}
                        value={l.quantity}
                        onChange={(e) => setQty(l.product.id, Number(e.target.value))}
                        aria-label="Quantity"
                      />
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-7 w-7"
                        onClick={() => setQty(l.product.id, l.quantity + 1)}
                        disabled={l.quantity >= l.product.quantity}
                        aria-label="Increase"
                      >
                        <Plus />
                      </Button>
                    </div>
                    <span className="w-20 text-right text-sm font-medium tabular">
                      {money(Number(l.product.sellingPrice) * l.quantity)}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() => setCart((c) => c.filter((x) => x.product.id !== l.product.id))}
                      aria-label="Remove"
                    >
                      <Trash2 className="text-destructive" />
                    </Button>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-2 border-t pt-3 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Subtotal</span>
                <span className="tabular">{money(subtotal)}</span>
              </div>
              {canDiscount ? (
                <div>
                  <div className="flex items-center gap-2">
                    <span className="flex-1 text-muted-foreground">Discount</span>
                    <NativeSelect
                      className="h-8 w-20"
                      value={discountType}
                      onChange={(e) => setDiscountType(e.target.value as 'PERCENT' | 'AMOUNT')}
                      aria-label="Discount type"
                    >
                      <option value="PERCENT">%</option>
                      <option value="AMOUNT">Amt</option>
                    </NativeSelect>
                    <Input
                      className="h-8 w-24 text-right tabular"
                      type="number"
                      min={0}
                      step="0.01"
                      value={discountValue}
                      onChange={(e) => setDiscountValue(e.target.value)}
                      placeholder="0"
                      aria-label="Discount value"
                    />
                    <span className="w-20 text-right tabular text-destructive">-{money(discount)}</span>
                  </div>
                  {discountError ? (
                    <p className="mt-1 text-xs text-destructive">{discountError}</p>
                  ) : (
                    !isAdmin && <p className="mt-1 text-xs text-muted-foreground">Max {maxPct}% allowed</p>
                  )}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">Discounts require admin authorization.</p>
              )}
              <div className="flex items-center justify-between border-t pt-2 text-lg font-semibold">
                <span>Total</span>
                <span className="tabular">{money(total)}</span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(PAYMENT_LABELS) as PaymentMethod[]).map((m) => (
                  <Button
                    key={m}
                    type="button"
                    variant={payment === m ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setPayment(m)}
                  >
                    {PAYMENT_LABELS[m]}
                  </Button>
                ))}
              </div>
              {payment === 'CASH' ? (
                <div className="flex items-center gap-2 text-sm">
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    placeholder="Amount tendered"
                    value={amountTendered}
                    onChange={(e) => setAmountTendered(e.target.value)}
                  />
                  {change !== null && (
                    <span className={cn('whitespace-nowrap tabular', change < 0 ? 'text-destructive' : 'text-success')}>
                      {change < 0 ? `Short ${money(-change)}` : `Change ${money(change)}`}
                    </span>
                  )}
                </div>
              ) : (
                <Input placeholder="Payment reference (optional)" value={paymentRef} onChange={(e) => setPaymentRef(e.target.value)} />
              )}
              <Input placeholder="Customer name (optional)" value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
            </div>

            <Button
              size="lg"
              variant="success"
              className="w-full"
              disabled={!canCheckout || (change !== null && change < 0)}
              loading={checkout.isPending}
              onClick={() => checkout.mutate()}
            >
              <CheckCircle2 /> Complete sale · {money(total)}
            </Button>
          </CardContent>
        </Card>
      </div>

      <Modal
        open={!!completed}
        onOpenChange={(o) => !o && setCompleted(null)}
        title="Sale completed"
        description="Print or download the receipt for the customer."
        className="max-w-md"
        footer={
          <>
            <Button variant="outline" onClick={() => completed && downloadReceiptPdf(completed, settings)}>
              <Download /> PDF
            </Button>
            <Button variant="outline" onClick={() => window.print()}>
              <Printer /> Print
            </Button>
            <Button onClick={() => setCompleted(null)}>New sale</Button>
          </>
        }
      >
        {completed && <Receipt sale={completed} settings={settings} className="rounded-md border" />}
      </Modal>
    </div>
  );
}
