import React from 'react';
import { cva } from 'class-variance-authority';
import { cn } from '../../lib/utils';

export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-ch-ctrl border border-solid font-semibold transition-colors cursor-pointer select-none disabled:opacity-45 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ch-accent)]',
  {
    variants: {
      variant: {
        primary:
          'bg-[var(--ch-accent)] text-[var(--ch-accent-fg)] border-transparent font-bold hover:brightness-95',
        secondary:
          'bg-[var(--ch-elevated)] text-[var(--ch-fg)] border-[var(--ch-border-mid)] hover:bg-[var(--ch-subtle)] hover:border-[var(--ch-border-strong)]',
        ghost:
          'bg-transparent text-[var(--ch-secondary)] border-transparent hover:bg-white/[0.08] hover:text-[var(--ch-fg)]',
        outline:
          'bg-transparent text-[var(--ch-fg)] border-[var(--ch-border-mid)] hover:bg-white/[0.06] hover:border-[var(--ch-border-strong)]',
        danger:
          'bg-[rgba(239,68,68,0.16)] text-[#fecaca] border-[rgba(248,113,113,0.42)] hover:bg-[rgba(239,68,68,0.26)]'
      },
      size: {
        sm: 'h-[26px] px-2.5 text-[11px]',
        md: 'h-[32px] px-3 text-[12px]',
        icon: 'h-[28px] w-[28px] p-0'
      }
    },
    defaultVariants: {
      variant: 'secondary',
      size: 'md'
    }
  }
);

export const Button = React.forwardRef(function Button(
  { className, variant, size, type = 'button', ...props },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
});

export default Button;
