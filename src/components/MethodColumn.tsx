import { cn } from 'cn'
import { Plus, Trash2 } from 'lucide-react'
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
      className="flex min-h-0 flex-col border-b border-border bg-background lg:border-r lg:border-b-0"
    >
      <header className="flex min-h-9 shrink-0 items-center justify-between gap-2 border-b border-border bg-muted/30 px-3 py-1">
        <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Method
        </h2>
        <span className="text-xs text-muted-foreground">{activeMethods.length}</span>
      </header>

      <div className="flex-1 space-y-4 overflow-y-auto p-3">
        {activeMethods.length === 0 ? (
          <p className="rounded-md border border-dashed border-border p-3 text-center text-xs text-muted-foreground">
            No methods on this path yet. Add one below.
          </p>
        ) : (
          <div role="list" className="space-y-1.5">
            {activeMethods.map((method) => {
              const op = pathItem?.[method]
              const isSelected = method === selectedMethod
              return (
                <div
                  key={method}
                  role="listitem"
                  className={cn(
                    'flex items-center justify-between gap-1.5 rounded-md border px-2 py-1.5 transition-colors',
                    isSelected
                      ? 'border-ring bg-accent text-accent-foreground'
                      : 'border-border bg-card hover:bg-muted/40',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => selectMethod(method)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <MethodBadge method={method} />
                    <span className="truncate text-xs text-muted-foreground">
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
                    className="shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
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
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-muted-foreground">Add method</p>
            <div className="flex flex-wrap gap-1">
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
          <div className="space-y-2.5 border-t border-border pt-3">
            <div className="flex items-center gap-2">
              <MethodBadge method={selectedMethod} />
              <span className="text-xs font-medium">Operation details</span>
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
                className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
              />
            </label>
          </div>
        )}
      </div>
    </section>
  )
}
