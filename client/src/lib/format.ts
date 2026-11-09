import type { ExpenseCategory, MovementType, PaymentMethod, Preset } from './types';

let currency = 'USD';
let timeZone = 'UTC';

export function configureFormat(opts: { currency?: string; timezone?: string }) {
  if (opts.currency) currency = opts.currency;
  if (opts.timezone) timeZone = opts.timezone;
}
export const getTimezone = () => timeZone;
export const getCurrency = () => currency;

export function money(value: number | string | null | undefined, opts: { compact?: boolean } = {}) {
  const n = typeof value === 'string' ? Number(value) : (value ?? 0);
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      notation: opts.compact ? 'compact' : 'standard',
      maximumFractionDigits: opts.compact ? 1 : 2,
      minimumFractionDigits: opts.compact ? 0 : 2,
    }).format(Number.isFinite(n) ? n : 0);
  } catch {
    return `${currency} ${(Number.isFinite(n) ? n : 0).toFixed(2)}`;
  }
}

export const number = (n: number | string | null | undefined) => new Intl.NumberFormat().format(Number(n ?? 0));

export function dateTime(iso: string | Date | null | undefined) {
  if (!iso) return '—';
  return new Intl.DateTimeFormat(undefined, { timeZone, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
}

export function date(iso: string | Date | null | undefined) {
  if (!iso) return '—';
  return new Intl.DateTimeFormat(undefined, { timeZone, dateStyle: 'medium' }).format(new Date(iso));
}

/** Formats a YYYY-MM-DD bucket key (already in business timezone). */
export function bucketLabel(key: string, unit: 'day' | 'week' | 'month' = 'day') {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12));
  if (unit === 'month') return new Intl.DateTimeFormat(undefined, { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(dt);
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(dt);
}

/** Today's date (YYYY-MM-DD) in the business timezone. */
export function todayISO() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return parts;
}

export const percent = (v: number | null | undefined) =>
  v == null ? '—' : `${v > 0 ? '+' : ''}${v.toFixed(1)}%`;

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  CASH: 'Cash',
  BANK_TRANSFER: 'Bank Transfer',
  MOBILE_MONEY: 'Mobile Money',
  OTHER: 'Other',
};

export const EXPENSE_LABELS: Record<ExpenseCategory, string> = {
  RENT: 'Rent',
  ELECTRICITY: 'Electricity',
  TRANSPORTATION: 'Transportation',
  SALARIES: 'Employee Salaries',
  MAINTENANCE: 'Maintenance',
  OTHER: 'Other',
};

export const MOVEMENT_LABELS: Record<MovementType, string> = {
  INITIAL: 'Opening stock',
  STOCK_IN: 'Stock in',
  SALE: 'Sale',
  SALE_REVERSAL: 'Refund return',
  ADJUSTMENT: 'Adjustment',
};

export const PRESET_LABELS: Record<Preset, string> = {
  today: 'Today',
  yesterday: 'Yesterday',
  this_week: 'This week',
  last_week: 'Last week',
  this_month: 'This month',
  last_month: 'Last month',
  custom: 'Custom range',
};
