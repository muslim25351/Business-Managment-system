import type * as React from 'react';
import type { ReactNode } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, Inbox, Search, TrendingDown, TrendingUp } from 'lucide-react';
import { cn } from '@/lib/utils';
import { errorMessage } from '@/lib/api';
import { PRESET_LABELS, percent } from '@/lib/format';
import type { Preset, StockStatus } from '@/lib/types';
import { Button } from './ui/button';
import { Badge, Card, Input, NativeSelect, Skeleton } from './ui/primitives';

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'default',
  change,
  loading,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  tone?: 'default' | 'success' | 'warning' | 'destructive' | 'primary';
  change?: number | null;
  loading?: boolean;
}) {
  const toneCls = {
    default: 'bg-muted text-muted-foreground',
    primary: 'bg-primary/10 text-primary',
    success: 'bg-success/12 text-success',
    warning: 'bg-warning/15 text-warning',
    destructive: 'bg-destructive/10 text-destructive',
  }[tone];
  return (
    <Card className="p-4 transition-shadow hover:shadow-lift">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 truncate text-[13px] font-medium text-muted-foreground" title={label}>
          {label}
        </p>
        {icon && <div className={cn('shrink-0 rounded-lg p-1.5 [&_svg]:h-4 [&_svg]:w-4', toneCls)}>{icon}</div>}
      </div>
      {loading ? (
        <Skeleton className="mt-2 h-7 w-24" />
      ) : (
        // Full card width for the figure; on wide multi-column grids it scales with the
        // viewport so large amounts (e.g. "ETB 160,370.50") stay readable instead of truncating.
        <p
          className="mt-1 truncate text-2xl font-semibold tracking-tight tabular xl:text-[clamp(1.05rem,1.35vw,1.5rem)]"
          title={typeof value === 'string' ? value : undefined}
        >
          {value}
        </p>
      )}
      {(hint || change !== undefined) && !loading && (
        <div className="mt-2 flex min-w-0 items-center gap-2 truncate text-xs text-muted-foreground">
          {change !== undefined && <ChangeIndicator value={change} />}
          {hint}
        </div>
      )}
    </Card>
  );
}

export function ChangeIndicator({ value, invert }: { value: number | null | undefined; invert?: boolean }) {
  if (value == null) return <span className="text-muted-foreground">—</span>;
  const good = invert ? value < 0 : value > 0;
  const Icon = value >= 0 ? TrendingUp : TrendingDown;
  return (
    <span className={cn('inline-flex items-center gap-1 font-medium', value === 0 ? 'text-muted-foreground' : good ? 'text-success' : 'text-destructive')}>
      <Icon className="h-3.5 w-3.5" />
      {percent(value)}
    </span>
  );
}

export function EmptyState({ title = 'Nothing here yet', description, action }: { title?: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center">
      <div className="mb-1 rounded-full bg-muted p-3">
        <Inbox className="h-7 w-7 text-muted-foreground/70" />
      </div>
      <p className="font-medium">{title}</p>
      {description && <p className="max-w-sm text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center">
      <AlertTriangle className="h-10 w-10 text-destructive/70" />
      <p className="font-medium">Could not load data</p>
      <p className="max-w-sm text-sm text-muted-foreground">{errorMessage(error)}</p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry} className="mt-2">
          Try again
        </Button>
      )}
    </div>
  );
}

export function TableSkeleton({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="space-y-2 p-4">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex gap-3">
          {Array.from({ length: cols }).map((__, j) => (
            <Skeleton key={j} className="h-6 flex-1" />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Renders loading / error / empty states around table content. */
export function QueryState({
  query,
  isEmpty,
  empty,
  children,
  cols,
}: {
  query: { isLoading: boolean; isError: boolean; error: unknown; refetch: () => unknown };
  isEmpty: boolean;
  empty?: ReactNode;
  children: ReactNode;
  cols?: number;
}) {
  if (query.isLoading) return <TableSkeleton cols={cols} />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  if (isEmpty) return <>{empty ?? <EmptyState />}</>;
  return <>{children}</>;
}

export function Pagination({
  meta,
  onPage,
}: {
  meta?: { page: number; totalPages: number; total: number; pageSize: number };
  onPage: (p: number) => void;
}) {
  if (!meta || meta.total === 0) return null;
  const from = (meta.page - 1) * meta.pageSize + 1;
  const to = Math.min(meta.total, meta.page * meta.pageSize);
  return (
    <div className="flex items-center justify-between gap-2 border-t px-4 py-3 text-sm">
      <span className="text-muted-foreground">
        {from}–{to} of {meta.total}
      </span>
      <div className="flex items-center gap-1">
        <Button variant="outline" size="sm" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)} aria-label="Previous page">
          <ChevronLeft />
        </Button>
        <span className="px-2 tabular">
          {meta.page} / {meta.totalPages}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={meta.page >= meta.totalPages}
          onClick={() => onPage(meta.page + 1)}
          aria-label="Next page"
        >
          <ChevronRight />
        </Button>
      </div>
    </div>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder = 'Search…',
  className,
  autoFocus,
  onKeyDown,
  inputRef,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  return (
    <div className={cn('relative', className)}>
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        ref={inputRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        className="pl-8"
        autoFocus={autoFocus}
      />
    </div>
  );
}

export function StockBadge({ status, quantity }: { status: StockStatus; quantity?: number }) {
  const map = {
    IN_STOCK: { v: 'success', l: 'In stock' },
    LOW_STOCK: { v: 'warning', l: 'Low stock' },
    OUT_OF_STOCK: { v: 'destructive', l: 'Out of stock' },
  } as const;
  const m = map[status];
  return (
    <Badge variant={m.v}>
      {m.l}
      {quantity !== undefined && status !== 'OUT_OF_STOCK' ? ` · ${quantity}` : ''}
    </Badge>
  );
}

export function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="mt-1 text-xs text-destructive">{message}</p>;
}

export function Field({
  label,
  error,
  children,
  hint,
  className,
  required,
}: {
  label: string;
  error?: string;
  children: ReactNode;
  hint?: string;
  className?: string;
  required?: boolean;
}) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <label className="text-sm font-medium">
        {label}
        {required && <span className="text-destructive"> *</span>}
      </label>
      {children}
      {hint && !error && <p className="text-xs text-muted-foreground">{hint}</p>}
      <FieldError message={error} />
    </div>
  );
}

export interface RangeValue {
  preset: Preset;
  from?: string;
  to?: string;
}

export function DateRangeFilter({ value, onChange }: { value: RangeValue; onChange: (v: RangeValue) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <NativeSelect
        className="w-40"
        value={value.preset}
        onChange={(e) => onChange({ ...value, preset: e.target.value as Preset })}
        aria-label="Report period"
      >
        {(Object.keys(PRESET_LABELS) as Preset[]).map((p) => (
          <option key={p} value={p}>
            {PRESET_LABELS[p]}
          </option>
        ))}
      </NativeSelect>
      {value.preset === 'custom' && (
        <>
          <Input
            type="date"
            className="w-40"
            value={value.from ?? ''}
            max={value.to}
            onChange={(e) => onChange({ ...value, from: e.target.value })}
            aria-label="From date"
          />
          <span className="text-sm text-muted-foreground">to</span>
          <Input
            type="date"
            className="w-40"
            value={value.to ?? ''}
            min={value.from}
            onChange={(e) => onChange({ ...value, to: e.target.value })}
            aria-label="To date"
          />
        </>
      )}
    </div>
  );
}

export const rangeReady = (r: RangeValue) => r.preset !== 'custom' || (!!r.from && !!r.to && r.from <= r.to);
