import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { api } from '@/lib/api';
import { money, number } from '@/lib/format';
import { cleanParams } from '@/lib/hooks';
import type { ReportSummary, User } from '@/lib/types';
import { DateRangeFilter, ErrorState, PageHeader, rangeReady, StatCard, TableSkeleton, type RangeValue } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, Table, TBody, TD, TH, THead, TR } from '@/components/ui/primitives';
import TransactionsPage from './TransactionsPage';

export default function SalespersonDetailPage() {
  const { id } = useParams();
  const [range, setRange] = useState<RangeValue>({ preset: 'this_month' });
  const user = useQuery({ queryKey: ['users', id], queryFn: async () => (await api.get<User>(`/users/${id}`)).data });
  const report = useQuery({
    queryKey: ['reports', 'summary', range],
    queryFn: async () => (await api.get<ReportSummary>('/reports/summary', { params: cleanParams({ ...range }) })).data,
    enabled: rangeReady(range),
    placeholderData: keepPreviousData,
  });

  if (user.isLoading) return <TableSkeleton />;
  if (user.isError || !user.data) return <ErrorState error={user.error} />;
  const u = user.data;
  const perf = report.data?.salespeople.find((s) => s.userId === id);
  const all = report.data?.salespeople ?? [];
  const rank = all.findIndex((s) => s.userId === id) + 1;
  const share = report.data?.current.revenue ? ((perf?.revenue ?? 0) / report.data.current.revenue) * 100 : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title={u.name}
        description={`${u.email} · ${u.role === 'ADMIN' ? 'Admin' : 'Salesperson'} · ${u.isActive ? 'Active' : 'Inactive'}`}
        actions={
          <>
            <DateRangeFilter value={range} onChange={setRange} />
            <Button variant="outline" asChild>
              <Link to="/salespeople">
                <ArrowLeft /> Back
              </Link>
            </Button>
          </>
        }
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label="Revenue (period)" value={money(perf?.revenue)} tone="success" loading={report.isLoading} />
        <StatCard label="Transactions" value={number(perf?.transactions)} loading={report.isLoading} />
        <StatCard label="Items sold" value={number(perf?.itemsSold)} loading={report.isLoading} />
        <StatCard label="Share of revenue" value={`${share.toFixed(1)}%`} hint={rank ? `Rank #${rank} of ${all.length}` : undefined} loading={report.isLoading} />
        <StatCard label="Lifetime revenue" value={money(u.totalRevenue)} hint={`${u.totalTransactions} sales`} />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Team comparison</CardTitle>
        </CardHeader>
        <Table>
          <THead>
            <TR>
              <TH>Salesperson</TH>
              <TH className="text-right">Sales</TH>
              <TH className="text-right">Revenue</TH>
              <TH className="text-right">Avg sale</TH>
              <TH className="text-right">Discounts</TH>
            </TR>
          </THead>
          <TBody>
            {all.map((s) => (
              <TR key={s.userId} className={s.userId === id ? 'bg-primary/5 font-medium' : undefined}>
                <TD>{s.name}</TD>
                <TD className="text-right tabular">{s.transactions}</TD>
                <TD className="text-right tabular">{money(s.revenue)}</TD>
                <TD className="text-right tabular">{money(s.averageSale)}</TD>
                <TD className="text-right tabular">{money(s.discounts)}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </Card>
      <div>
        <h2 className="mb-3 text-lg font-semibold">Sales history</h2>
        <TransactionsPage salespersonId={u.id} />
      </div>
    </div>
  );
}
