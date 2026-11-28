import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bell,
  Boxes,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  DollarSign,
  Package,
  PackagePlus,
  PackageX,
  PiggyBank,
  Receipt,
  ShoppingCart,
  Wallet,
} from 'lucide-react';
import { api } from '@/lib/api';
import { dateTime, money, number, PAYMENT_LABELS } from '@/lib/format';
import type { Notification, PaymentMethod, SalespersonPerf, SeriesPoint, TopProduct } from '@/lib/types';
import { ChartCard, RankBarChart, SERIES, TimeBarChart, TimeLineChart } from '@/components/charts';
import { ErrorState, PageHeader, StatCard, StockBadge } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Badge, Card, CardContent, CardHeader, CardTitle, Table, TBody, TD, TH, THead, TR } from '@/components/ui/primitives';

interface AdminDashboardData {
  cards: {
    totalProducts: number;
    totalItemsInStock: number;
    inventoryValue: number;
    salesToday: number;
    itemsSoldToday: number;
    revenueToday: number;
    revenueThisWeek: number;
    revenueThisMonth: number;
    cogsThisMonth: number;
    grossProfitThisMonth: number;
    expensesThisMonth: number;
    netProfitThisMonth: number;
    lowStockCount: number;
    outOfStockCount: number;
    unreadNotifications: number;
  };
  charts: {
    daily: SeriesPoint[];
    weekly: SeriesPoint[];
    monthly: SeriesPoint[];
    bestSellers: TopProduct[];
    salespeople: SalespersonPerf[];
    inventoryByCategory: { category: string; units: number; value: number; products: number }[];
  };
  lowStock: { id: string; name: string; sku: string; quantity: number; minStockLevel: number; status: 'LOW_STOCK' }[];
  outOfStock: { id: string; name: string; sku: string; quantity: number; minStockLevel: number; status: 'OUT_OF_STOCK' }[];
  recentSales: {
    id: string;
    receiptNumber: number;
    totalAmount: string;
    status: string;
    salesperson: string;
    paymentMethod: PaymentMethod | null;
    createdAt: string;
  }[];
  alerts: Notification[];
}

