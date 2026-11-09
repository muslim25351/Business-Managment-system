import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCheck, PackagePlus, PackageX, Receipt, SlidersHorizontal, Undo2, Bell } from 'lucide-react';
import { api } from '@/lib/api';
import { dateTime } from '@/lib/format';
import { useApiMutation, usePaged } from '@/lib/hooks';
import type { Notification } from '@/lib/types';
import { cn } from '@/lib/utils';
import { EmptyState, PageHeader, Pagination, QueryState } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Card, NativeSelect } from '@/components/ui/primitives';

const ICONS: Record<Notification['type'], { icon: React.ComponentType<{ className?: string }>; cls: string; label: string }> = {
  LOW_STOCK: { icon: AlertTriangle, cls: 'bg-warning/15 text-warning', label: 'Low stock' },
  OUT_OF_STOCK: { icon: PackageX, cls: 'bg-destructive/10 text-destructive', label: 'Out of stock' },
  SALE: { icon: Receipt, cls: 'bg-success/12 text-success', label: 'Sales' },
  STOCK_IN: { icon: PackagePlus, cls: 'bg-primary/10 text-primary', label: 'Stock in' },
  ADJUSTMENT: { icon: SlidersHorizontal, cls: 'bg-destructive/10 text-destructive', label: 'Adjustments' },
  REFUND: { icon: Undo2, cls: 'bg-warning/15 text-warning', label: 'Refunds' },
  SYSTEM: { icon: Bell, cls: 'bg-muted text-muted-foreground', label: 'System' },
};

export default function NotificationsPage() {
  const [type, setType] = useState('');
  const [unread, setUnread] = useState(false);
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [type, unread]);
  const q = usePaged<Notification>('notifications', '/notifications', { type, unread: unread ? 'true' : '', page, pageSize: 25 });

  const markAll = useApiMutation(async () => api.post('/notifications/read-all'), {
    success: 'All notifications marked as read',
    invalidate: [['notifications'], ['dashboard']],
  });
  const markOne = useApiMutation(async (id: string) => api.patch(`/notifications/${id}/read`), {
    invalidate: [['notifications'], ['dashboard']],
  });

  return (
    <div>
      <PageHeader
        title="Notifications"
        description="Stock alerts, sales, stock entries and unusual adjustments"
        actions={
          <Button variant="outline" onClick={() => markAll.mutate(undefined)} loading={markAll.isPending}>
            <CheckCheck /> Mark all read
          </Button>
        }
      />
      <Card>
        <div className="flex flex-col gap-2 border-b p-4 sm:flex-row sm:items-center">
          <NativeSelect className="sm:w-48" value={type} onChange={(e) => setType(e.target.value)} aria-label="Type">
            <option value="">All types</option>
            {(Object.keys(ICONS) as Notification['type'][]).map((t) => (
              <option key={t} value={t}>
                {ICONS[t].label}
              </option>
            ))}
          </NativeSelect>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input type="checkbox" checked={unread} onChange={(e) => setUnread(e.target.checked)} /> Unread only
          </label>
        </div>
        <QueryState query={q} isEmpty={!q.data?.data.length} cols={3} empty={<EmptyState title="You're all caught up" />}>
          <ul className="divide-y">
            {q.data?.data.map((n) => {
              const I = ICONS[n.type];
              return (
                <li key={n.id} className={cn('flex items-start gap-3 px-4 py-3', !n.isRead && 'bg-primary/[0.03]')}>
                  <div className={cn('rounded-md p-2', I.cls)}>
                    <I.icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className={cn('text-sm', !n.isRead && 'font-semibold')}>{n.title}</p>
                    <p className="text-sm text-muted-foreground">{n.message}</p>
                    <div className="mt-1 flex gap-3 text-xs text-muted-foreground">
                      <span>{dateTime(n.createdAt)}</span>
                      {n.saleId && (
                        <Link className="text-primary hover:underline" to={`/sales/${n.saleId}`}>
                          View sale
                        </Link>
                      )}
                      {n.productId && (n.type === 'LOW_STOCK' || n.type === 'OUT_OF_STOCK') && (
                        <Link className="text-primary hover:underline" to={`/stock-in?productId=${n.productId}`}>
                          Restock
                        </Link>
                      )}
                    </div>
                  </div>
                  {!n.isRead && (
                    <Button variant="ghost" size="sm" onClick={() => markOne.mutate(n.id)}>
                      Mark read
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </QueryState>
        <Pagination meta={q.data?.meta} onPage={setPage} />
      </Card>
    </div>
  );
}
