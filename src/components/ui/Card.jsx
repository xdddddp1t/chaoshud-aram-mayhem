import React from 'react';
import { cn } from '../../lib/utils';

export const Card = React.forwardRef(function Card({ className, ...props }, ref) {
  return (
    <div
      ref={ref}
      className={cn(
        'rounded-ch-card border border-solid border-[var(--ch-border)] bg-[var(--ch-card)] text-[var(--ch-fg)] box-border',
        className
      )}
      {...props}
    />
  );
});

export const CardHeader = React.forwardRef(function CardHeader({ className, ...props }, ref) {
  return (
    <div
      ref={ref}
      className={cn('flex flex-col gap-1 px-4 pt-3.5 pb-2', className)}
      {...props}
    />
  );
});

export const CardTitle = React.forwardRef(function CardTitle({ className, ...props }, ref) {
  return (
    <h3
      ref={ref}
      className={cn('m-0 text-[14px] font-bold leading-tight text-[var(--ch-fg)]', className)}
      {...props}
    />
  );
});

export const CardDescription = React.forwardRef(function CardDescription(
  { className, ...props },
  ref
) {
  return (
    <p
      ref={ref}
      className={cn('m-0 text-[11.5px] leading-snug text-[var(--ch-muted)]', className)}
      {...props}
    />
  );
});

export const CardContent = React.forwardRef(function CardContent({ className, ...props }, ref) {
  return <div ref={ref} className={cn('px-4 pb-3.5', className)} {...props} />;
});

export const CardFooter = React.forwardRef(function CardFooter({ className, ...props }, ref) {
  return (
    <div
      ref={ref}
      className={cn('flex items-center justify-between gap-2 px-4 pb-3.5 pt-1', className)}
      {...props}
    />
  );
});

export default Card;
