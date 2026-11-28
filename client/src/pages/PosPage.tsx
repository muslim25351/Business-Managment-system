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
import { printElement } from '@/lib/print';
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

  /**
   * Enter in the search box adds the product whose SKU matches exactly, or the only
   * result. Barcode scanners type the code and press Enter, so scanning just works.
   */
  function onSearchKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const term = search.trim().toLowerCase();
    if (!term) return;
    const list = products.data?.data ?? [];
    const match = list.find((p) => p.sku.toLowerCase() === term) ?? (list.length === 1 ? list[0] : undefined);
    if (!match) {
      toast.info(list.length ? 'Several products match. Tap the one you want.' : `No available product matches "${search.trim()}"`);
      return;
    }
    add(match);
    setSearch('');
  }

  const cartRef = useRef<HTMLDivElement>(null);
  const receiptRef = useRef<HTMLDivElement>(null);
  const itemCount = cart.reduce((s, l) => s + l.quantity, 0);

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
    <div className={cn(cart.length > 0 && 'pb-24 xl:pb-0')}>
      <PageHeader title="Point of Sale" description="Search or scan a product, build the cart and complete the sale" />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
        {/* Product picker */}
        <Card className="min-w-0">
          <div className="flex flex-col gap-2 border-b p-4 sm:flex-row">
            <SearchInput
              value={search}
              onChange={setSearch}
              onKeyDown={onSearchKey}
              placeholder="Search by name, or scan / type a SKU and press Enter"
              className="flex-1"
              autoFocus
            />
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
                    'group relative flex flex-col rounded-lg border bg-card p-3 text-left transition-all hover:-translate-y-0.5 hover:border-primary/60 hover:shadow-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0',
                    inCart > 0 && 'border-primary ring-1 ring-primary',
                  )}
                >
                  {inCart > 0 && (
                    <span className="absolute right-2 top-2 flex h-6 min-w-[1.5rem] items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground tabular animate-in zoom-in-50">
                      {inCart}
                    </span>
                  )}
                  <ProductThumb url={p.imageUrl} size={48} />
                  <p className="mt-2 line-clamp-2 text-sm font-medium leading-tight">{p.name}</p>
                  <p className="text-xs text-muted-foreground">{p.sku}</p>
                  <div className="mt-auto flex flex-wrap items-end justify-between gap-1 pt-2">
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
        <Card ref={cartRef} className="h-fit min-w-0 scroll-mt-20 xl:sticky xl:top-20">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="flex items-center gap-2">
              <ShoppingCart className="h-4 w-4" /> Cart
              {cart.length > 0 && (
                <span className="text-sm font-normal text-muted-foreground">
                  ({itemCount} item{itemCount === 1 ? '' : 's'})
                </span>
              )}
            </CardTitle>
            {cart.length > 0 && (
              <Button variant="ghost" size="sm" onClick={reset}>
                <X /> Clear
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            {cart.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-md border border-dashed py-10 text-center text-sm text-muted-foreground">
                <ShoppingCart className="h-8 w-8 text-muted-foreground/50" />
                <p>Tap a product, or scan its barcode, to add it</p>
              </div>
            ) : (
              <div className="max-h-[38vh] space-y-2 overflow-y-auto pr-1">
                {cart.map((l) => (
                  <div key={l.product.id} className="rounded-md border p-2.5 animate-in fade-in-0 slide-in-from-top-1">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium" title={l.product.name}>
                          {l.product.name}
                        </p>
                        <p className="text-xs text-muted-foreground tabular">
                          {money(l.product.sellingPrice)} each · {l.product.quantity} available
                        </p>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="-mr-1 -mt-1 h-7 w-7 text-muted-foreground hover:text-destructive"
                        onClick={() => setCart((c) => c.filter((x) => x.product.id !== l.product.id))}
                        aria-label={`Remove ${l.product.name}`}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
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
                      <span className="text-right text-sm font-semibold tabular">
                        {money(Number(l.product.sellingPrice) * l.quantity)}
                      </span>
                    </div>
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
                  <div className="flex flex-wrap items-center gap-2">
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
                    aria-label="Amount tendered"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 shrink-0"
                    disabled={total <= 0}
                    onClick={() => setAmountTendered(total.toFixed(2))}
                  >
                    Exact
                  </Button>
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

      {/* Phones and tablets: the cart sits below the products, so keep the total in reach */}
      {cart.length > 0 && (
        <div className="no-print fixed inset-x-0 bottom-0 z-20 border-t bg-card/95 p-3 shadow-[0_-4px_16px_rgb(15_23_42/0.08)] backdrop-blur animate-in slide-in-from-bottom-4 lg:left-60 xl:hidden">
          <div className="mx-auto flex max-w-3xl items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted-foreground">
                {itemCount} item{itemCount === 1 ? '' : 's'} in cart
              </p>
              <p className="text-lg font-semibold tabular">{money(total)}</p>
            </div>
            <Button size="lg" variant="success" onClick={() => cartRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
              <ShoppingCart /> Checkout
            </Button>
          </div>
        </div>
      )}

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
            <Button variant="outline" onClick={() => printElement(receiptRef.current?.querySelector<HTMLElement>('.print-area'))}>
              <Printer /> Print
            </Button>
            <Button onClick={() => setCompleted(null)}>New sale</Button>
          </>
        }
      >
        {completed && (
          <div ref={receiptRef}>
            <div className="mb-1 flex items-center justify-center gap-2 text-sm font-medium text-success">
              <CheckCircle2 className="h-5 w-5" /> {completed.receiptNo} · {money(completed.totalAmount)}
            </div>
            <Receipt sale={completed} settings={settings} className="rounded-md border" />
          </div>
        )}
      </Modal>
    </div>
  );
}
