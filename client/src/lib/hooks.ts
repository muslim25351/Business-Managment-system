import { useEffect, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, errorMessage } from './api';
import type { Category, Paged, Product, Supplier } from './types';

export function useDebounce<T>(value: T, delay = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}

/** Strips empty values so they are not sent as query parameters. */
export function cleanParams(params: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null && v !== 'all'));
}

export function usePaged<T>(key: string, url: string, params: Record<string, unknown>, opts: { enabled?: boolean } = {}) {
  const clean = cleanParams(params);
  return useQuery({
    queryKey: [key, clean],
    queryFn: async () => (await api.get<Paged<T> & Record<string, unknown>>(url, { params: clean })).data,
    placeholderData: keepPreviousData,
    enabled: opts.enabled ?? true,
  });
}

export function useCategories() {
  return useQuery({
    queryKey: ['categories'],
    queryFn: async () => (await api.get<Category[]>('/categories')).data,
    staleTime: 60_000,
  });
}

export function useSuppliers(enabled = true) {
  return useQuery({
    queryKey: ['suppliers'],
    queryFn: async () => (await api.get<Supplier[]>('/suppliers')).data,
    staleTime: 60_000,
    enabled,
  });
}

export function useProductSearch(search: string, extra: Record<string, unknown> = {}) {
  const debounced = useDebounce(search, 250);
  return useQuery({
    queryKey: ['products', 'search', debounced, extra],
    queryFn: async () =>
      (await api.get<Paged<Product>>('/products', { params: cleanParams({ search: debounced, pageSize: 30, ...extra }) })).data,
    placeholderData: keepPreviousData,
  });
}

/**
 * Mutation helper: shows success/error toasts and invalidates the given query
 * keys so dashboards, inventory and lists refresh automatically.
 */
export function useApiMutation<TVars, TResult = unknown>(
  fn: (vars: TVars) => Promise<TResult>,
  opts: { success?: string | ((r: TResult) => string); invalidate?: QueryKey[]; onSuccess?: (r: TResult) => void } = {},
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r) => {
      for (const key of opts.invalidate ?? []) void qc.invalidateQueries({ queryKey: key });
      if (opts.success) toast.success(typeof opts.success === 'function' ? opts.success(r) : opts.success);
      opts.onSuccess?.(r);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}

/** Query keys touched whenever stock or sales change. */
export const STOCK_KEYS: QueryKey[] = [['products'], ['inventory'], ['dashboard'], ['notifications'], ['reports'], ['sales']];
