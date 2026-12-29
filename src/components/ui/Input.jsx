import React from 'react';
import { cn } from '../../lib/utils';

export const Input = React.forwardRef(function Input({ className, type = 'text', ...props }, ref) {
  return (
    <input
      ref={ref}
      type={type}
      className={cn(
        'h-[34px] w-full rounded-ch-ctrl border border-solid border-[var(--ch-border-mid)] bg-[var(--ch-canvas)] px-3 text-[12.5px] text-[var(--ch-fg)] placeholder:text-[var(--ch-muted)] outline-none transition-colors box-border focus-visible:border-[var(--ch-accent)] disabled:opacity-50',
        className
      )}
      {...props}
    />
  );
});

export default Input;
