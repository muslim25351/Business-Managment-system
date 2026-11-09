import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Archive, ImagePlus, MoreHorizontal, Package, Pencil, PackagePlus, Plus, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { api, assetUrl, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { money, date } from '@/lib/format';
import { STOCK_KEYS, useApiMutation, useCategories, useDebounce, usePaged, useSuppliers } from '@/lib/hooks';
import type { Product } from '@/lib/types';
import { Field, PageHeader, Pagination, QueryState, SearchInput, StockBadge, EmptyState } from '@/components/common';
import { Button } from '@/components/ui/button';
import { ConfirmDialog, Modal } from '@/components/ui/dialog';
import { Card, Input, NativeSelect, Table, TBody, TD, TH, THead, TR, Textarea } from '@/components/ui/primitives';
import { Dropdown, DropdownContent, DropdownItem, DropdownTrigger } from '@/components/ui/dropdown';
import { AdjustStockDialog } from './InventoryPage';

export default function ProductsPage() {
  const { isAdmin } = useAuth();
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [status, setStatus] = useState('');
  const [archived, setArchived] = useState(false);
  const [page, setPage] = useState(1);
  const debounced = useDebounce(search);
  useEffect(() => setPage(1), [debounced, categoryId, status, archived]);

  const categories = useCategories();
  const q = usePaged<Product>('products', '/products', {
    search: debounced,
    categoryId,
    status,
    archived: archived ? 'true' : undefined,
    page,
    pageSize: 15,
  });

  const [editing, setEditing] = useState<Product | null | 'new'>(null);
  const [archiving, setArchiving] = useState<Product | null>(null);
  const [adjusting, setAdjusting] = useState<Product | null>(null);

  const archive = useApiMutation(async (p: Product) => (await api.delete<{ archived: boolean }>(`/products/${p.id}`)).data, {
    success: (r) => (r.archived ? 'Product archived. Its sales history is preserved.' : 'Product deleted'),
    invalidate: STOCK_KEYS,
    onSuccess: () => setArchiving(null),
  });
  const restore = useApiMutation(async (p: Product) => (await api.post(`/products/${p.id}/restore`)).data, {
    success: 'Product restored',
    invalidate: STOCK_KEYS,
  });

  return (
    <div>
      <PageHeader
        title="Products"
        description={isAdmin ? 'Manage your product catalog, prices and stock levels' : 'Browse products, prices and available stock'}
        actions={
          isAdmin && (
            <Button onClick={() => setEditing('new')}>
              <Plus /> Add product
            </Button>
          )
        }
      />
      <Card>
        <div className="flex flex-col gap-2 border-b p-4 md:flex-row md:items-center">
          <SearchInput value={search} onChange={setSearch} placeholder="Search by name, SKU or description" className="md:w-80" />
          <NativeSelect className="md:w-48" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label="Category">
            <option value="">All categories</option>
            {categories.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect className="md:w-44" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Stock status">
            <option value="">Any stock status</option>
            <option value="AVAILABLE">Available</option>
            <option value="IN_STOCK">In stock</option>
            <option value="LOW_STOCK">Low stock</option>
            <option value="OUT_OF_STOCK">Out of stock</option>
          </NativeSelect>
          {isAdmin && (
            <label className="flex items-center gap-2 text-sm text-muted-foreground md:ml-auto">
              <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} />
              Show archived
            </label>
          )}
        </div>
        <QueryState
          query={q}
          isEmpty={!q.data?.data.length}
          cols={6}
          empty={
            <EmptyState
              title="No products found"
              description={search || categoryId || status ? 'Try changing the filters.' : 'Add your first product to get started.'}
              action={isAdmin && !search && <Button onClick={() => setEditing('new')}><Plus /> Add product</Button>}
            />
          }
        >
          <Table>
            <THead>
              <TR>
                <TH>Product</TH>
                <TH>Category</TH>
                {isAdmin && <TH className="text-right">Cost</TH>}
                <TH className="text-right">Price</TH>
                <TH className="text-right">Stock</TH>
                <TH>Status</TH>
                {isAdmin && <TH className="w-10" />}
              </TR>
            </THead>
            <TBody>
              {q.data?.data.map((p) => (
                <TR key={p.id} className={!p.isActive ? 'opacity-60' : undefined}>
                  <TD>
                    <div className="flex items-center gap-3">
                      <ProductThumb url={p.imageUrl} />
                      <div className="min-w-0">
                        <div className="truncate font-medium">{p.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {p.sku}
                          {p.supplier && ` · ${p.supplier.name}`}
                        </div>
                      </div>
                    </div>
                  </TD>
                  <TD className="text-muted-foreground">{p.category?.name}</TD>
                  {isAdmin && <TD className="text-right tabular text-muted-foreground">{money(p.purchasePrice)}</TD>}
                  <TD className="text-right tabular font-medium">{money(p.sellingPrice)}</TD>
                  <TD className="text-right tabular">{p.quantity}</TD>
                  <TD>
                    <StockBadge status={p.stockStatus} />
                  </TD>
                  {isAdmin && (
                    <TD>
                      <Dropdown>
                        <DropdownTrigger asChild>
                          <Button variant="ghost" size="icon" aria-label="Actions">
                            <MoreHorizontal />
                          </Button>
                        </DropdownTrigger>
                        <DropdownContent>
                          {p.isActive ? (
                            <>
                              <DropdownItem onSelect={() => setEditing(p)}>
                                <Pencil /> Edit
                              </DropdownItem>
                              <DropdownItem asChild>
                                <Link to={`/stock-in?productId=${p.id}`}>
                                  <PackagePlus /> Receive stock
                                </Link>
                              </DropdownItem>
                              <DropdownItem onSelect={() => setAdjusting(p)}>
                                <SlidersHorizontal /> Adjust stock
                              </DropdownItem>
                              <DropdownItem destructive onSelect={() => setArchiving(p)}>
                                <Archive /> Delete / archive
                              </DropdownItem>
                            </>
                          ) : (
                            <DropdownItem onSelect={() => restore.mutate(p)}>
                              <RotateCcw /> Restore
                            </DropdownItem>
                          )}
                        </DropdownContent>
                      </Dropdown>
                    </TD>
                  )}
                </TR>
              ))}
            </TBody>
          </Table>
        </QueryState>
        <Pagination meta={q.data?.meta} onPage={setPage} />
      </Card>

      {isAdmin && editing && (
        <ProductFormDialog product={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      )}
      <ConfirmDialog
        open={!!archiving}
        onOpenChange={(o) => !o && setArchiving(null)}
        title={`Delete "${archiving?.name}"?`}
        description="Products with sales or stock history are archived instead of deleted, so past records and reports stay accurate. Archived products can't be sold but can be restored later."
        confirmLabel="Delete / archive"
        destructive
        loading={archive.isPending}
        onConfirm={() => archiving && archive.mutate(archiving)}
      />
      {adjusting && <AdjustStockDialog productId={adjusting.id} productName={adjusting.name} current={adjusting.quantity} onClose={() => setAdjusting(null)} />}
    </div>
  );
}

export function ProductThumb({ url, size = 40 }: { url: string | null; size?: number }) {
  const src = assetUrl(url);
  return (
    <div className="flex shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted" style={{ width: size, height: size }}>
      {src ? <img src={src} alt="" className="h-full w-full object-cover" loading="lazy" /> : <Package className="h-1/2 w-1/2 text-muted-foreground" />}
    </div>
  );
}

const productSchema = z
  .object({
    name: z.string().trim().min(2, 'Product name is required'),
    sku: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9-_]*$/, 'Letters, numbers, - and _ only')
      .optional(),
    categoryId: z.string().min(1, 'Select a category'),
    description: z.string().optional(),
    imageUrl: z.string().optional(),
    supplierName: z.string().optional(),
    purchasePrice: z.coerce.number({ invalid_type_error: 'Required' }).min(0, 'Must be 0 or more'),
    sellingPrice: z.coerce.number({ invalid_type_error: 'Required' }).min(0, 'Must be 0 or more'),
    initialQuantity: z.coerce.number().int('Whole number').min(0).optional(),
    minStockLevel: z.coerce.number().int('Whole number').min(0, 'Must be 0 or more'),
  })
  .refine((d) => d.sellingPrice >= d.purchasePrice, {
    message: 'Selling price should not be below the purchase price',
    path: ['sellingPrice'],
  });
type ProductForm = z.infer<typeof productSchema>;

function ProductFormDialog({ product, onClose }: { product: Product | null; onClose: () => void }) {
  const { settings } = useAuth();
  const categories = useCategories();
  const suppliers = useSuppliers();
  const [uploading, setUploading] = useState(false);
  const form = useForm<ProductForm>({
    resolver: zodResolver(productSchema),
    defaultValues: product
      ? {
          name: product.name,
          sku: product.sku,
          categoryId: product.categoryId,
          description: product.description ?? '',
          imageUrl: product.imageUrl ?? '',
          supplierName: product.supplier?.name ?? '',
          purchasePrice: Number(product.purchasePrice),
          sellingPrice: Number(product.sellingPrice),
          minStockLevel: product.minStockLevel,
        }
      : { minStockLevel: settings?.defaultMinStockLevel ?? 5, initialQuantity: 0, sku: '', description: '', imageUrl: '' },
  });

  const save = useApiMutation(
    async (v: ProductForm) => {
      const body = { ...v, sku: v.sku || null };
      return product ? (await api.patch(`/products/${product.id}`, body)).data : (await api.post('/products', body)).data;
    },
    { success: product ? 'Product updated' : 'Product added', invalidate: [...STOCK_KEYS, ['categories']], onSuccess: onClose },
  );

  async function upload(file: File) {
    const fd = new FormData();
    fd.append('image', file);
    setUploading(true);
    try {
      const { data } = await api.post<{ url: string }>('/uploads/image', fd);
      form.setValue('imageUrl', data.url, { shouldDirty: true });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setUploading(false);
    }
  }

  const e = form.formState.errors;
  const imageUrl = form.watch('imageUrl');
  const submit = form.handleSubmit((v) => save.mutate(v));

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={product ? 'Edit product' : 'Add product'}
      description={product ? 'Stock quantity is changed through Stock In or adjustments.' : undefined}
      className="max-w-2xl"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={save.isPending} onClick={submit}>
            {product ? 'Save changes' : 'Add product'}
          </Button>
        </>
      }
    >
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={submit} noValidate>
        <Field label="Product name" error={e.name?.message} required className="sm:col-span-2">
          <Input {...form.register('name')} placeholder="e.g. Ceramic coffee cup 250ml" />
        </Field>
        <Field label="SKU / product code" error={e.sku?.message} hint="Leave blank to auto-generate">
          <Input {...form.register('sku')} className="uppercase" />
        </Field>
        <Field label="Category" error={e.categoryId?.message} required>
          <NativeSelect {...form.register('categoryId')}>
            <option value="">Select…</option>
            {categories.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label="Purchase price (cost per unit)" error={e.purchasePrice?.message} required>
          <Input type="number" step="0.01" min="0" {...form.register('purchasePrice')} />
        </Field>
        <Field label="Selling price" error={e.sellingPrice?.message} required>
          <Input type="number" step="0.01" min="0" {...form.register('sellingPrice')} />
        </Field>
        {!product && (
          <Field label="Initial stock quantity" error={e.initialQuantity?.message}>
            <Input type="number" min="0" step="1" {...form.register('initialQuantity')} />
          </Field>
        )}
        <Field label="Minimum stock alert level" error={e.minStockLevel?.message} required>
          <Input type="number" min="0" step="1" {...form.register('minStockLevel')} />
        </Field>
        <Field label="Supplier (optional)" className={product ? '' : 'sm:col-span-2'}>
          <Input list="supplier-list" {...form.register('supplierName')} placeholder="Type or pick a supplier" />
          <datalist id="supplier-list">
            {suppliers.data?.map((s) => <option key={s.id} value={s.name} />)}
          </datalist>
        </Field>
        <Field label="Description" className="sm:col-span-2">
          <Textarea rows={3} {...form.register('description')} />
        </Field>
        <Field label="Product image" className="sm:col-span-2">
          <div className="flex items-center gap-3">
            <ProductThumb url={imageUrl || null} size={64} />
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-muted">
              <ImagePlus className="h-4 w-4" />
              {uploading ? 'Uploading…' : 'Upload image'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(ev) => ev.target.files?.[0] && upload(ev.target.files[0])}
              />
            </label>
            {imageUrl && (
              <Button type="button" variant="ghost" size="sm" onClick={() => form.setValue('imageUrl', '')}>
                Remove
              </Button>
            )}
          </div>
        </Field>
        {product && <p className="text-xs text-muted-foreground sm:col-span-2">Date added: {date(product.createdAt)}</p>}
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}
