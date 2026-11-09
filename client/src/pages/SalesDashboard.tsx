import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarRange, DollarSign, Package, Receipt, ShoppingCart, Sigma } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { dateTime, money, number, PAYMENT_LABELS } from '@/lib/format';
import type { PaymentMethod } from '@/lib/types';
import { ChartCard, TimeBarChart } from '@/components/charts';
import { ErrorState, PageHeader, StatCard } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Badge, Card, CardContent, CardHeader, CardTitle, Table, TBody, TD, TH, THead, TR } from '@/components/ui/primitives';

interface MyDashboard {
  cards: {
    salesToday: number;
    revenueToday: number;
    itemsSoldToday: number;
    salesThisMonth: number;
    revenueThisMonth: number;
    totalTransactions: number;
    lifetimeRevenue: number;
    productsAvailable: number;
    lowStockAvailable: number;
  };
  daily: { date: string; revenue: number; transactions: number }[];
  recentSales: {
    id: string;
    receiptNumber: number;
    totalAmount: string;
    status: string;
    itemCount: number;
    paymentMethod: PaymentMethod | null;
    createdAt: string;
  }[];
}

export default function SalesDashboard() {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ['dashboard', 'me'],
    queryFn: async () => (await api.get<MyDashboard>('/dashboard/me')).data,
    refetchInterval: 30_000,
  });
  const c = q.data?.cards;
  const loading = q.isLoading;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Hello, ${user?.name.split(' ')[0]}`}
        description="Your sales at a glance"
        actions={
          <Button size="lg" asChild>
            <Link to="/pos">
              <ShoppingCart /> Start new sale
            </Link>
          </Button>
        }
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard
          label="Today's sales"
          value={number(c?.salesToday)}
          hint={`${number(c?.itemsSoldToday)} items`}
          icon={<Receipt />}
          tone="primary"
          loading={loading}
        />
        <StatCard label="Today's revenue" value={money(c?.revenueToday)} icon={<DollarSign />} tone="success" loading={loading} />
        <StatCard
          label="This month"
          value={money(c?.revenueThisMonth)}
          hint={`${number(c?.salesThisMonth)} sales`}
          icon={<CalendarRange />}
          tone="success"
          loading={loading}
        />
        <StatCard
          label="Total transactions"
          value={number(c?.totalTransactions)}
          hint={`Lifetime ${money(c?.lifetimeRevenue)}`}
          icon={<Sigma />}
          loading={loading}
        />
        <StatCard
          label="Products available"
          value={number(c?.productsAvailable)}
          hint={c?.lowStockAvailable ? `${c.lowStockAvailable} running low` : 'In stock and ready to sell'}
          icon={<Package />}
          loading={loading}
        />
      </div>

      <ChartCard
        title="My daily revenue"
        description="Last 14 days"
        loading={loading}
        empty={!q.data?.daily.some((d) => d.revenue > 0)}
        height={240}
      >
        <TimeBarChart
          data={q.data?.daily as unknown as Record<string, unknown>[]}
          series={[{ key: 'revenue', name: 'Revenue' }]}
          extra={(r) => <div className="mt-1 text-muted-foreground">{number(r.transactions as number)} sale(s)</div>}
        />
      </ChartCard>

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <CardTitle>Recent transactions</CardTitle>
          <Button variant="link" size="sm" asChild>
            <Link to="/my-sales">View my sales</Link>
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          {q.data && q.data.recentSales.length === 0 ? (
            <p className="px-5 pb-5 text-sm text-muted-foreground">You have not made any sales yet.</p>
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>Receipt</TH>
                  <TH>Date</TH>
                  <TH className="text-right">Items</TH>
                  <TH>Payment</TH>
                  <TH className="text-right">Total</TH>
                </TR>
              </THead>
              <TBody>
                {q.data?.recentSales.map((s) => (
                  <TR key={s.id}>
                    <TD>
                      <Link to={`/sales/${s.id}`} className="font-medium text-primary hover:underline">
                        R-{String(s.receiptNumber).padStart(6, '0')}
                      </Link>
                    </TD>
                    <TD className="text-muted-foreground">{dateTime(s.createdAt)}</TD>
                    <TD className="text-right tabular">{s.itemCount}</TD>
                    <TD>{s.paymentMethod ? PAYMENT_LABELS[s.paymentMethod] : '—'}</TD>
                    <TD className="text-right tabular">
                      {s.status === 'REFUNDED' ? <Badge variant="destructive">Refunded</Badge> : money(s.totalAmount)}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
