import type { BusinessSettings } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from './prisma';

let cache: { value: BusinessSettings; at: number } | null = null;
const TTL = 30_000;

export async function getSettings(): Promise<BusinessSettings> {
  if (cache && Date.now() - cache.at < TTL) return cache.value;
  const value = await prisma.businessSettings.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1, timezone: env.DEFAULT_TIMEZONE, currency: env.DEFAULT_CURRENCY },
  });
  cache = { value, at: Date.now() };
  return value;
}

export function invalidateSettings() {
  cache = null;
}
