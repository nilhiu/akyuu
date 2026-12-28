import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from 'cn'

const badgeVariants = cva(
  'font-expressive inline-flex shrink-0 items-center justify-center rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-primary text-primary-foreground',
        tonal: 'border-transparent bg-primary-container text-on-primary-container',
        secondary: 'border-transparent bg-secondary-container text-on-secondary-container',
        tertiary: 'border-transparent bg-tertiary-container text-on-tertiary-container',
        sleeve: 'border-sleeve/30 bg-sleeve-container text-on-sleeve-container',
        outline: 'border-border bg-surface-lowest text-foreground',
        destructive:
          'border-destructive/30 bg-destructive-container text-on-destructive-container',
        warning: 'border-sleeve/40 bg-sleeve-container text-on-sleeve-container',
      },
    },
    defaultVariants: {
      variant: 'secondary',
    },
  },
)

export function Badge({
  className,
  variant,
  ...props
}: React.ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return (
    <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />
  )
}