export default function AdminDashboard() {
  // Auto-refresh so new sales and stock entries appear without reloading
  const q = useQuery({
    queryKey: ['dashboard', 'admin'],
    queryFn: async () => (await api.get<AdminDashboardData>('/dashboard/admin')).data,
    refetchInterval: 30_000,
  });
  const d = q.data;
  const c = d?.cards;
  const loading = q.isLoading;

  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description="Live overview of sales, stock and profit. Updates automatically."
        actions={
          <>
            <Button variant="outline" asChild>
              <Link to="/stock-in">Record stock</Link>
            </Button>
            <Button asChild>
              <Link to="/pos">
                <ShoppingCart /> New sale
              </Link>
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label="Total products" value={number(c?.totalProducts)} icon={<Package />} tone="primary" loading={loading} />
        <StatCard
          label="Items in stock"
          value={number(c?.totalItemsInStock)}
          hint={`Value at cost ${money(c?.inventoryValue)}`}
          icon={<Boxes />}
          tone="primary"
          loading={loading}
        />
        <StatCard
          label="Sales today"
          value={number(c?.salesToday)}
          hint={`${number(c?.itemsSoldToday)} items sold`}
          icon={<Receipt />}
          loading={loading}
        />
        <StatCard label="Revenue today" value={money(c?.revenueToday)} icon={<DollarSign />} tone="success" loading={loading} />
        <StatCard label="Revenue this week" value={money(c?.revenueThisWeek)} icon={<CalendarDays />} tone="success" loading={loading} />
        <StatCard
          label="Revenue this month"
          value={money(c?.revenueThisMonth)}
          hint={`Gross profit ${money(c?.grossProfitThisMonth)}`}
          icon={<CalendarRange />}
          tone="success"
          loading={loading}
        />
        <StatCard label="Expenses this month" value={money(c?.expensesThisMonth)} icon={<Wallet />} tone="warning" loading={loading} />
        <StatCard
          label="Net profit this month"
          value={money(c?.netProfitThisMonth)}
          hint="Revenue − COGS − expenses"
          icon={<PiggyBank />}
          tone={(c?.netProfitThisMonth ?? 0) >= 0 ? 'success' : 'destructive'}
          loading={loading}
        />
        <StatCard
          label="Low stock"
          value={number(c?.lowStockCount)}
          hint="At or below minimum level"
          icon={<AlertTriangle />}
          tone="warning"
          loading={loading}
        />
        <StatCard label="Out of stock" value={number(c?.outOfStockCount)} icon={<PackageX />} tone="destructive" loading={loading} />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard
          title="Daily revenue"
          description="Last 14 days · hover for transaction count"
          loading={loading}
          empty={!d?.charts.daily.some((x) => x.revenue > 0)}
        >
          <TimeBarChart
            data={d?.charts.daily as unknown as Record<string, unknown>[]}
            series={[{ key: 'revenue', name: 'Revenue' }]}
            extra={(r) => <div className="mt-1 text-muted-foreground">{number(r.transactions as number)} transaction(s)</div>}
          />
        </ChartCard>
        <ChartCard
          title="Weekly revenue comparison"
          description="Last 8 weeks"
          loading={loading}
          empty={!d?.charts.weekly.some((x) => x.revenue > 0)}
        >
          <TimeBarChart
            data={d?.charts.weekly as unknown as Record<string, unknown>[]}
            unit="week"
            series={[
              { key: 'revenue', name: 'Revenue' },
              { key: 'grossProfit', name: 'Gross profit' },
            ]}
          />
        </ChartCard>
      </div>

      <ChartCard
        title="Monthly revenue & profit"
        description="Last 12 months"
        loading={loading}
        empty={!d?.charts.monthly.some((x) => x.revenue > 0 || x.expenses > 0)}
        height={300}
      >
        <TimeLineChart
          data={d?.charts.monthly as unknown as Record<string, unknown>[]}
          unit="month"
          series={[
            { key: 'revenue', name: 'Revenue' },
            { key: 'cogs', name: 'Cost of goods' },
            { key: 'netProfit', name: 'Net profit' },
          ]}
        />
      </ChartCard>

      <div className="grid gap-4 xl:grid-cols-3">
        <ChartCard title="Best-selling products" description="This month · units sold" loading={loading} empty={!d?.charts.bestSellers.length}>
          <RankBarChart
            data={d?.charts.bestSellers as unknown as Record<string, unknown>[]}
            labelKey="name"
            valueKey="quantity"
            valueName="Units sold"
            format="number"
            extra={(r) => <div className="mt-1 text-muted-foreground">Revenue {money(r.revenue as number)}</div>}
          />
        </ChartCard>
        <ChartCard
          title="Sales by salesperson"
          description="This month · revenue"
          loading={loading}
          empty={!d?.charts.salespeople.some((s) => s.revenue > 0)}
        >
          <RankBarChart
            data={d?.charts.salespeople.filter((s) => s.revenue > 0) as unknown as Record<string, unknown>[]}
            labelKey="name"
            valueKey="revenue"
            valueName="Revenue"
            color={SERIES[2]}
            extra={(r) => <div className="mt-1 text-muted-foreground">{number(r.transactions as number)} transaction(s)</div>}
          />
        </ChartCard>
        <ChartCard
          title="Inventory by category"
          description="Units on hand"
          loading={loading}
          empty={!d?.charts.inventoryByCategory.some((x) => x.units > 0)}
        >
          <RankBarChart
            data={d?.charts.inventoryByCategory.filter((x) => x.units > 0) as unknown as Record<string, unknown>[]}
            labelKey="category"
            valueKey="units"
            valueName="Units"
            format="number"
            color={SERIES[1]}
            extra={(r) => <div className="mt-1 text-muted-foreground">Value at cost {money(r.value as number)}</div>}
          />
        </ChartCard>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle>Stock alerts</CardTitle>
            <Button variant="link" size="sm" asChild>
              <Link to="/inventory">View inventory</Link>
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            {d && d.outOfStock.length + d.lowStock.length === 0 ? (
              <div className="mx-5 mb-5 flex items-center gap-3 rounded-md bg-success/8 p-4 text-sm text-success">
                <CheckCircle2 className="h-5 w-5 shrink-0" /> All products are above their minimum stock level.
              </div>
            ) : (
              <Table>
                <THead>
                  <TR>
                    <TH>Product</TH>
                    <TH className="text-right">Qty</TH>
                    <TH className="text-right">Min</TH>
                    <TH>Status</TH>
                    <TH className="w-24" />
                  </TR>
                </THead>
                <TBody>
                  {[...(d?.outOfStock ?? []), ...(d?.lowStock ?? [])].slice(0, 10).map((p) => (
                    <TR key={p.id}>
                      <TD>
                        <div className="font-medium">{p.name}</div>
                        <div className="text-xs text-muted-foreground">{p.sku}</div>
                      </TD>
                      <TD className="text-right tabular">{p.quantity}</TD>
                      <TD className="text-right tabular text-muted-foreground">{p.minStockLevel}</TD>
                      <TD>
                        <StockBadge status={p.status} />
                      </TD>
                      <TD className="text-right">
                        <Button variant="outline" size="sm" asChild>
                          <Link to={`/stock-in?productId=${p.id}`}>
                            <PackagePlus /> Restock
                          </Link>
                        </Button>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle>Recent transactions</CardTitle>
            <Button variant="link" size="sm" asChild>
              <Link to="/transactions">View all</Link>
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            {d && d.recentSales.length === 0 ? (
              <p className="px-5 pb-5 text-sm text-muted-foreground">No sales recorded yet.</p>
            ) : (
              <Table>
                <THead>
                  <TR>
                    <TH>Receipt</TH>
                    <TH>Salesperson</TH>
                    <TH>Payment</TH>
                    <TH className="text-right">Total</TH>
                  </TR>
                </THead>
                <TBody>
                  {d?.recentSales.map((s) => (
                    <TR key={s.id}>
                      <TD>
                        <Link to={`/sales/${s.id}`} className="font-medium text-primary hover:underline">
                          R-{String(s.receiptNumber).padStart(6, '0')}
                        </Link>
                        <div className="text-xs text-muted-foreground">{dateTime(s.createdAt)}</div>
                      </TD>
                      <TD>{s.salesperson}</TD>
                      <TD>{s.paymentMethod ? PAYMENT_LABELS[s.paymentMethod] : '—'}</TD>
                      <TD className="text-right tabular">
                        {s.status === 'REFUNDED' ? (
                          <Badge variant="destructive">Refunded</Badge>
                        ) : (
                          money(s.totalAmount)
                        )}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      {!!d?.alerts.length && (
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="flex items-center gap-2">
              <Bell className="h-4 w-4" /> Needs attention
            </CardTitle>
            <Button variant="link" size="sm" asChild>
              <Link to="/notifications">All notifications</Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-2">
            {d.alerts.map((a) => (
              <div key={a.id} className="flex items-start gap-3 rounded-md border p-3 text-sm">
                <AlertTriangle
                  className={`mt-0.5 h-4 w-4 shrink-0 ${a.type === 'OUT_OF_STOCK' || a.type === 'ADJUSTMENT' ? 'text-destructive' : 'text-warning'}`}
                />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{a.title}</p>
                  <p className="text-muted-foreground">{a.message}</p>
                </div>
                <span className="whitespace-nowrap text-xs text-muted-foreground">{dateTime(a.createdAt)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
