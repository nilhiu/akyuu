import { useState } from 'react'
import { AlertTriangle, Check, Copy, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useDraftStore } from '@/lib/store'

export function RecoveryBanner() {
  const corruptDraftRaw = useDraftStore((s) => s.corruptDraftRaw)
  const storageError = useDraftStore((s) => s.storageError)
  const resetCorruptStorage = useDraftStore((s) => s.resetCorruptStorage)
  const [inspectOpen, setInspectOpen] = useState(false)
  const [copied, setCopied] = useState(false)

  if (!corruptDraftRaw && !storageError) return null

  const handleCopy = async () => {
    if (!corruptDraftRaw) return
    try {
      await navigator.clipboard.writeText(corruptDraftRaw)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // Clipboard may be unavailable in restricted contexts; raw block remains selectable.
    }
  }

  return (
    <section
      role="status"
      aria-label="Saved draft recovery"
      className="border-b border-amber-300 bg-amber-50/90 px-4 py-2 text-xs text-amber-950"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <AlertTriangle className="size-4 shrink-0 text-amber-700" />
          <p>
            {corruptDraftRaw
              ? 'Saved draft in localStorage could not be read. Auto-save is paused until you reset so your raw data is preserved.'
              : `Local storage warning: ${storageError}`}
          </p>
        </div>
        {corruptDraftRaw && (
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => setInspectOpen((prev) => !prev)}
            >
              {inspectOpen ? 'Hide raw' : 'Inspect raw'}
            </Button>
            <Button type="button" variant="outline" size="xs" onClick={handleCopy}>
              {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
              {copied ? 'Copied' : 'Copy raw'}
            </Button>
            <Button type="button" variant="default" size="xs" onClick={resetCorruptStorage}>
              <RotateCcw className="size-3" />
              Reset saved draft
            </Button>
          </div>
        )}
      </div>
      {corruptDraftRaw && inspectOpen && (
        <div className="mt-2 rounded-md border border-amber-300 bg-background p-2">
          {storageError && (
            <p className="mb-1 font-medium text-amber-900">Parse error: {storageError}</p>
          )}
          <pre className="max-h-40 overflow-auto font-mono text-[11px] whitespace-pre-wrap break-all text-foreground">
            {corruptDraftRaw}
          </pre>
        </div>
      )}
    </section>
  )
}
