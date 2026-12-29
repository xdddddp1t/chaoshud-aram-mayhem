import React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { cn } from '../../lib/utils';

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogPortal = DialogPrimitive.Portal;
export const DialogClose = DialogPrimitive.Close;

export const DialogOverlay = React.forwardRef(function DialogOverlay({ className, ...props }, ref) {
  return (
    <DialogPrimitive.Overlay
      ref={ref}
      className={cn(
        'ch-anim-fade ch-ui-portal fixed inset-0 z-[9800] bg-black/70 backdrop-blur-[4px]',
        className
      )}
      {...props}
    />
  );
});

export const DialogContent = React.forwardRef(function DialogContent(
  { className, overlayClassName, children, size = 'md', ...props },
  ref
) {
  const sizeClass =
    size === 'sm'
      ? 'w-[min(420px,calc(100vw-32px))]'
      : size === 'lg'
      ? 'w-[min(860px,calc(100vw-32px))]'
      : 'w-[min(680px,calc(100vw-32px))]';

  return (
    <DialogPortal>
      <DialogOverlay className={overlayClassName} />
      <DialogPrimitive.Content
        ref={ref}
        className={cn(
          'ch-dialog-surface ch-anim-dialog rounded-[16px] border border-solid border-[var(--ch-border-strong)] bg-[var(--ch-surface)] text-[var(--ch-fg)] shadow-ch-dialog overflow-hidden box-border',
          sizeClass,
          className
        )}
        {...props}
      >
        {children}
      </DialogPrimitive.Content>
    </DialogPortal>
  );
});

export const DialogHeader = ({ className, ...props }) => (
  <div
    className={cn(
      'flex items-center justify-between gap-3 border-0 border-b border-solid border-[var(--ch-border)] px-4 py-3',
      className
    )}
    {...props}
  />
);

export const DialogTitle = React.forwardRef(function DialogTitle({ className, ...props }, ref) {
  return (
    <DialogPrimitive.Title
      ref={ref}
      className={cn('m-0 text-[15px] font-extrabold text-[var(--ch-fg)] leading-tight', className)}
      {...props}
    />
  );
});

export const DialogDescription = React.forwardRef(function DialogDescription(
  { className, ...props },
  ref
) {
  return (
    <DialogPrimitive.Description
      ref={ref}
      className={cn('m-0 text-[12px] text-[var(--ch-muted)]', className)}
      {...props}
    />
  );
});

export const DialogFooter = ({ className, ...props }) => (
  <div
    className={cn(
      'flex items-center justify-end gap-2 border-0 border-t border-solid border-[var(--ch-border)] px-4 py-3',
      className
    )}
    {...props}
  />
);
