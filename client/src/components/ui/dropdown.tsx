import * as React from 'react';
import * as DM from '@radix-ui/react-dropdown-menu';
import { cn } from '@/lib/utils';

export const Dropdown = DM.Root;
export const DropdownTrigger = DM.Trigger;

export const DropdownContent = ({ className, ...p }: React.ComponentPropsWithoutRef<typeof DM.Content>) => (
  <DM.Portal>
    <DM.Content
      sideOffset={6}
      align="end"
      className={cn(
        'z-50 min-w-[10rem] overflow-hidden rounded-md border bg-popover p-1 text-popover-foreground shadow-md data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95',
        className,
      )}
      {...p}
    />
  </DM.Portal>
);

export const DropdownItem = ({
  className,
  destructive,
  ...p
}: React.ComponentPropsWithoutRef<typeof DM.Item> & { destructive?: boolean }) => (
  <DM.Item
    className={cn(
      'relative flex cursor-pointer select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none transition-colors focus:bg-muted data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:size-4',
      destructive && 'text-destructive focus:text-destructive',
      className,
    )}
    {...p}
  />
);

export const DropdownLabel = ({ className, ...p }: React.ComponentPropsWithoutRef<typeof DM.Label>) => (
  <DM.Label className={cn('px-2 py-1.5 text-xs font-semibold text-muted-foreground', className)} {...p} />
);
export const DropdownSeparator = () => <DM.Separator className="-mx-1 my-1 h-px bg-border" />;
