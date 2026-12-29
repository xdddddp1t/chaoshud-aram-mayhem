import React from 'react';
import { cva } from 'class-variance-authority';
import { cn } from '../../lib/utils';

export const badgeVariants = cva(
  'inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-full border border-solid px-2 py-[2px] text-[10.5px] font-bold leading-none tabular-nums select-none box-border',
  {
    variants: {
      variant: {
        default: 'bg-[var(--ch-elevated)] text-[var(--ch-secondary)] border-[var(--ch-border-mid)]',
        accent:
          'bg-[var(--ch-accent-soft)] text-[var(--ch-accent)] border-[var(--ch-accent-border)]',
        success:
          'bg-[rgba(16,185,129,0.16)] text-[#6ee7b7] border-[rgba(52,211,153,0.42)]',
        warning:
          'bg-[rgba(245,158,11,0.16)] text-[#fde68a] border-[rgba(251,191,36,0.45)]',
        danger:
          'bg-[rgba(239,68,68,0.18)] text-[#fecaca] border-[rgba(248,113,113,0.45)]',
        splus:
          'rounded-[6px] bg-[rgba(252,211,77,0.22)] text-[#fde68a] border-[rgba(252,211,77,0.6)] font-black tracking-[0.02em]',
        s:
          'rounded-[6px] bg-[rgba(196,181,253,0.2)] text-[#ddd6fe] border-[rgba(196,181,253,0.55)] font-black tracking-[0.02em]',
        a:
          'rounded-[6px] bg-[rgba(110,231,183,0.16)] text-[#a7f3d0] border-[rgba(110,231,183,0.45)] font-black tracking-[0.02em]',
        b:
          'rounded-[6px] bg-[rgba(148,163,184,0.16)] text-[#e2e8f0] border-[rgba(148,163,184,0.4)] font-black tracking-[0.02em]',
        c:
          'rounded-[6px] bg-[rgba(248,113,113,0.14)] text-[#fecaca] border-[rgba(248,113,113,0.35)] font-black tracking-[0.02em]',
        d:
          'rounded-[6px] bg-[rgba(248,113,113,0.18)] text-[#fca5a5] border-[rgba(248,113,113,0.42)] font-black tracking-[0.02em]'
      }
    },
    defaultVariants: {
      variant: 'default'
    }
  }
);

export function Badge({ className, variant, ...props }) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export default Badge;
