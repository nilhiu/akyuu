import { useState } from 'react'
import { cn } from 'cn'
import { Input } from '@/components/ui/input'
import type { RenameResult } from '@/lib/store'

interface CommitInputProps {
  value: string
  onCommit: (nextValue: string) => RenameResult
  ariaLabel: string
  placeholder?: string
  className?: string
  inputClassName?: string
}

export function CommitInput({
  value,
  onCommit,
  ariaLabel,
  placeholder,
  className,
  inputClassName,
}: CommitInputProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const displayValue = draft ?? value

  const commit = () => {
    if (draft === null) return
    const result = onCommit(draft)
    if (result.ok) {
      setDraft(null)
      setError(null)
    } else if (result.reason === 'empty') {
      setError('Cannot be empty')
    } else if (result.reason === 'duplicate') {
      setError('Already exists')
    } else {
      setDraft(null)
      setError(null)
    }
  }

  return (
    <div className={cn('min-w-0', className)}>
      <Input
        aria-label={ariaLabel}
        aria-invalid={error ? true : undefined}
        value={displayValue}
        placeholder={placeholder}
        className={cn(error && 'border-destructive focus-visible:border-destructive', inputClassName)}
        onChange={(e) => {
          setDraft(e.target.value)
          if (error) setError(null)
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            commit()
            e.currentTarget.blur()
          } else if (e.key === 'Escape') {
            e.preventDefault()
            setDraft(null)
            setError(null)
            e.currentTarget.blur()
          }
        }}
      />
      {error && (
        <p role="alert" className="mt-0.5 text-[11px] text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
