import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { dateTime, money, PAYMENT_LABELS } from '@/lib/format';
import { cleanParams, useDebounce, usePaged } from '@/lib/hooks';
import { downloadCsv } from '@/lib/export';
import type { PaymentMethod, Paged, Sale, User } from '@/lib/types';
import { EmptyState, PageHeader, Pagination, QueryState, SearchInput } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, NativeSelect, Table, TBody, TD, TH, THead, TR } from '@/components/ui/primitives';

export default function TransactionsPage({ mine, salespersonId: fixedSp }: { mine?: boolean; salespersonId?: string }) {
  const { isAdmin } = useAuth();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [salespersonId, setSalespersonId] = useState(fixedSp ?? '');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const debounced = useDebounce(search);
  useEffect(() => setPage(1), [debounced, status, paymentMethod, salespersonId, from, to]);

  const users = usePaged<User>('users', '/users', { pageSize: 200 }, { enabled: isAdmin && !mine && !fixedSp });
  const filters = { search: debounced, status, paymentMethod, salespersonId, from, to };
  const q = usePaged<Sale>('sales', '/sales', { ...filters, page, pageSize: 20 });
  const totals = (q.data as unknown as { totals?: { completedRevenue: number; completedCount: number } })?.totals;
  const embedded = !!fixedSp;

  async function exportCsv() {
    const { data } = await api.get<Paged<Sale>>('/sales', { params: { ...cleanParams(filters), pageSize: 200 } });
    downloadCsv(
      'transactions.csv',
      ['Receipt', 'Date', 'Salesperson', 'Items', 'Subtotal', 'Discount', 'Total', ...(isAdmin ? ['COGS', 'Gross profit'] : []), 'Payment', 'Status'],
      data.data.map((s) => [
        s.receiptNo,
        dateTime(s.createdAt),
        s.salesperson.name,
        s.itemCount,
        s.subtotal,
        s.discountAmount,
        s.totalAmount,
        ...(isAdmin ? [s.totalCost, s.grossProfit] : []),
        s.paymentMethod ? PAYMENT_LABELS[s.paymentMethod] : '',
        s.status,
      ]),
    );
  }

  return (
    <div>
      {!embedded && (
        <PageHeader
          title={mine ? 'My Sales' : 'Transactions'}
          description={mine ? 'All sales you have processed' : 'Every sale recorded in the shop, including refunds'}
          actions={
            <Button variant="outline" onClick={exportCsv}>
              <Download /> Export CSV
            </Button>
          }
        />
      )}
      <Card>
        <div className="flex flex-col flex-wrap gap-2 border-b p-4 md:flex-row md:items-center">
          <SearchInput value={search} onChange={setSearch} placeholder="Receipt #, customer or product" className="md:w-64" />
          <Input type="date" className="md:w-40" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
          <Input type="date" className="md:w-40" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
          <NativeSelect className="md:w-36" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
            <option value="">All statuses</option>
            <option value="COMPLETED">Completed</option>
            <option value="REFUNDED">Refunded</option>
          </NativeSelect>
          <NativeSelect className="md:w-40" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} aria-label="Payment">
            <option value="">All payments</option>
            {(Object.keys(PAYMENT_LABELS) as PaymentMethod[]).map((m) => (
              <option key={m} value={m}>
                {PAYMENT_LABELS[m]}
              </option>
            ))}
          </NativeSelect>
          {isAdmin && !mine && !fixedSp && (
            <NativeSelect className="md:w-44" value={salespersonId} onChange={(e) => setSalespersonId(e.target.value)} aria-label="Salesperson">
              <option value="">All salespeople</option>
              {users.data?.data.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </NativeSelect>
          )}
          {totals && (
            <span className="text-sm text-muted-foreground md:ml-auto">
              {totals.completedCount} completed · <b className="text-foreground">{money(totals.completedRevenue)}</b>
            </span>
          )}
        </div>
        <QueryState query={q} isEmpty={!q.data?.data.length} cols={7} empty={<EmptyState title="No transactions found" />}>
          <Table>
            <THead>
              <TR>
                <TH>Receipt</TH>
                <TH>Date</TH>
                {!mine && <TH>Salesperson</TH>}
                <TH className="text-right">Items</TH>
                <TH className="text-right">Discount</TH>
                <TH className="text-right">Total</TH>
                {isAdmin && <TH className="text-right">Profit</TH>}
                <TH>Payment</TH>
                <TH>Status</TH>
              </TR>
            </THead>
            <TBody>
              {q.data?.data.map((s) => (
                <TR key={s.id}>
                  <TD>
                    <Link to={`/sales/${s.id}`} className="font-medium text-primary hover:underline">
                      {s.receiptNo}
                    </Link>
                    {s.customerName && <div className="text-xs text-muted-foreground">{s.customerName}</div>}
                  </TD>
                  <TD className="whitespace-nowrap text-muted-foreground">{dateTime(s.createdAt)}</TD>
                  {!mine && <TD>{s.salesperson.name}</TD>}
                  <TD className="text-right tabular">{s.itemCount}</TD>
                  <TD className="text-right tabular text-muted-foreground">
                    {Number(s.discountAmount) > 0 ? `-${money(s.discountAmount)}` : '—'}
                  </TD>
                  <TD className="text-right font-medium tabular">{money(s.totalAmount)}</TD>
                  {isAdmin && <TD className="text-right tabular text-muted-foreground">{money(s.grossProfit)}</TD>}
                  <TD>{s.paymentMethod ? PAYMENT_LABELS[s.paymentMethod] : '—'}</TD>
                  <TD>
                    {s.status === 'COMPLETED' ? <Badge variant="success">Completed</Badge> : <Badge variant="destructive">Refunded</Badge>}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </QueryState>
        <Pagination meta={q.data?.meta} onPage={setPage} />
      </Card>
    </div>
  );
}
