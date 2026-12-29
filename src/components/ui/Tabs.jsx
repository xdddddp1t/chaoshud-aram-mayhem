import React from 'react';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import { cn } from '../../lib/utils';

export const Tabs = TabsPrimitive.Root;

export const TabsList = React.forwardRef(function TabsList({ className, ...props }, ref) {
  return (
    <TabsPrimitive.List
      ref={ref}
      className={cn(
        'inline-flex items-center gap-1 rounded-[10px] border border-solid border-[var(--ch-border)] bg-[var(--ch-canvas)] p-[3px] box-border',
        className
      )}
      {...props}
    />
  );
});

export const TabsTrigger = React.forwardRef(function TabsTrigger({ className, ...props }, ref) {
  return (
    <TabsPrimitive.Trigger
      ref={ref}
      className={cn(
        'inline-flex h-[28px] items-center justify-center gap-1.5 whitespace-nowrap rounded-[7px] border border-transparent bg-transparent px-3 text-[12px] font-bold text-[var(--ch-secondary)] transition-colors cursor-pointer select-none hover:text-[var(--ch-fg)] data-[state=active]:bg-[var(--ch-accent)] data-[state=active]:text-[var(--ch-accent-fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ch-accent)]',
        className
      )}
      {...props}
    />
  );
});

export const TabsContent = React.forwardRef(function TabsContent({ className, ...props }, ref) {
  return (
    <TabsPrimitive.Content
      ref={ref}
      className={cn('outline-none', className)}
      {...props}
    />
  );
});
