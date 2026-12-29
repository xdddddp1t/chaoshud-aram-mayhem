import React from 'react';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import { cn } from '../../lib/utils';

export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverAnchor = PopoverPrimitive.Anchor;

export const PopoverContent = React.forwardRef(function PopoverContent(
  { className, align = 'end', sideOffset = 8, collisionPadding = 10, ...props },
  ref
) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        ref={ref}
        align={align}
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        className={cn(
          'ch-anim-pop ch-ui-portal z-[9700] w-[320px] rounded-[12px] border border-solid border-[var(--ch-border-mid)] bg-[var(--ch-surface)] p-2.5 text-[var(--ch-fg)] shadow-ch-popover outline-none box-border',
          className
        )}
        {...props}
      />
    </PopoverPrimitive.Portal>
  );
});
