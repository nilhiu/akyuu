import type { ReactNode } from 'react'
import { cn } from 'cn'

export type M3ShapeName =
  | 'flower'
  | 'clover4'
  | 'clover8'
  | 'cookie6'
  | 'cookie9'
  | 'cookie12'
  | 'sunny'
  | 'softBurst'
  | 'arch'
  | 'gem'
  | 'puffyDiamond'

export type ShapeTone =
  | 'primary'
  | 'secondary'
  | 'tertiary'
  | 'sleeve'
  | 'destructive'
  | 'surface'

// Curated Material 3 Expressive geometric silhouettes on a normalized 0..100 viewBox.
const M3_SHAPES: Record<M3ShapeName, string> = {
  flower:
    'M29.6,18A21,21 0 0 1 70.4,18Q70.9,21.2 74.1,20.7A21,21 0 0 1 86.7,59.5Q83.9,61 85.3,63.9A21,21 0 0 1 52.3,87.8Q50,85.6 47.7,87.8A21,21 0 0 1 14.7,63.9Q16.1,61 13.3,59.5A21,21 0 0 1 25.9,20.7Q29.1,21.2 29.6,18Z',
  clover4:
    'M52.5,16.4A22,22 0 1 1 83.6,47.5Q80.5,50 83.6,52.5A22,22 0 1 1 52.5,83.6Q50,80.5 47.5,83.6A22,22 0 1 1 16.4,52.5Q19.5,50 16.4,47.5A22,22 0 1 1 47.5,16.4Q50,19.5 52.5,16.4Z',
  clover8:
    'M35.7,10.9A17,17 0 0 1 64.3,10.9Q65.4,12.8 67.5,12.2A17,17 0 0 1 87.8,32.5Q87.2,34.6 89.1,35.7A17,17 0 0 1 89.1,64.3Q87.2,65.4 87.8,67.5A17,17 0 0 1 67.5,87.8Q65.4,87.2 64.3,89.1A17,17 0 0 1 35.7,89.1Q34.6,87.2 32.5,87.8A17,17 0 0 1 12.2,67.5Q12.8,65.4 10.9,64.3A17,17 0 0 1 10.9,35.7Q12.8,34.6 12.2,32.5A17,17 0 0 1 32.5,12.2Q34.6,12.8 35.7,10.9Z',
  cookie6:
    'M31.5,11.7A24,24 0 0 1 68.5,11.7Q70.5,14.5 74,14.8A24,24 0 0 1 92.4,46.8Q91,50 92.4,53.2A24,24 0 0 1 74,85.2Q70.5,85.5 68.5,88.3A24,24 0 0 1 31.5,88.3Q29.5,85.5 26,85.2A24,24 0 0 1 7.6,53.2Q9,50 7.6,46.8A24,24 0 0 1 26,14.8Q29.5,14.5 31.5,11.7Z',
  cookie9:
    'M43.6,7.4Q50,2 56.4,7.4L57.5,8.4Q63.3,13.4 71,13.3L72.4,13.3Q80.9,13.2 82.3,21.5L82.5,22.9Q83.8,30.5 89.7,35.4L90.8,36.3Q97.3,41.7 93,48.9L92.3,50.1Q88.4,56.8 89.8,64.4L90.1,65.7Q91.6,74 83.6,76.8L82.3,77.3Q75.1,79.9 71.3,86.6L70.6,87.8Q66.4,95.1 58.5,92.2L57.2,91.7Q50,89 42.8,91.7L41.5,92.2Q33.6,95.1 29.4,87.8L28.7,86.6Q24.9,79.9 17.7,77.3L16.4,76.8Q8.4,74 9.9,65.7L10.2,64.4Q11.6,56.8 7.7,50.1L7,48.9Q2.7,41.7 9.2,36.3L10.3,35.4Q16.2,30.5 17.5,22.9L17.7,21.5Q19.1,13.2 27.6,13.3L29,13.3Q36.7,13.4 42.5,8.4Z',
  cookie12:
    'M45,5.9Q50,2 55,5.9L55.9,6.7Q60.6,10.4 66.5,9.5L67.7,9.4Q74,8.4 76.3,14.3L76.8,15.5Q79,21 84.5,23.2L85.7,23.7Q91.6,26 90.6,32.3L90.5,33.5Q89.6,39.4 93.3,44.1L94.1,45Q98,50 94.1,55L93.3,55.9Q89.6,60.6 90.5,66.5L90.6,67.7Q91.6,74 85.7,76.3L84.5,76.8Q79,79 76.8,84.5L76.3,85.7Q74,91.6 67.7,90.6L66.5,90.5Q60.6,89.6 55.9,93.3L55,94.1Q50,98 45,94.1L44.1,93.3Q39.4,89.6 33.5,90.5L32.3,90.6Q26,91.6 23.7,85.7L23.2,84.5Q21,79 15.5,76.8L14.3,76.3Q8.4,74 9.4,67.7L9.5,66.5Q10.4,60.6 6.7,55.9L5.9,55Q2,50 5.9,45L6.7,44.1Q10.4,39.4 9.5,33.5L9.4,32.3Q8.4,26 14.3,23.7L15.5,23.2Q21,21 23.2,15.5L23.7,14.3Q26,8.4 32.3,9.4L33.5,9.5Q39.4,10.4 44.1,6.7Z',
  sunny:
    'M46.3,7.8Q50,1 53.7,7.8L55.6,11.3Q58.8,17.2 64.5,13.7L67.9,11.6Q74.5,7.6 74.3,15.3L74.2,19.3Q74,26 80.7,25.8L84.7,25.7Q92.4,25.5 88.4,32.1L86.3,35.5Q82.8,41.2 88.7,44.4L92.2,46.3Q99,50 92.2,53.7L88.7,55.6Q82.8,58.8 86.3,64.5L88.4,67.9Q92.4,74.5 84.7,74.3L80.7,74.2Q74,74 74.2,80.7L74.3,84.7Q74.5,92.4 67.9,88.4L64.5,86.3Q58.8,82.8 55.6,88.7L53.7,92.2Q50,99 46.3,92.2L44.4,88.7Q41.2,82.8 35.5,86.3L32.1,88.4Q25.5,92.4 25.7,84.7L25.8,80.7Q26,74 19.3,74.2L15.3,74.3Q7.6,74.5 11.6,67.9L13.7,64.5Q17.2,58.8 11.3,55.6L7.8,53.7Q1,50 7.8,46.3L11.3,44.4Q17.2,41.2 13.7,35.5L11.6,32.1Q7.6,25.5 15.3,25.7L19.3,25.8Q26,26 25.8,19.3L25.7,15.3Q25.5,7.6 32.1,11.6L35.5,13.7Q41.2,17.2 44.4,11.3Z',
  softBurst:
    'M86.9,30.1Q95.3,31.2 90.1,38L85.9,43.6Q81,50 85.9,56.4L90.1,62Q95.3,68.8 86.9,69.9L79.9,70.8Q71.9,71.9 70.8,79.9L69.9,86.9Q68.8,95.3 62,90.1L56.4,85.9Q50,81 43.6,85.9L38,90.1Q31.2,95.3 30.1,86.9L29.2,79.9Q28.1,71.9 20.1,70.8L13.1,69.9Q4.7,68.8 9.9,62L14.1,56.4Q19,50 14.1,43.6L9.9,38Q4.7,31.2 13.1,30.1L20.1,29.2Q28.1,28.1 29.2,20.1L30.1,13.1Q31.2,4.7 38,9.9L43.6,14.1Q50,19 56.4,14.1L62,9.9Q68.8,4.7 69.9,13.1L70.8,20.1Q71.9,28.1 79.9,29.2Z',
  arch: 'M10,50A40,40 0 0 1 90,50L90,78Q90,92 76,92L24,92Q10,92 10,78Z',
  gem: 'M38.6,9.6Q50,3 61.4,9.6L79.3,19.9Q90.7,26.5 90.7,39.7L90.7,60.3Q90.7,73.5 79.3,80.1L61.4,90.4Q50,97 38.6,90.4L20.7,80.1Q9.3,73.5 9.3,60.3L9.3,39.7Q9.3,26.5 20.7,19.9Z',
  puffyDiamond:
    'M33.7,18.3Q50,2 66.3,18.3L81.7,33.7Q98,50 81.7,66.3L66.3,81.7Q50,98 33.7,81.7L18.3,66.3Q2,50 18.3,33.7Z',
}

