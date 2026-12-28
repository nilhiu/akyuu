import { Button as ButtonPrimitive } from '@base-ui/react/button'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from 'cn'

const buttonVariants = cva(
  "m3-morph-button font-expressive group/button inline-flex shrink-0 items-center justify-center rounded-full border border-transparent bg-clip-padding text-sm font-semibold whitespace-nowrap outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/45 active:not-aria-[haspopup]:rounded-[12px] active:not-aria-[haspopup]:scale-[0.97] disabled:pointer-events-none disabled:opacity-45 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/25 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          'bg-primary text-primary-foreground shadow-xs hover:bg-primary/90 hover:shadow-sm',
        tonal:
          'bg-primary-container text-on-primary-container hover:bg-primary-container/80 hover:shadow-xs',
        secondary:
          'bg-secondary-container text-on-secondary-container hover:bg-secondary-container/80 hover:shadow-xs',
        tertiary:
          'bg-tertiary-container text-on-tertiary-container hover:bg-tertiary-container/80 hover:shadow-xs',
        outline:
          'border-border bg-surface-lowest text-foreground hover:border-primary/40 hover:bg-primary-container/55 hover:text-on-primary-container aria-expanded:bg-primary-container/60',
        ghost:
          'text-foreground hover:bg-primary-container/45 hover:text-on-primary-container aria-expanded:bg-primary-container/55',
        destructive:
          'bg-destructive-container text-on-destructive-container hover:bg-destructive hover:text-destructive-foreground focus-visible:border-destructive/50 focus-visible:ring-destructive/25',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        default:
          'h-9 gap-1.5 px-3.5 has-data-[icon=inline-end]:pr-2.5 has-data-[icon=inline-start]:pl-2.5',
        xs: "h-6.5 gap-1 px-2.5 text-xs active:not-aria-[haspopup]:rounded-[9px] [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 gap-1.5 px-3 text-[0.8rem] active:not-aria-[haspopup]:rounded-[10px] [&_svg:not([class*='size-'])]:size-3.5",
        lg: 'h-10 gap-2 px-4.5 text-sm',
        icon: 'size-9',
        'icon-xs':
          "size-6 active:not-aria-[haspopup]:rounded-[8px] [&_svg:not([class*='size-'])]:size-3",
        'icon-sm': 'size-8 active:not-aria-[haspopup]:rounded-[10px]',
        'icon-lg': 'size-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

function Button({
  className,
  variant = 'default',
  size = 'default',
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
