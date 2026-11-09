import { DateTime } from 'luxon';
import { z } from 'zod';
import { badRequest } from './errors';

export const PRESETS = ['today', 'yesterday', 'this_week', 'last_week', 'this_month', 'last_month', 'custom'] as const;
export type Preset = (typeof PRESETS)[number];

export const rangeQuerySchema = z.object({
  preset: z.enum(PRESETS).default('today'),
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'from must be YYYY-MM-DD')
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'to must be YYYY-MM-DD')
    .optional(),
});

export interface DateRange {
  preset: Preset;
  /** inclusive, UTC instant */
  start: Date;
  /** exclusive, UTC instant */
  end: Date;
  /** previous comparable period */
  prevStart: Date;
  prevEnd: Date;
  /** YYYY-MM-DD in business timezone (inclusive) */
  fromLabel: string;
  toLabel: string;
  /** granularity suggested for charts */
  granularity: 'day' | 'month';
  timezone: string;
}

export function nowIn(tz: string) {
  const dt = DateTime.now().setZone(tz);
  return dt.isValid ? dt : DateTime.now().toUTC();
}

/**
 * Resolves a reporting period into UTC instants using the business timezone,
 * so "today" means the shop's local calendar day.
 */
export function resolveRange(input: z.infer<typeof rangeQuerySchema>, tz: string): DateRange {
  const now = nowIn(tz);
  let start: DateTime;
  let end: DateTime;
  let prevStart: DateTime;
  let prevEnd: DateTime;

  switch (input.preset) {
    case 'today':
      start = now.startOf('day');
      end = start.plus({ days: 1 });
      prevStart = start.minus({ days: 1 });
      prevEnd = start;
      break;
    case 'yesterday':
      start = now.startOf('day').minus({ days: 1 });
      end = start.plus({ days: 1 });
      prevStart = start.minus({ days: 1 });
      prevEnd = start;
      break;
    case 'this_week':
      start = now.startOf('week');
      end = start.plus({ weeks: 1 });
      prevStart = start.minus({ weeks: 1 });
      prevEnd = start;
      break;
    case 'last_week':
      start = now.startOf('week').minus({ weeks: 1 });
      end = start.plus({ weeks: 1 });
      prevStart = start.minus({ weeks: 1 });
      prevEnd = start;
      break;
    case 'this_month':
      start = now.startOf('month');
      end = start.plus({ months: 1 });
      prevStart = start.minus({ months: 1 });
      prevEnd = start;
      break;
    case 'last_month':
      start = now.startOf('month').minus({ months: 1 });
      end = start.plus({ months: 1 });
      prevStart = start.minus({ months: 1 });
      prevEnd = start;
      break;
    case 'custom': {
      if (!input.from || !input.to) throw badRequest('from and to are required for a custom range');
      start = DateTime.fromISO(input.from, { zone: tz }).startOf('day');
      end = DateTime.fromISO(input.to, { zone: tz }).startOf('day').plus({ days: 1 });
      if (!start.isValid || !end.isValid) throw badRequest('Invalid date');
      if (end <= start) throw badRequest('"to" must be on or after "from"');
      if (end.diff(start, 'days').days > 366 * 3) throw badRequest('Range cannot exceed 3 years');
      const lengthDays = Math.round(end.diff(start, 'days').days);
      prevEnd = start;
      prevStart = start.minus({ days: lengthDays });
      break;
    }
  }

  const days = end.diff(start, 'days').days;
  return {
    preset: input.preset,
    start: start.toUTC().toJSDate(),
    end: end.toUTC().toJSDate(),
    prevStart: prevStart.toUTC().toJSDate(),
    prevEnd: prevEnd.toUTC().toJSDate(),
    fromLabel: start.toISODate()!,
    toLabel: end.minus({ days: 1 }).toISODate()!,
    granularity: days > 62 ? 'month' : 'day',
    timezone: tz,
  };
}

/** Builds the list of bucket keys between two instants so charts have no gaps. */
export function bucketKeys(start: Date, end: Date, unit: 'day' | 'week' | 'month', tz: string) {
  const keys: string[] = [];
  let cur = DateTime.fromJSDate(start, { zone: tz }).startOf(unit);
  const stop = DateTime.fromJSDate(end, { zone: tz });
  while (cur < stop && keys.length < 1200) {
    keys.push(cur.toISODate()!);
    cur = cur.plus({ [`${unit}s`]: 1 });
  }
  return keys;
}