const SHAPE_TONE_CLASSES: Record<ShapeTone, { bg: string; fg: string }> = {
  primary: {
    bg: 'text-primary-container',
    fg: 'text-on-primary-container',
  },
  secondary: {
    bg: 'text-secondary-container',
    fg: 'text-on-secondary-container',
  },
  tertiary: {
    bg: 'text-tertiary-container',
    fg: 'text-on-tertiary-container',
  },
  sleeve: {
    bg: 'text-sleeve-container',
    fg: 'text-on-sleeve-container',
  },
  destructive: {
    bg: 'text-destructive-container',
    fg: 'text-on-destructive-container',
  },
  surface: {
    bg: 'text-surface-high',
    fg: 'text-foreground',
  },
}

const SHAPE_SIZE_CLASSES = {
  xs: 'size-5 text-[10px]',
  sm: 'size-6 text-[11px]',
  md: 'size-7 text-xs',
  lg: 'size-9 text-sm',
  xl: 'size-12 text-base',
} as const

export function ShapeBackdrop({
  shape,
  className,
}: {
  shape: M3ShapeName
  className?: string
}) {
  return (
    <svg
      viewBox="0 0 100 100"
      aria-hidden="true"
      className={cn('pointer-events-none select-none', className)}
    >
      <path d={M3_SHAPES[shape]} fill="currentColor" />
    </svg>
  )
}

