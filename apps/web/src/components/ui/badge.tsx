import { cva, type VariantProps } from 'class-variance-authority';
import type { HTMLAttributes } from 'react';
import { cn } from '../../lib/cn.js';

const badgeStyles = cva(
  'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider',
  {
    variants: {
      tone: {
        neutral: 'bg-[var(--color-surface-2)] text-[var(--color-muted)]',
        active: 'bg-emerald-500/15 text-emerald-300',
        blocked: 'bg-red-500/15 text-red-300',
        accent: 'bg-amber-500/15 text-amber-300',
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
);

export interface BadgeProps
  extends HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeStyles> {}

export const Badge = ({ className, tone, ...props }: BadgeProps) => (
  <span className={cn(badgeStyles({ tone }), className)} {...props} />
);
