import { cn } from 'cn'
import { Layers, Plus, Trash2 } from 'lucide-react'
import { ShapeBadge } from '@/components/ExpressiveShape'
import { MethodBadge } from '@/components/MethodBadge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { HTTP_METHODS, getPathMethods, isPlainRecord, type HttpMethod } from '@/lib/openapi'
import { useDraftStore } from '@/lib/store'

export function MethodColumn({
  path,
  selectedMethod,
}: {
  path: string
  selectedMethod: HttpMethod | null
}) {
  const rawPathItem = useDraftStore((s) => s.doc.paths[path])
  const pathItem = isPlainRecord(rawPathItem) ? rawPathItem : undefined
  const selectMethod = useDraftStore((s) => s.selectMethod)
  const addMethod = useDraftStore((s) => s.addMethod)
  const deleteMethod = useDraftStore((s) => s.deleteMethod)
  const updateOperationMeta = useDraftStore((s) => s.updateOperationMeta)
  const flushTypingBatch = useDraftStore((s) => s.flushTypingBatch)

  const activeMethods = getPathMethods(pathItem)
  const unusedMethods = HTTP_METHODS.filter((method) => !activeMethods.includes(method))
  const rawActiveOp = selectedMethod ? pathItem?.[selectedMethod] : undefined
  const activeOp = isPlainRecord(rawActiveOp) ? rawActiveOp : undefined

  return (
    <section
      aria-label="Method column"
      className="flex min-h-0 flex-col overflow-hidden rounded-[28px] border border-border/80 bg-surface-lowest shadow-xs"
    >
      <header className="flex min-h-12 shrink-0 items-center justify-between gap-2 border-b border-border/70 bg-surface-low/80 px-3.5 py-2">
        <div className="flex items-center gap-2">
          <ShapeBadge shape="arch" tone="primary" size="md" interactive>
            <Layers className="size-3.5" aria-hidden="true" />
          </ShapeBadge>
          <h2 className="font-expressive text-xs font-bold tracking-wide text-foreground uppercase">
            Method
          </h2>
        </div>
        <ShapeBadge shape="cookie6" tone="primary" size="sm">
          {activeMethods.length}
        </ShapeBadge>
      </header>

      <div className="flex-1 space-y-4 overflow-y-auto p-3.5">
        {activeMethods.length === 0 ? (
          <div className="flex flex-col items-center gap-1.5 rounded-[20px] border border-dashed border-primary/40 bg-surface-low/60 p-4 text-center text-xs text-muted-foreground">
            <ShapeBadge shape="arch" tone="primary" size="sm">
              <Layers className="size-3" />
            </ShapeBadge>
            <p>No methods on this path yet. Add one below.</p>
          </div>
        ) : (
          <div role="list" className="space-y-2">
            {activeMethods.map((method) => {
              const op = pathItem?.[method]
              const isSelected = method === selectedMethod
              return (
                <div
                  key={method}
                  role="listitem"
                  className={cn(
                    'm3-morph-card flex items-center justify-between gap-1.5 border px-2.5 py-2',
                    isSelected
                      ? 'rounded-[22px] border-primary/45 bg-primary-container/80 text-on-primary-container shadow-xs'
                      : 'rounded-[15px] border-border/75 bg-surface-low/55 hover:rounded-[20px] hover:border-primary/30 hover:bg-surface-low',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => selectMethod(method)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <MethodBadge method={method} />
                    <span
                      className={cn(
                        'truncate text-xs',
                        isSelected
                          ? 'font-medium text-on-primary-container/90'
                          : 'text-muted-foreground',
                      )}
                    >
                      {typeof op?.summary === 'string' && op.summary
                        ? op.summary
                        : 'Untitled operation'}
                    </span>
                  </button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Remove ${method.toUpperCase()} method`}
                    className="shrink-0 text-muted-foreground hover:bg-destructive-container hover:text-on-destructive-container"
                    onClick={() => deleteMethod(path, method)}
                  >
                    <Trash2 className="size-3" />
                  </Button>
                </div>
              )
            })}
          </div>
        )}

        {unusedMethods.length > 0 && (
          <div className="space-y-2 rounded-[20px] border border-border/60 bg-surface-low/65 p-3">
            <p className="font-expressive text-[11px] font-bold tracking-wide text-muted-foreground uppercase">
              Add method
            </p>
            <div className="flex flex-wrap gap-1.5">
              {unusedMethods.map((method) => (
                <Button
                  key={method}
                  type="button"
                  variant="outline"
                  size="xs"
                  aria-label={`Add ${method.toUpperCase()} method`}
                  className="font-mono uppercase"
                  onClick={() => addMethod(path, method)}
                >
                  <Plus className="size-3" />
                  {method}
                </Button>
              ))}
            </div>
          </div>
        )}

        {selectedMethod && activeOp && (
          <div className="space-y-3 rounded-[22px] border border-border/65 bg-surface-low/65 p-3">
            <div className="flex items-center gap-2">
              <MethodBadge method={selectedMethod} />
              <span className="font-expressive text-xs font-bold text-foreground">
                Operation details
              </span>
            </div>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-muted-foreground">Summary</span>
              <Input
                aria-label="Operation summary"
                value={typeof activeOp.summary === 'string' ? activeOp.summary : ''}
                placeholder="Short summary"
                onChange={(e) =>
                  updateOperationMeta(path, selectedMethod, { summary: e.target.value })
                }
                onBlur={flushTypingBatch}
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-muted-foreground">Operation ID</span>
              <Input
                aria-label="Operation ID"
                value={typeof activeOp.operationId === 'string' ? activeOp.operationId : ''}
                placeholder="e.g. getUserById"
                className="font-mono text-xs"
                onChange={(e) =>
                  updateOperationMeta(path, selectedMethod, { operationId: e.target.value })
                }
                onBlur={flushTypingBatch}
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-muted-foreground">Description</span>
              <textarea
                aria-label="Operation description"
                value={typeof activeOp.description === 'string' ? activeOp.description : ''}
                placeholder="Longer notes about this endpoint"
                rows={3}
                onChange={(e) =>
                  updateOperationMeta(path, selectedMethod, { description: e.target.value })
                }
                onBlur={flushTypingBatch}
                className="w-full rounded-[18px] border border-code-border bg-code-surface px-3 py-2 text-xs text-foreground outline-none placeholder:text-muted-foreground/75 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/35"
              />
            </label>
          </div>
        )}
      </div>
    </section>
  )
}
