import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Download, Printer, Undo2 } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { dateTime, money, PAYMENT_LABELS } from '@/lib/format';
import { STOCK_KEYS, useApiMutation } from '@/lib/hooks';
import type { Sale } from '@/lib/types';
import { ErrorState, PageHeader, TableSkeleton } from '@/components/common';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Badge, Card, CardContent, CardHeader, CardTitle, Table, TBody, TD, TH, THead, TR, Textarea } from '@/components/ui/primitives';
import { Receipt, downloadReceiptPdf } from '@/components/Receipt';

export default function SaleDetailPage() {
  const { id } = useParams();
  const { isAdmin, settings } = useAuth();
  const [refundOpen, setRefundOpen] = useState(false);
  const [reason, setReason] = useState('');
  const q = useQuery({ queryKey: ['sales', id], queryFn: async () => (await api.get<Sale>(`/sales/${id}`)).data });
  const refund = useApiMutation(async () => (await api.post<Sale>(`/sales/${id}/refund`, { reason })).data, {
    success: 'Sale refunded and stock returned to inventory',
    invalidate: [...STOCK_KEYS, ['inventory-movements']],
    onSuccess: () => {
      setRefundOpen(false);
      setReason('');
    },
  });

  if (q.isLoading) return <TableSkeleton />;
  if (q.isError || !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const s = q.data;

  return (
    <div>
      <PageHeader
        title={`Sale ${s.receiptNo}`}
        description={dateTime(s.createdAt)}
        actions={
          <>
            <Button variant="outline" asChild>
              <Link to={isAdmin ? '/transactions' : '/my-sales'}>
                <ArrowLeft /> Back
              </Link>
            </Button>
            <Button variant="outline" onClick={() => downloadReceiptPdf(s, settings)}>
              <Download /> PDF
            </Button>
            <Button variant="outline" onClick={() => window.print()}>
              <Printer /> Print receipt
            </Button>
            {isAdmin && s.status === 'COMPLETED' && (
              <Button variant="destructive" onClick={() => setRefundOpen(true)}>
                <Undo2 /> Refund
              </Button>
            )}
          </>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <CardTitle>Items</CardTitle>
              {s.status === 'COMPLETED' ? <Badge variant="success">Completed</Badge> : <Badge variant="destructive">Refunded</Badge>}
            </CardHeader>
            <Table>
              <THead>
                <TR>
                  <TH>Product</TH>
                  <TH className="text-right">Qty</TH>
                  <TH className="text-right">Unit price</TH>
                  {isAdmin && <TH className="text-right">Unit cost</TH>}
                  <TH className="text-right">Line total</TH>
                </TR>
              </THead>
              <TBody>
                {s.items.map((i) => (
                  <TR key={i.id}>
                    <TD>
                      <div className="font-medium">{i.productName}</div>
                      <div className="text-xs text-muted-foreground">{i.sku}</div>
                    </TD>
                    <TD className="text-right tabular">{i.quantity}</TD>
                    <TD className="text-right tabular">{money(i.unitPrice)}</TD>
                    {isAdmin && <TD className="text-right tabular text-muted-foreground">{money(i.unitCost)}</TD>}
                    <TD className="text-right tabular">{money(i.lineTotal)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
          <Card>
            <CardContent className="grid gap-x-8 gap-y-2 pt-5 text-sm sm:grid-cols-2">
              <Row label="Salesperson" value={s.salesperson.name} />
              <Row label="Payment method" value={s.paymentMethod ? PAYMENT_LABELS[s.paymentMethod] : '—'} />
              {s.payments[0]?.reference && <Row label="Payment reference" value={s.payments[0].reference} />}
              {s.customerName && <Row label="Customer" value={s.customerName} />}
              <Row label="Subtotal" value={money(s.subtotal)} />
              <Row label="Discount" value={`-${money(s.discountAmount)}`} />
              <Row label="Amount paid" value={<b>{money(s.totalAmount)}</b>} />
              {isAdmin && <Row label="Cost of goods" value={money(s.totalCost)} />}
              {isAdmin && <Row label="Gross profit" value={money(s.grossProfit)} />}
              {s.status === 'REFUNDED' && (
                <>
                  <Row label="Refunded" value={`${dateTime(s.refundedAt)} by ${s.refundedBy?.name ?? '—'}`} />
                  <Row label="Refund reason" value={s.refundReason} />
                </>
              )}
            </CardContent>
          </Card>
        </div>
        <Card className="h-fit p-2">
          <Receipt sale={s} settings={settings} />
        </Card>
      </div>
      <ConfirmDialog
        open={refundOpen}
        onOpenChange={setRefundOpen}
        title={`Refund ${s.receiptNo}?`}
        description={`The sale will be marked as refunded (${money(s.totalAmount)}) and all items will be returned to stock. The original record is kept for auditing.`}
        confirmLabel="Refund sale"
        destructive
        loading={refund.isPending}
        onConfirm={() => refund.mutate(undefined)}
      >
        <Textarea placeholder="Reason for refund (required)" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} />
      </ConfirmDialog>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b py-1.5 last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right">{value}</span>
    </div>
  );
}
