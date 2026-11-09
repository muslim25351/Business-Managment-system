import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { bucketLabel, money, number, PAYMENT_LABELS, PRESET_LABELS } from '@/lib/format';
import { cleanParams } from '@/lib/hooks';
import { downloadPdfReport } from '@/lib/export';
import type { PaymentMethod, RangeInfo, TopProduct } from '@/lib/types';
import { ChartCard, TimeBarChart } from '@/components/charts';
import { DateRangeFilter, ErrorState, PageHeader, rangeReady, StatCard, type RangeValue } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, Table, TBody, TD, TH, THead, TR } from '@/components/ui/primitives';

interface MySummary {
  transactions: number;
  itemsSold: number;
  grossSales: number;
  discounts: number;
  revenue: number;
  averageSale: number;
  refunds: { count: number; amount: number };
}
interface MyReport {
  range: RangeInfo;
  current: MySummary;
  previous: MySummary;
  comparison: { revenue: number | null; transactions: number | null; itemsSold: number | null };
  series: { date: string; transactions: number; itemsSold: number; revenue: number }[];
  topProducts: TopProduct[];
  paymentMethods: { method: PaymentMethod; amount: number; count: number }[];
}

export default function MyReportsPage() {
  const { user, settings } = useAuth();
  const [range, setRange] = useState<RangeValue>({ preset: 'today' });
  const ready = rangeReady(range);
  const q = useQuery({
    queryKey: ['reports', 'me', range],
    queryFn: async () => (await api.get<MyReport>('/reports/me', { params: cleanParams({ ...range }) })).data,
    enabled: ready,
    placeholderData: keepPreviousData,
  });
  const r = q.data;
  const c = r?.current;

  function exportPdf() {
    if (!r || !c) return;
    downloadPdfReport({
      filename: `my-sales-${r.range.from}-to-${r.range.to}.pdf`,
      shopName: settings?.shopName ?? 'Shop',
      title: `Sales summary · ${user?.name} · ${PRESET_LABELS[r.range.preset]}`,
      subtitle: `Period: ${r.range.from} → ${r.range.to}`,
      summary: [
        ['Transactions', number(c.transactions)],
        ['Items sold', number(c.itemsSold)],
        ['Discounts given', money(c.discounts)],
        ['Revenue', money(c.revenue)],
        ['Average sale', money(c.averageSale)],
      ],
      sections: [
        {
          title: 'By period',
          head: ['Date', 'Transactions', 'Items', 'Revenue'],
          body: r.series.filter((s) => s.transactions).map((s) => [bucketLabel(s.date, r.range.granularity), s.transactions, s.itemsSold, money(s.revenue)]),
          numeric: [1, 2, 3],
        },
        {
          title: 'Products sold',
          head: ['Product', 'Units', 'Revenue'],
          body: r.topProducts.map((p) => [p.name, p.quantity, money(p.revenue)]),
          numeric: [1, 2],
        },
      ],
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="My reports"
        description="Your personal daily and monthly sales summaries"
        actions={
          <>
            <DateRangeFilter value={range} onChange={setRange} />
            <Button onClick={exportPdf} disabled={!r}>
              <FileText /> PDF
            </Button>
          </>
        }
      />
      {q.isError && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Revenue" value={money(c?.revenue)} change={r?.comparison.revenue} hint="vs previous" tone="success" loading={q.isLoading} />
        <StatCard label="Transactions" value={number(c?.transactions)} change={r?.comparison.transactions} loading={q.isLoading} />
        <StatCard label="Items sold" value={number(c?.itemsSold)} change={r?.comparison.itemsSold} loading={q.isLoading} />
        <StatCard label="Average sale" value={money(c?.averageSale)} hint={`Discounts ${money(c?.discounts)}`} loading={q.isLoading} />
      </div>
      <ChartCard title="Revenue over time" loading={q.isLoading} empty={!r?.series.some((s) => s.revenue)}>
        <TimeBarChart
          data={r?.series as unknown as Record<string, unknown>[]}
          unit={r?.range.granularity}
          series={[{ key: 'revenue', name: 'Revenue' }]}
          extra={(row) => <div className="mt-1 text-muted-foreground">{number(row.transactions as number)} sale(s)</div>}
        />
      </ChartCard>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Products I sold</CardTitle>
          </CardHeader>
          <Table>
            <THead>
              <TR>
                <TH>Product</TH>
                <TH className="text-right">Units</TH>
                <TH className="text-right">Revenue</TH>
              </TR>
            </THead>
            <TBody>
              {r?.topProducts.length === 0 && (
                <TR>
                  <TD colSpan={3} className="py-6 text-center text-muted-foreground">
                    No sales in this period
                  </TD>
                </TR>
              )}
              {r?.topProducts.map((p) => (
                <TR key={p.productId}>
                  <TD className="font-medium">{p.name}</TD>
                  <TD className="text-right tabular">{p.quantity}</TD>
                  <TD className="text-right tabular">{money(p.revenue)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Payment methods</CardTitle>
          </CardHeader>
          <Table>
            <TBody>
              {r?.paymentMethods.map((p) => (
                <TR key={p.method}>
                  <TD>{PAYMENT_LABELS[p.method]}</TD>
                  <TD className="text-right tabular text-muted-foreground">{p.count} sale(s)</TD>
                  <TD className="text-right tabular">{money(p.amount)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </Card>
      </div>
    </div>
  );
}
