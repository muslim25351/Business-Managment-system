import { useEffect, useState } from 'react';
import { dateTime } from '@/lib/format';
import { usePaged } from '@/lib/hooks';
import type { AuditLog } from '@/lib/types';
import { EmptyState, PageHeader, Pagination, QueryState } from '@/components/common';
import { Badge, Card, NativeSelect, Table, TBody, TD, TH, THead, TR } from '@/components/ui/primitives';

const ENTITIES = ['User', 'Product', 'Category', 'Supplier', 'StockEntry', 'Sale', 'Expense', 'BusinessSettings'];

function summarize(details: unknown) {
  if (!details || typeof details !== 'object') return '';
  return Object.entries(details as Record<string, unknown>)
    .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
    .join(' · ');
}

export default function AuditLogPage() {
  const [entity, setEntity] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [entity]);
  const q = usePaged<AuditLog>('audit-logs', '/audit-logs', { entity, page, pageSize: 30 });

  return (
    <div>
      <PageHeader title="Audit log" description="Record of sensitive operations: logins, price changes, adjustments, refunds, user management" />
      <Card>
        <div className="border-b p-4">
          <NativeSelect className="w-52" value={entity} onChange={(e) => setEntity(e.target.value)} aria-label="Entity">
            <option value="">All records</option>
            {ENTITIES.map((e) => (
              <option key={e}>{e}</option>
            ))}
          </NativeSelect>
        </div>
        <QueryState query={q} isEmpty={!q.data?.data.length} cols={5} empty={<EmptyState title="No audit entries" />}>
          <Table>
            <THead>
              <TR>
                <TH>When</TH>
                <TH>User</TH>
                <TH>Action</TH>
                <TH>Record</TH>
                <TH>Details</TH>
              </TR>
            </THead>
            <TBody>
              {q.data?.data.map((a) => (
                <TR key={a.id}>
                  <TD className="whitespace-nowrap text-muted-foreground">{dateTime(a.createdAt)}</TD>
                  <TD>{a.user?.name ?? '—'}</TD>
                  <TD>
                    <Badge variant="secondary">{a.action.replace(/_/g, ' ').toLowerCase()}</Badge>
                  </TD>
                  <TD className="text-muted-foreground">{a.entity}</TD>
                  <TD className="max-w-md truncate text-xs text-muted-foreground" title={summarize(a.details)}>
                    {summarize(a.details) || '—'}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </QueryState>
        <Pagination meta={q.data?.meta} onPage={setPage} />
      </Card>
    </div>
  );
}
