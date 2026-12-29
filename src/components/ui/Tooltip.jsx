import React from 'react';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { cn } from '../../lib/utils';

export const TooltipProvider = TooltipPrimitive.Provider;
export const Tooltip = TooltipPrimitive.Root;
export const TooltipTrigger = TooltipPrimitive.Trigger;

export const TooltipContent = React.forwardRef(function TooltipContent(
  { className, sideOffset = 6, collisionPadding = 8, ...props },
  ref
) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        ref={ref}
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        className={cn(
          'ch-anim-pop ch-ui-portal z-[9950] max-w-[260px] rounded-[8px] border border-solid border-[var(--ch-border-strong)] bg-[var(--ch-elevated)] px-2.5 py-1.5 text-[11.5px] font-semibold leading-snug text-[var(--ch-fg)] shadow-ch-popover pointer-events-none select-none box-border',
          className
        )}
        {...props}
      />
    </TooltipPrimitive.Portal>
  );
});