export function ShapeBadge({
  shape,
  tone = 'primary',
  size = 'md',
  interactive = false,
  className,
  shapeClassName,
  children,
}: {
  shape: M3ShapeName
  tone?: ShapeTone
  size?: keyof typeof SHAPE_SIZE_CLASSES
  interactive?: boolean
  className?: string
  shapeClassName?: string
  children?: ReactNode
}) {
  const palette = SHAPE_TONE_CLASSES[tone]
  return (
    <span
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center font-expressive font-bold select-none',
        SHAPE_SIZE_CLASSES[size],
        palette.fg,
        interactive &&
          'm3-spring transition-transform duration-300 hover:scale-110 hover:rotate-12 active:scale-95',
        className,
      )}
    >
      <ShapeBackdrop
        shape={shape}
        className={cn('absolute inset-0 size-full', palette.bg, shapeClassName)}
      />
      <span className="relative z-10 inline-flex items-center justify-center leading-none">
        {children}
      </span>
    </span>
  )
}

/**
 * Brand medallion echoing Hieda no Akyuu:
 * purple wisteria halo + sakura pink hair flower + tiny reading-glasses mark.
 */
export function AkyuuEmblem({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'group/emblem relative inline-flex size-9 shrink-0 items-center justify-center select-none',
        className,
      )}
    >
      <ShapeBackdrop
        shape="cookie9"
        className="m3-spring absolute inset-0 size-full text-primary-container transition-transform duration-500 group-hover/emblem:rotate-45 group-hover/emblem:scale-105"
      />
      <ShapeBackdrop
        shape="flower"
        className="m3-spring relative z-10 size-7 text-tertiary transition-transform duration-500 group-hover/emblem:-rotate-12 group-hover/emblem:scale-110"
      />
      {/* Tiny reading-glasses bridge accent in center */}
      <svg
        viewBox="0 0 24 24"
        className="absolute z-20 size-3.5 text-tertiary-foreground"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="7.5" cy="12" r="3.2" />
        <circle cx="16.5" cy="12" r="3.2" />
        <path d="M10.7 12h2.6" />
      </svg>
    </span>
  )
}

/**
 * Subtle scalloped wave echoing Akyuu's crimson, white-laced obi ribbon.
 */
export function ObiScallopDivider({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('flex items-center justify-center overflow-hidden px-3 py-1', className)}
    >
      <svg
        viewBox="0 0 240 14"
        preserveAspectRatio="none"
        className="h-3 w-full text-destructive/45 dark:text-destructive/55"
        fill="none"
      >
        <path
          d="M2 7 Q 12 1, 22 7 T 42 7 T 62 7 T 82 7 T 102 7 T 122 7 T 142 7 T 162 7 T 182 7 T 202 7 T 222 7 T 238 7"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          d="M2 7 Q 12 13, 22 7 T 42 7 T 62 7 T 82 7 T 102 7 T 122 7 T 142 7 T 162 7 T 182 7 T 202 7 T 222 7 T 238 7"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeDasharray="3 4"
          strokeLinecap="round"
          opacity="0.65"
        />
      </svg>
    </div>
  )
}

/**
 * Playful M3 Expressive shape constellation for empty canvas states.
 */
export function ShapeConstellation({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('relative mx-auto flex h-28 w-52 items-center justify-center select-none', className)}
    >
      <ShapeBackdrop
        shape="cookie9"
        className="m3-spring absolute top-2 left-3 size-16 text-primary-container transition-transform duration-500 hover:-rotate-12 hover:scale-110"
      />
      <ShapeBackdrop
        shape="sunny"
        className="m3-spring absolute right-3 bottom-2 size-15 text-sleeve-container transition-transform duration-500 hover:rotate-24 hover:scale-110"
      />
      <ShapeBackdrop
        shape="clover4"
        className="m3-spring absolute bottom-1 left-12 size-12 text-secondary-container transition-transform duration-500 hover:rotate-12 hover:scale-110"
      />
      <ShapeBackdrop
        shape="flower"
        className="m3-spring relative z-10 size-20 text-tertiary-container drop-shadow-sm transition-transform duration-500 hover:rotate-18 hover:scale-105"
      />
      <span className="pointer-events-none absolute z-20 flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
        <svg
          viewBox="0 0 24 24"
          className="size-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="7.5" cy="12" r="3.2" />
          <circle cx="16.5" cy="12" r="3.2" />
          <path d="M10.7 12h2.6" />
        </svg>
      </span>
    </div>
  )
}
