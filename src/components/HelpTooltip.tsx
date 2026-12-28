import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { cn } from 'cn'

export function HelpTooltip({
  label,
  align = 'right',
  children,
}: {
  label: string
  align?: 'left' | 'right' | 'center'
  children: ReactNode
}) {
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [pinned, setPinned] = useState(false)
  const containerRef = useRef<HTMLSpanElement>(null)
  const tooltipId = useId()

  const visible = hovered || focused || pinned

  useEffect(() => {
    if (!visible) return

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setHovered(false)
      setFocused(false)
      setPinned(false)
      const active = document.activeElement
      if (active instanceof HTMLElement && containerRef.current?.contains(active)) {
        active.blur()
      }
    }

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (target && containerRef.current?.contains(target)) return
      setHovered(false)
      setFocused(false)
      setPinned(false)
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('pointerdown', onPointerDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('pointerdown', onPointerDown)
    }
  }, [visible])

  return (
    <span
      ref={containerRef}
      className="relative inline-flex shrink-0 items-center"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setFocused(false)
        }
      }}
    >
      <button
        type="button"
        aria-label={label}
        aria-expanded={visible}
        aria-describedby={visible ? tooltipId : undefined}
        onClick={() => setPinned((prev) => !prev)}
        className={cn(
          'm3-morph-button inline-flex size-5 items-center justify-center rounded-full border text-[11px] font-bold outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/40',
          visible
            ? 'border-primary/50 bg-primary-container text-on-primary-container'
            : 'border-border/80 bg-surface-low text-muted-foreground hover:border-primary/40 hover:bg-primary-container/60 hover:text-on-primary-container',
        )}
      >
        ?
      </button>

      {visible && (
        <span
          className={cn(
            'absolute top-full z-40 pt-1.5',
            align === 'left'
              ? 'left-0'
              : align === 'center'
                ? 'left-1/2 -translate-x-1/2'
                : 'right-0',
          )}
        >
          <span
            id={tooltipId}
            role="tooltip"
            className="block w-56 rounded-2xl border border-border bg-surface-lowest p-3 text-left text-[11px] leading-relaxed font-normal normal-case tracking-normal text-foreground shadow-lg"
          >
            {children}
          </span>
        </span>
      )}
    </span>
  )
}
