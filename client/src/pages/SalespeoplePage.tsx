import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { KeyRound, MoreHorizontal, Pencil, Plus, Power, BarChart3 } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { dateTime, money } from '@/lib/format';
import { useApiMutation, useDebounce, usePaged } from '@/lib/hooks';
import type { User } from '@/lib/types';
import { EmptyState, Field, PageHeader, Pagination, QueryState, SearchInput } from '@/components/common';
import { passwordRule } from '@/components/ChangePasswordDialog';
import { Button } from '@/components/ui/button';
import { ConfirmDialog, Modal } from '@/components/ui/dialog';
import { Dropdown, DropdownContent, DropdownItem, DropdownTrigger } from '@/components/ui/dropdown';
import { Badge, Card, Input, NativeSelect, Switch, Table, TBody, TD, TH, THead, TR } from '@/components/ui/primitives';

export default function SalespeoplePage() {
  const { user: me } = useAuth();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const debounced = useDebounce(search);
  const q = usePaged<User>('users', '/users', { search: debounced, page, pageSize: 20 });
  const [editing, setEditing] = useState<User | 'new' | null>(null);
  const [resetting, setResetting] = useState<User | null>(null);
  const [toggling, setToggling] = useState<User | null>(null);

  const toggle = useApiMutation(
    async (u: User) => (await api.patch(`/users/${u.id}/status`, { isActive: !u.isActive })).data,
    { success: 'Account status updated', invalidate: [['users']], onSuccess: () => setToggling(null) },
  );

  return (
    <div>
      <PageHeader
        title="Salespeople"
        description="Manage staff accounts, permissions and see their performance"
        actions={
          <Button onClick={() => setEditing('new')}>
            <Plus /> Add salesperson
          </Button>
        }
      />
      <Card>
        <div className="border-b p-4">
          <SearchInput value={search} onChange={setSearch} placeholder="Search by name or email" className="md:w-80" />
        </div>
        <QueryState query={q} isEmpty={!q.data?.data.length} cols={6} empty={<EmptyState title="No users found" />}>
          <Table>
            <THead>
              <TR>
                <TH>Name</TH>
                <TH>Role</TH>
                <TH>Discount</TH>
                <TH className="text-right">Sales</TH>
                <TH className="text-right">Revenue generated</TH>
                <TH>Last login</TH>
                <TH>Status</TH>
                <TH className="w-10" />
              </TR>
            </THead>
            <TBody>
              {q.data?.data.map((u) => (
                <TR key={u.id} className={!u.isActive ? 'opacity-60' : undefined}>
                  <TD>
                    <Link to={`/salespeople/${u.id}`} className="font-medium text-primary hover:underline">
                      {u.name}
                    </Link>
                    <div className="text-xs text-muted-foreground">{u.email}</div>
                  </TD>
                  <TD>
                    <Badge variant={u.role === 'ADMIN' ? 'default' : 'secondary'}>{u.role === 'ADMIN' ? 'Admin' : 'Salesperson'}</Badge>
                  </TD>
                  <TD className="text-muted-foreground">
                    {u.role === 'ADMIN' ? 'Any' : u.canApplyDiscount ? `Up to ${Number(u.maxDiscountPercent)}%` : 'Not allowed'}
                  </TD>
                  <TD className="text-right tabular">{u.totalTransactions}</TD>
                  <TD className="text-right tabular">{money(u.totalRevenue)}</TD>
                  <TD className="text-muted-foreground">{u.lastLoginAt ? dateTime(u.lastLoginAt) : 'Never'}</TD>
                  <TD>{u.isActive ? <Badge variant="success">Active</Badge> : <Badge variant="destructive">Inactive</Badge>}</TD>
                  <TD>
                    <Dropdown>
                      <DropdownTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label="Actions">
                          <MoreHorizontal />
                        </Button>
                      </DropdownTrigger>
                      <DropdownContent>
                        <DropdownItem asChild>
                          <Link to={`/salespeople/${u.id}`}>
                            <BarChart3 /> Performance
                          </Link>
                        </DropdownItem>
                        <DropdownItem onSelect={() => setEditing(u)}>
                          <Pencil /> Edit
                        </DropdownItem>
                        <DropdownItem onSelect={() => setResetting(u)}>
                          <KeyRound /> Reset password
                        </DropdownItem>
                        {u.id !== me?.id && (
                          <DropdownItem destructive={u.isActive} onSelect={() => setToggling(u)}>
                            <Power /> {u.isActive ? 'Deactivate' : 'Activate'}
                          </DropdownItem>
                        )}
                      </DropdownContent>
                    </Dropdown>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </QueryState>
        <Pagination meta={q.data?.meta} onPage={setPage} />
      </Card>
      {editing && <UserDialog user={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {resetting && <ResetPasswordDialog user={resetting} onClose={() => setResetting(null)} />}
      <ConfirmDialog
        open={!!toggling}
        onOpenChange={(o) => !o && setToggling(null)}
        title={toggling?.isActive ? `Deactivate ${toggling?.name}?` : `Activate ${toggling?.name}?`}
        description={
          toggling?.isActive
            ? 'They will be signed out immediately and cannot log in. Their sales history is kept.'
            : 'They will be able to log in again.'
        }
        destructive={toggling?.isActive}
        confirmLabel={toggling?.isActive ? 'Deactivate' : 'Activate'}
        loading={toggle.isPending}
        onConfirm={() => toggling && toggle.mutate(toggling)}
      />
    </div>
  );
}

const baseSchema = {
  name: z.string().trim().min(2, 'Name is required'),
  email: z.string().email('Enter a valid email'),
  phone: z.string().optional(),
  role: z.enum(['ADMIN', 'SALESPERSON']),
  canApplyDiscount: z.boolean(),
  maxDiscountPercent: z.coerce.number().min(0).max(100),
};
const createSchema = z.object({ ...baseSchema, password: passwordRule });
const editSchema = z.object({ ...baseSchema, password: z.string().optional() });
type UserForm = z.infer<typeof createSchema>;

function UserDialog({ user, onClose }: { user: User | null; onClose: () => void }) {
  const form = useForm<UserForm>({
    resolver: zodResolver(user ? editSchema : createSchema) as never,
    defaultValues: user
      ? {
          name: user.name,
          email: user.email,
          phone: user.phone ?? '',
          role: user.role,
          canApplyDiscount: user.canApplyDiscount,
          maxDiscountPercent: Number(user.maxDiscountPercent),
        }
      : { role: 'SALESPERSON', canApplyDiscount: false, maxDiscountPercent: 0, phone: '' },
  });
  const save = useApiMutation(
    async (v: UserForm) => {
      if (user) {
        const { password: _p, ...rest } = v;
        void _p;
        return api.patch(`/users/${user.id}`, rest);
      }
      return api.post('/users', v);
    },
    { success: user ? 'Account updated' : 'Account created', invalidate: [['users']], onSuccess: onClose },
  );
  const e = form.formState.errors;
  const canDiscount = form.watch('canApplyDiscount');
  const submit = form.handleSubmit((v) => save.mutate(v));

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={user ? 'Edit account' : 'Add salesperson'}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={save.isPending} onClick={submit}>
            Save
          </Button>
        </>
      }
    >
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={submit}>
        <Field label="Full name" error={e.name?.message} required className="sm:col-span-2">
          <Input {...form.register('name')} />
        </Field>
        <Field label="Email (login)" error={e.email?.message} required>
          <Input type="email" {...form.register('email')} />
        </Field>
        <Field label="Phone">
          <Input {...form.register('phone')} />
        </Field>
        {!user && (
          <Field label="Initial password" error={e.password?.message} required hint="Min 8 chars, with a letter and a number">
            <Input type="text" autoComplete="off" {...form.register('password')} />
          </Field>
        )}
        <Field label="Role">
          <NativeSelect {...form.register('role')}>
            <option value="SALESPERSON">Salesperson</option>
            <option value="ADMIN">Admin</option>
          </NativeSelect>
        </Field>
        <div className="flex items-center justify-between rounded-md border p-3 sm:col-span-2">
          <div>
            <p className="text-sm font-medium">Allow discounts</p>
            <p className="text-xs text-muted-foreground">Salesperson may apply discounts at checkout</p>
          </div>
          <Controller
            control={form.control}
            name="canApplyDiscount"
            render={({ field }) => <Switch checked={field.value} onCheckedChange={field.onChange} />}
          />
        </div>
        {canDiscount && (
          <Field label="Maximum discount (%)" error={e.maxDiscountPercent?.message}>
            <Input type="number" min={0} max={100} step="0.5" {...form.register('maxDiscountPercent')} />
          </Field>
        )}
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}

function ResetPasswordDialog({ user, onClose }: { user: User; onClose: () => void }) {
  const form = useForm<{ password: string }>({ resolver: zodResolver(z.object({ password: passwordRule })) });
  const m = useApiMutation(async (v: { password: string }) => api.post(`/users/${user.id}/reset-password`, v), {
    success: 'Password reset. Share the new password with the user securely.',
    onSuccess: onClose,
  });
  const submit = form.handleSubmit((v) => m.mutate(v));
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Reset password for ${user.name}`}
      description="Their current sessions will be signed out."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={m.isPending} onClick={submit}>
            Reset password
          </Button>
        </>
      }
    >
      <form onSubmit={submit}>
        <Field label="New password" error={form.formState.errors.password?.message}>
          <Input type="text" autoComplete="off" {...form.register('password')} autoFocus />
        </Field>
      </form>
    </Modal>
  );
}
