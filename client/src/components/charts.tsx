import type { ReactNode } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipProps,
} from 'recharts';
import { bucketLabel, money, number } from '@/lib/format';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Skeleton } from './ui/primitives';

/**
 * Categorical series colours, in fixed order and never cycled. Defined per theme in
 * index.css (--chart-1..3) and validated in both modes for colour-blind separation on
 * all pairs and >= 3:1 contrast on the card surface. Charts here show at most 3 series.
 */
export const SERIES = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)'];
// Theme tokens (CSS variables) so charts follow light / dark mode
const GRID = 'hsl(var(--border))';
const AXIS = { fontSize: 11, fill: 'hsl(var(--muted-foreground))' };
const CURSOR_FILL = 'hsl(var(--muted) / 0.7)';

const truncate = (v: string, n: number) => (v.length > n ? `${v.slice(0, n - 1)}…` : v);

/** Legend labels use the text colour; the dot beside each label carries the series colour. */
const legendText = (value: string) => <span style={{ color: 'hsl(var(--muted-foreground))' }}>{value}</span>;

/** Category-axis label on one line (Recharts would otherwise wrap long names). */
function RankTick({ x, y, payload }: { x?: number; y?: number; payload?: { value: string } }) {
  const value = String(payload?.value ?? '');
  return (
    <text x={x} y={y} dy={4} textAnchor="end" fontSize={11} fill="hsl(var(--muted-foreground))">
      <title>{value}</title>
      {truncate(value, 20)}
    </text>
  );
}

export function ChartCard({
  title,
  description,
  loading,
  empty,
  children,
  action,
  height = 280,
}: {
  title: string;
  description?: string;
  loading?: boolean;
  empty?: boolean;
  children: ReactNode;
  action?: ReactNode;
  height?: number;
}) {
  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between space-y-0">
        <div>
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </div>
        {action}
      </CardHeader>
      <CardContent>
        <div style={{ height }}>
          {loading ? (
            <Skeleton className="h-full w-full" />
          ) : empty ? (
            <div className="flex h-full items-center justify-center rounded-md border border-dashed text-sm text-muted-foreground">
              No data for this period yet
            </div>
          ) : (
            children
          )}
        </div>
      </CardContent>
    </Card>
  );
}

type Fmt = 'money' | 'number';
const fmt = (v: number, f: Fmt) => (f === 'money' ? money(v) : number(v));
const axisFmt = (v: number, f: Fmt) => (f === 'money' ? money(v, { compact: true }) : number(v));

function ChartTooltip({
  active,
  payload,
  label,
  format,
  labelFormatter,
  extra,
}: TooltipProps<number, string> & {
  format: Fmt;
  labelFormatter?: (l: string) => string;
  extra?: (row: Record<string, unknown>) => ReactNode;
}) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload as Record<string, unknown>;
  return (
    <div className="rounded-md border bg-card px-3 py-2 text-xs shadow-md">
      <div className="mb-1 font-medium">{labelFormatter ? labelFormatter(String(label)) : label}</div>
      {payload.map((p) => (
        <div key={String(p.dataKey)} className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
          <span className="text-muted-foreground">{p.name}</span>
          <span className="ml-auto pl-4 font-medium tabular">{fmt(Number(p.value), format)}</span>
        </div>
      ))}
      {extra?.(row)}
    </div>
  );
}

export interface SeriesDef {
  key: string;
  name: string;
}

/** Vertical bars over time (single or grouped series, one shared axis). */
export function TimeBarChart({
  data,
  series,
  unit = 'day',
  format = 'money',
  extra,
}: {
  data: Record<string, unknown>[];
  series: SeriesDef[];
  unit?: 'day' | 'week' | 'month';
  format?: Fmt;
  extra?: (row: Record<string, unknown>) => ReactNode;
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis
          dataKey="date"
          tickFormatter={(d) => bucketLabel(d, unit === 'week' ? 'day' : unit)}
          tick={AXIS}
          tickLine={false}
          axisLine={false}
          minTickGap={12}
        />
        <YAxis tickFormatter={(v) => axisFmt(v, format)} tick={AXIS} tickLine={false} axisLine={false} width={64} />
        <Tooltip
          cursor={{ fill: CURSOR_FILL }}
          content={
            <ChartTooltip
              format={format}
              extra={extra}
              labelFormatter={(l) => (unit === 'week' ? `Week of ${bucketLabel(l)}` : bucketLabel(l, unit))}
            />
          }
        />
        {series.length > 1 && <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} formatter={legendText} />}
        {series.map((s, i) => (
          <Bar key={s.key} dataKey={s.key} name={s.name} fill={SERIES[i]} radius={[4, 4, 0, 0]} maxBarSize={36} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Lines over time sharing one axis (e.g. revenue vs COGS vs net profit). */
export function TimeLineChart({
  data,
  series,
  unit = 'day',
  format = 'money',
}: {
  data: Record<string, unknown>[];
  series: SeriesDef[];
  unit?: 'day' | 'month';
  format?: Fmt;
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis
          dataKey="date"
          tickFormatter={(d) => bucketLabel(d, unit)}
          tick={AXIS}
          tickLine={false}
          axisLine={false}
          minTickGap={16}
        />
        <YAxis tickFormatter={(v) => axisFmt(v, format)} tick={AXIS} tickLine={false} axisLine={false} width={64} />
        <Tooltip
          cursor={{ stroke: 'hsl(var(--muted-foreground))', strokeDasharray: '3 3' }}
          content={<ChartTooltip format={format} labelFormatter={(l) => bucketLabel(l, unit)} />}
        />
        {series.length > 1 && <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} formatter={legendText} />}
        {series.map((s, i) => (
          <Line
            key={s.key}
            type="monotone"
            dataKey={s.key}
            name={s.name}
            stroke={SERIES[i]}
            strokeWidth={2}
            dot={data.length <= 14 ? { r: 3, strokeWidth: 2, fill: 'hsl(var(--card))' } : false}
            activeDot={{ r: 5, stroke: 'hsl(var(--card))', strokeWidth: 2 }}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

/** Ranked horizontal bars (best sellers, salesperson performance, categories). */
export function RankBarChart({
  data,
  labelKey,
  valueKey,
  valueName,
  format = 'money',
  color = SERIES[0],
  extra,
}: {
  data: Record<string, unknown>[];
  labelKey: string;
  valueKey: string;
  valueName: string;
  format?: Fmt;
  color?: string;
  extra?: (row: Record<string, unknown>) => ReactNode;
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 28, left: 0, bottom: 0 }}>
        <CartesianGrid horizontal={false} stroke={GRID} />
        <XAxis
          type="number"
          tickFormatter={(v) => axisFmt(v, format)}
          tick={AXIS}
          tickLine={false}
          axisLine={false}
          tickCount={4}
          minTickGap={16}
          interval="preserveStartEnd"
        />
        <YAxis type="category" dataKey={labelKey} tick={<RankTick />} tickLine={false} axisLine={false} width={132} interval={0} />
        <Tooltip
          cursor={{ fill: CURSOR_FILL }}
          content={<ChartTooltip format={format} extra={extra} />}
        />
        <Bar dataKey={valueKey} name={valueName} fill={color} radius={[0, 4, 4, 0]} maxBarSize={22} />
      </BarChart>
    </ResponsiveContainer>
  );
}
