import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Download, FileText } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { bucketLabel, EXPENSE_LABELS, money, number, PAYMENT_LABELS, PRESET_LABELS } from '@/lib/format';
import { cleanParams } from '@/lib/hooks';
import { downloadCsv, downloadPdfReport } from '@/lib/export';
import type { ReportSummary, SeriesPoint } from '@/lib/types';
import { ChartCard, TimeBarChart, TimeLineChart } from '@/components/charts';
import { ChangeIndicator, DateRangeFilter, ErrorState, PageHeader, rangeReady, StatCard, type RangeValue } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, Table, TBody, TD, TH, THead, TR } from '@/components/ui/primitives';

export default function ReportsPage() {
  const { settings } = useAuth();
  const [range, setRange] = useState<RangeValue>({ preset: 'this_month' });
  const ready = rangeReady(range);

  const q = useQuery({
    queryKey: ['reports', 'summary', range],
    queryFn: async () => (await api.get<ReportSummary>('/reports/summary', { params: cleanParams({ ...range }) })).data,
    enabled: ready,
    placeholderData: keepPreviousData,
  });
  const trend = useQuery({
    queryKey: ['reports', 'monthly-trend'],
    queryFn: async () => (await api.get<{ series: SeriesPoint[] }>('/reports/monthly-trend', { params: { months: 12 } })).data,
  });

  const r = q.data;
  const c = r?.current;
  const cmp = r?.comparison ?? {};
  const loading = q.isLoading;
  const periodLabel = r ? (r.range.from === r.range.to ? r.range.from : `${r.range.from} → ${r.range.to}`) : '';

  function exportPdf() {
    if (!r || !c) return;
    downloadPdfReport({
      filename: `report-${r.range.from}-to-${r.range.to}.pdf`,
      shopName: settings?.shopName ?? 'Shop',
      title: `Business report · ${PRESET_LABELS[r.range.preset]}`,
      subtitle: `Period: ${periodLabel} (${r.range.timezone})`,
      summary: [
        ['Transactions', number(c.transactions)],
        ['Items sold', number(c.itemsSold)],
        ['Gross sales', money(c.grossSales)],
        ['Discounts', money(c.discounts)],
        ['Revenue', money(c.revenue)],
        ['Cost of goods sold', money(c.cogs)],
        ['Gross profit', money(c.grossProfit)],
        ['Expenses', money(c.expenses)],
        ['Net profit', money(c.netProfit)],
        ['Refunds', `${c.refunds.count} (${money(c.refunds.amount)})`],
        ['Revenue vs previous period', cmp.revenue == null ? 'n/a' : `${cmp.revenue > 0 ? '+' : ''}${cmp.revenue}%`],
      ],
      sections: [
        {
          title: 'Breakdown by period',
          head: ['Date', 'Transactions', 'Items', 'Revenue', 'COGS', 'Gross profit', 'Expenses', 'Net profit'],
          body: r.series
            .filter((s) => s.transactions || s.expenses)
            .map((s) => [
              bucketLabel(s.date, r.range.granularity),
              s.transactions,
              s.itemsSold,
              money(s.revenue),
              money(s.cogs),
              money(s.grossProfit),
              money(s.expenses),
              money(s.netProfit),
            ]),
          numeric: [1, 2, 3, 4, 5, 6, 7],
        },
        {
          title: 'Top products',
          head: ['Product', 'SKU', 'Units', 'Revenue', 'Gross profit'],
          body: r.topProducts.map((p) => [p.name, p.sku, p.quantity, money(p.revenue), money(p.grossProfit)]),
          numeric: [2, 3, 4],
        },
        {
          title: 'Salesperson performance',
          head: ['Salesperson', 'Transactions', 'Items', 'Revenue', 'Avg sale'],
          body: r.salespeople.map((s) => [s.name, s.transactions, s.itemsSold, money(s.revenue), money(s.averageSale)]),
          numeric: [1, 2, 3, 4],
        },
        {
          title: 'Payment methods',
          head: ['Method', 'Transactions', 'Amount'],
          body: r.paymentMethods.map((p) => [PAYMENT_LABELS[p.method], p.count, money(p.amount)]),
          numeric: [1, 2],
        },
        {
          title: 'Expenses by category',
          head: ['Category', 'Amount'],
          body: r.expensesByCategory.map((e) => [EXPENSE_LABELS[e.category], money(e.amount)]),
          numeric: [1],
        },
      ],
    });
  }

  function exportCsv() {
    if (!r) return;
    downloadCsv(
      `report-${r.range.from}-to-${r.range.to}.csv`,
      ['Date', 'Transactions', 'Items sold', 'Revenue', 'COGS', 'Gross profit', 'Expenses', 'Net profit'],
      r.series.map((s) => [s.date, s.transactions, s.itemsSold, s.revenue, s.cogs, s.grossProfit, s.expenses, s.netProfit]),
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Financial reports"
        description="All figures are calculated from recorded sales and expenses. Revenue never includes stock purchases."
        actions={
          <>
            <DateRangeFilter value={range} onChange={setRange} />
            <Button variant="outline" onClick={exportCsv} disabled={!r}>
              <Download /> CSV
            </Button>
            <Button onClick={exportPdf} disabled={!r}>
              <FileText /> PDF report
            </Button>
          </>
        }
      />
      {!ready && <p className="text-sm text-muted-foreground">Select a valid start and end date.</p>}
      {q.isError && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      {r && (
        <p className="text-sm text-muted-foreground">
          Showing <b className="text-foreground">{periodLabel}</b> · compared with the previous equivalent period · timezone {r.range.timezone}
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Revenue" value={money(c?.revenue)} change={cmp.revenue} hint="vs previous" loading={loading} tone="success" />
        <StatCard label="Cost of goods sold" value={money(c?.cogs)} change={cmp.cogs} hint="vs previous" loading={loading} />
        <StatCard label="Gross profit" value={money(c?.grossProfit)} change={cmp.grossProfit} hint="Revenue − COGS" loading={loading} tone="primary" />
        <StatCard
          label="Net profit"
          value={money(c?.netProfit)}
          change={cmp.netProfit}
          hint="Gross profit − expenses"
          loading={loading}
          tone={(c?.netProfit ?? 0) >= 0 ? 'success' : 'destructive'}
        />
        <StatCard label="Transactions" value={number(c?.transactions)} change={cmp.transactions} hint={`Avg ${money(c?.averageSale)}`} loading={loading} />
        <StatCard label="Products sold" value={number(c?.itemsSold)} change={cmp.itemsSold} loading={loading} />
        <StatCard label="Expenses" value={money(c?.expenses)} hint={`${c?.expenseCount ?? 0} record(s)`} loading={loading} tone="warning" />
        <StatCard
          label="Discounts & refunds"
          value={money(c?.discounts)}
          hint={`${c?.refunds.count ?? 0} refund(s) · ${money(c?.refunds.amount)}`}
          loading={loading}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard
          title="Revenue, COGS & net profit"
          description={r?.range.granularity === 'month' ? 'By month' : 'By day'}
          loading={loading}
          empty={!r?.series.some((s) => s.revenue || s.expenses)}
        >
          <TimeLineChart
            data={r?.series as unknown as Record<string, unknown>[]}
            unit={r?.range.granularity}
            series={[
              { key: 'revenue', name: 'Revenue' },
              { key: 'cogs', name: 'COGS' },
              { key: 'netProfit', name: 'Net profit' },
            ]}
          />
        </ChartCard>
        <ChartCard
          title="Comparison with previous months"
          description="Last 12 months"
          loading={trend.isLoading}
          empty={!trend.data?.series.some((s) => s.revenue || s.expenses)}
        >
          <TimeBarChart
            data={trend.data?.series as unknown as Record<string, unknown>[]}
            unit="month"
            series={[
              { key: 'revenue', name: 'Revenue' },
              { key: 'grossProfit', name: 'Gross profit' },
              { key: 'netProfit', name: 'Net profit' },
            ]}
          />
        </ChartCard>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Top-performing products</CardTitle>
          </CardHeader>
          <Table>
            <THead>
              <TR>
                <TH>Product</TH>
                <TH className="text-right">Units</TH>
                <TH className="text-right">Revenue</TH>
                <TH className="text-right">Gross profit</TH>
              </TR>
            </THead>
            <TBody>
              {r?.topProducts.length === 0 && (
                <TR>
                  <TD colSpan={4} className="py-6 text-center text-muted-foreground">
                    No sales in this period
                  </TD>
                </TR>
              )}
              {r?.topProducts.map((p) => (
                <TR key={p.productId}>
                  <TD>
                    <div className="font-medium">{p.name}</div>
                    <div className="text-xs text-muted-foreground">{p.category}</div>
                  </TD>
                  <TD className="text-right tabular">{p.quantity}</TD>
                  <TD className="text-right tabular">{money(p.revenue)}</TD>
                  <TD className="text-right tabular">{money(p.grossProfit)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Salesperson performance</CardTitle>
          </CardHeader>
          <Table>
            <THead>
              <TR>
                <TH>Salesperson</TH>
                <TH className="text-right">Sales</TH>
                <TH className="text-right">Items</TH>
                <TH className="text-right">Revenue</TH>
                <TH className="text-right">Avg sale</TH>
              </TR>
            </THead>
            <TBody>
              {r?.salespeople.map((s) => (
                <TR key={s.userId}>
                  <TD className="font-medium">{s.name}</TD>
                  <TD className="text-right tabular">{s.transactions}</TD>
                  <TD className="text-right tabular">{s.itemsSold}</TD>
                  <TD className="text-right tabular">{money(s.revenue)}</TD>
                  <TD className="text-right tabular">{money(s.averageSale)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Profit & loss</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            <PL label="Gross sales" value={c?.grossSales} />
            <PL label="− Discounts" value={c?.discounts} />
            <PL label="= Revenue" value={c?.revenue} bold />
            <PL label="− Cost of goods sold" value={c?.cogs} />
            <PL label="= Gross profit" value={c?.grossProfit} bold />
            <PL label="− Expenses" value={c?.expenses} />
            <PL label="= Net profit" value={c?.netProfit} bold />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Payment methods</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {r?.paymentMethods.length === 0 && <p className="text-muted-foreground">No payments in this period</p>}
            {r?.paymentMethods.map((p) => (
              <div key={p.method} className="flex justify-between">
                <span>
                  {PAYMENT_LABELS[p.method]} <span className="text-muted-foreground">({p.count})</span>
                </span>
                <span className="tabular">{money(p.amount)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Expenses by category</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {r?.expensesByCategory.length === 0 && <p className="text-muted-foreground">No expenses in this period</p>}
            {r?.expensesByCategory.map((e) => (
              <div key={e.category} className="flex justify-between">
                <span>{EXPENSE_LABELS[e.category]}</span>
                <span className="tabular">{money(e.amount)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {r && (
        <Card>
          <CardHeader>
            <CardTitle>Period vs previous period</CardTitle>
          </CardHeader>
          <Table>
            <THead>
              <TR>
                <TH>Metric</TH>
                <TH className="text-right">This period</TH>
                <TH className="text-right">Previous period</TH>
                <TH className="text-right">Change</TH>
              </TR>
            </THead>
            <TBody>
              {(
                [
                  ['Revenue', 'revenue', true],
                  ['Transactions', 'transactions', false],
                  ['Products sold', 'itemsSold', false],
                  ['COGS', 'cogs', true],
                  ['Gross profit', 'grossProfit', true],
                  ['Expenses', 'expenses', true],
                  ['Net profit', 'netProfit', true],
                ] as const
              ).map(([label, key, isMoney]) => (
                <TR key={key}>
                  <TD className="font-medium">{label}</TD>
                  <TD className="text-right tabular">{isMoney ? money(r.current[key]) : number(r.current[key])}</TD>
                  <TD className="text-right tabular text-muted-foreground">
                    {isMoney ? money(r.previous[key]) : number(r.previous[key])}
                  </TD>
                  <TD className="text-right">
                    <ChangeIndicator value={r.comparison[key]} invert={key === 'expenses' || key === 'cogs'} />
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </Card>
      )}
    </div>
  );
}

function PL({ label, value, bold }: { label: string; value?: number; bold?: boolean }) {
  return (
    <div className={`flex justify-between ${bold ? 'border-t pt-1 font-semibold' : 'text-muted-foreground'}`}>
      <span>{label}</span>
      <span className="tabular">{money(value)}</span>
    </div>
  );
}
