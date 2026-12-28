import { cn } from 'cn'
import { Plus, Sparkles, Trash2 } from 'lucide-react'
import { CommitInput } from '@/components/CommitInput'
import { ShapeBadge } from '@/components/ExpressiveShape'
import { MethodBadge } from '@/components/MethodBadge'
import { SchemaEditor } from '@/components/SchemaEditor'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  DEFAULT_MEDIA_TYPE,
  FIELD_TYPES,
  getPrimaryMediaType,
  getSchemaPrimaryType,
  isPlainRecord,
  type FieldType,
  type HeaderObject,
  type HttpMethod,
  type ResponseObject,
} from '@/lib/openapi'
import { useDraftStore } from '@/lib/store'

const QUICK_STATUS_CODES = ['200', '201', '204', '400', '401', '404', '500'] as const

function statusTone(code: string): string {
  if (code.startsWith('2')) {
    return 'border-secondary/45 bg-secondary-container text-on-secondary-container'
  }
  if (code.startsWith('3')) {
    return 'border-primary/45 bg-primary-container text-on-primary-container'
  }
  if (code.startsWith('4')) {
    return 'border-sleeve/50 bg-sleeve-container text-on-sleeve-container'
  }
  if (code.startsWith('5')) {
    return 'border-destructive/45 bg-destructive-container text-on-destructive-container'
  }
  return 'border-border bg-surface-high text-foreground'
}

function quickStatusHoverTone(code: string): string {
  if (code.startsWith('2')) {
    return 'hover:border-secondary/50 hover:bg-secondary-container hover:text-on-secondary-container'
  }
  if (code.startsWith('4')) {
    return 'hover:border-sleeve/55 hover:bg-sleeve-container hover:text-on-sleeve-container'
  }
  if (code.startsWith('5')) {
    return 'hover:border-destructive/50 hover:bg-destructive-container hover:text-on-destructive-container'
  }
  return ''
}

function ResponseCard({
  path,
  method,
  statusCode,
  response,
  isDraggingTemplate,
}: {
  path: string
  method: HttpMethod
  statusCode: string
  response: ResponseObject
  isDraggingTemplate: boolean
}) {
  const renameResponseStatus = useDraftStore((s) => s.renameResponseStatus)
  const updateResponseMeta = useDraftStore((s) => s.updateResponseMeta)
  const deleteResponse = useDraftStore((s) => s.deleteResponse)
  const addResponseHeader = useDraftStore((s) => s.addResponseHeader)
  const renameResponseHeader = useDraftStore((s) => s.renameResponseHeader)
  const updateResponseHeader = useDraftStore((s) => s.updateResponseHeader)
  const removeResponseHeader = useDraftStore((s) => s.removeResponseHeader)
  const renameResponseMediaType = useDraftStore((s) => s.renameResponseMediaType)
  const removeResponseBody = useDraftStore((s) => s.removeResponseBody)
  const flushTypingBatch = useDraftStore((s) => s.flushTypingBatch)

  const responseRef = typeof response.$ref === 'string' ? response.$ref : null
  const headers = isPlainRecord(response.headers)
    ? Object.entries(response.headers).filter((entry): entry is [string, HeaderObject] =>
        isPlainRecord(entry[1]),
      )
    : []
  const hasContent =
    isPlainRecord(response.content) && Object.keys(response.content).length > 0
  const mediaType = getPrimaryMediaType(response.content)

  if (responseRef) {
    return (
      <article
        aria-label={`Response ${statusCode}`}
        className="space-y-2 rounded-[24px] border border-border/75 bg-surface-low/65 p-3.5 shadow-2xs"
      >
        <div className="flex items-start gap-2">
          <CommitInput
            value={statusCode}
            ariaLabel={`Status code ${statusCode}`}
            className="w-20 shrink-0"
            inputClassName={cn(
              'h-7 rounded-full text-center font-mono text-xs font-bold',
              statusTone(statusCode),
            )}
            onCommit={(next) => renameResponseStatus(path, method, statusCode, next)}
          />
          <div className="min-w-0 flex-1 rounded-2xl border border-tertiary/35 bg-tertiary-container/35 px-3 py-1.5">
            <p className="truncate font-mono text-xs font-semibold text-foreground">
              $ref: {responseRef}
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={`Delete response ${statusCode}`}
            className="shrink-0 text-muted-foreground hover:bg-destructive-container hover:text-on-destructive-container"
            onClick={() => deleteResponse(path, method, statusCode)}
          >
            <Trash2 className="size-3" />
          </Button>
        </div>
        <p className="text-[11px] text-muted-foreground">
          Referenced response preserved as-is on export.
        </p>
      </article>
    )
  }

  return (
    <article
      aria-label={`Response ${statusCode}`}
      className="space-y-3 rounded-[24px] border border-border/75 bg-surface-low/65 p-3.5 shadow-2xs"
    >
      {/* Status code & description */}
      <div className="flex items-start gap-2">
        <CommitInput
          value={statusCode}
          ariaLabel={`Status code ${statusCode}`}
          className="w-20 shrink-0"
          inputClassName={cn(
            'h-7 rounded-full text-center font-mono text-xs font-bold',
            statusTone(statusCode),
          )}
          onCommit={(next) => renameResponseStatus(path, method, statusCode, next)}
        />
        <Input
          aria-label={`Response ${statusCode} description`}
          value={typeof response.description === 'string' ? response.description : ''}
          placeholder="Description (e.g. OK)"
          className="h-7 flex-1 text-xs"
          onChange={(e) =>
            updateResponseMeta(path, method, statusCode, { description: e.target.value })
          }
          onBlur={flushTypingBatch}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={`Delete response ${statusCode}`}
          className="shrink-0 text-muted-foreground hover:bg-destructive-container hover:text-on-destructive-container"
          onClick={() => deleteResponse(path, method, statusCode)}
        >
          <Trash2 className="size-3" />
        </Button>
      </div>

      {/* Response Headers */}
      <div className="space-y-2 border-t border-border/65 pt-2.5">
        <div className="flex items-center justify-between">
          <span className="font-expressive text-[11px] font-bold text-muted-foreground">
            Headers ({headers.length})
          </span>
          <Button
            type="button"
            variant="outline"
            size="xs"
            aria-label={`Add header to response ${statusCode}`}
            onClick={() => addResponseHeader(path, method, statusCode)}
          >
            <Plus className="size-3" />
            Header
          </Button>
        </div>

        {headers.length > 0 && (
          <div className="space-y-2">
            {headers.map(([headerName, headerObj]) =>
              typeof headerObj.$ref === 'string' ? (
                <div
                  key={headerName}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-border/80 bg-surface-lowest p-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-mono text-xs font-semibold text-foreground">
                      {headerName}
                    </p>
                    <p className="truncate font-mono text-[11px] text-muted-foreground">
                      $ref: {headerObj.$ref}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Remove header ${headerName}`}
                    className="shrink-0 text-muted-foreground hover:bg-destructive-container hover:text-on-destructive-container"
                    onClick={() => removeResponseHeader(path, method, statusCode, headerName)}
                  >
                    <Trash2 className="size-3" />
                  </Button>
                </div>
              ) : (
                <div
                  key={headerName}
                  className="rounded-2xl border border-border/80 bg-surface-lowest p-2.5 shadow-2xs"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <CommitInput
                      value={headerName}
                      ariaLabel={`Header name ${headerName}`}
                      className="min-w-28 flex-1"
                      inputClassName="h-7 font-mono text-xs"
                      onCommit={(next) =>
                        renameResponseHeader(path, method, statusCode, headerName, next)
                      }
                    />
                    <select
                      aria-label={`Header type for ${headerName}`}
                      value={getSchemaPrimaryType(headerObj.schema)}
                      onChange={(e) =>
                        updateResponseHeader(path, method, statusCode, headerName, {
                          schemaType: e.target.value as FieldType,
                        })
                      }
                      className="h-7 rounded-full border border-input bg-surface-low px-2.5 text-xs text-foreground outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring/35"
                    >
                      {FIELD_TYPES.filter((t) => t !== 'object' && t !== 'array').map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                    <label className="flex cursor-pointer items-center gap-1 rounded-full bg-surface-low px-2 py-1 text-[11px] font-medium text-muted-foreground select-none">
                      <input
                        type="checkbox"
                        aria-label={`Header ${headerName} required`}
                        checked={Boolean(headerObj.required)}
                        onChange={(e) =>
                          updateResponseHeader(path, method, statusCode, headerName, {
                            required: e.target.checked,
                          })
                        }
                        className="size-3.5 accent-primary"
                      />
                      Req
                    </label>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Remove header ${headerName}`}
                      className="text-muted-foreground hover:bg-destructive-container hover:text-on-destructive-container"
                      onClick={() => removeResponseHeader(path, method, statusCode, headerName)}
                    >
                      <Trash2 className="size-3" />
                    </Button>
                  </div>
                  <Input
                    aria-label={`Header ${headerName} description`}
                    value={typeof headerObj.description === 'string' ? headerObj.description : ''}
                    placeholder="Description (optional)"
                    className="mt-2 h-7 text-xs"
                    onChange={(e) =>
                      updateResponseHeader(path, method, statusCode, headerName, {
                        description: e.target.value,
                      })
                    }
                    onBlur={flushTypingBatch}
                  />
                </div>
              ),
            )}
          </div>
        )}
      </div>

      {/* Response Body */}
      <div className="space-y-2 border-t border-border/65 pt-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-expressive text-[11px] font-bold text-muted-foreground">Body</span>
          {hasContent && (
            <div className="flex items-center gap-1.5">
              <CommitInput
                value={mediaType}
                ariaLabel={`Response ${statusCode} media type`}
                placeholder={DEFAULT_MEDIA_TYPE}
                className="w-40"
                inputClassName="h-6.5 font-mono text-[11px]"
                onCommit={(next) =>
                  renameResponseMediaType(path, method, statusCode, mediaType, next)
                }
              />
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="text-muted-foreground hover:bg-destructive-container hover:text-on-destructive-container"
                onClick={() => removeResponseBody(path, method, statusCode)}
              >
                <Trash2 className="size-3" />
                Clear
              </Button>
            </div>
          )}
        </div>

        <SchemaEditor
          owner={{ kind: 'response', path, method, statusCode, mediaType }}
          isDraggingTemplate={isDraggingTemplate}
          allowRootRef
          dropZoneLabel={`Response ${statusCode} body schema drop zone`}
        />
      </div>
    </article>
  )
}

export function ResponsesColumn({
  path,
  method,
  isDraggingTemplate,
}: {
  path: string
  method: HttpMethod | null
  isDraggingTemplate: boolean
}) {
  const rawPathItem = useDraftStore((s) => s.doc.paths[path])
  const pathItem = isPlainRecord(rawPathItem) ? rawPathItem : undefined
  const rawOp = method ? pathItem?.[method] : undefined
  const op = isPlainRecord(rawOp) ? rawOp : undefined
  const addResponse = useDraftStore((s) => s.addResponse)

  if (!method || !op) {
    return (
      <section
        aria-label="Responses column"
        className="flex min-h-0 flex-col overflow-hidden rounded-[28px] border border-border/80 bg-surface-lowest shadow-xs"
      >
        <header className="flex min-h-12 shrink-0 items-center justify-between gap-2 border-b border-border/70 bg-surface-low/80 px-3.5 py-2">
          <div className="flex items-center gap-2">
            <ShapeBadge shape="gem" tone="sleeve" size="md" interactive>
              <Sparkles className="size-3.5" aria-hidden="true" />
            </ShapeBadge>
            <h2 className="font-expressive text-xs font-bold tracking-wide text-foreground uppercase">
              Responses
            </h2>
          </div>
        </header>
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-xs text-muted-foreground">
          <ShapeBadge shape="gem" tone="sleeve" size="lg">
            <Sparkles className="size-4" />
          </ShapeBadge>
          <p>Select or add an HTTP method to define its responses.</p>
        </div>
      </section>
    )
  }

  const responseEntries = isPlainRecord(op.responses)
    ? Object.entries(op.responses).filter(
        (entry): entry is [string, ResponseObject] =>
          !entry[0].startsWith('x-') && isPlainRecord(entry[1]),
      )
    : []
  const existingCodes = new Set(responseEntries.map(([code]) => code))

  return (
    <section
      aria-label="Responses column"
      className="flex min-h-0 flex-col overflow-hidden rounded-[28px] border border-border/80 bg-surface-lowest shadow-xs"
    >
      <header className="flex min-h-12 shrink-0 items-center justify-between gap-2 border-b border-border/70 bg-surface-low/80 px-3.5 py-2">
        <div className="flex items-center gap-2">
          <ShapeBadge shape="gem" tone="sleeve" size="md" interactive>
            <Sparkles className="size-3.5" aria-hidden="true" />
          </ShapeBadge>
          <h2 className="font-expressive text-xs font-bold tracking-wide text-foreground uppercase">
            Responses
          </h2>
          <MethodBadge method={method} compact />
          <ShapeBadge shape="clover8" tone="sleeve" size="sm">
            {responseEntries.length}
          </ShapeBadge>
        </div>
        <Button
          type="button"
          variant="tonal"
          size="xs"
          aria-label="Add response"
          onClick={() => addResponse(path, method)}
        >
          <Plus className="size-3" />
          Add
        </Button>
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
        <div className="flex flex-wrap items-center gap-1.5 rounded-[20px] border border-border/60 bg-surface-low/60 px-3 py-2">
          <span className="font-expressive mr-0.5 text-[11px] font-bold text-muted-foreground">
            Quick add:
          </span>
          {QUICK_STATUS_CODES.map((code) => (
            <Button
              key={code}
              type="button"
              variant="outline"
              size="xs"
              disabled={existingCodes.has(code)}
              aria-label={`Add ${code} response`}
              className={cn('font-mono', quickStatusHoverTone(code))}
              onClick={() => addResponse(path, method, code)}
            >
              +{code}
            </Button>
          ))}
        </div>

        {responseEntries.length === 0 ? (
          <div className="flex flex-col items-center gap-1.5 rounded-[20px] border border-dashed border-sleeve/55 bg-surface-low/60 p-4 text-center text-xs text-muted-foreground">
            <ShapeBadge shape="sunny" tone="sleeve" size="sm">
              <Sparkles className="size-3" />
            </ShapeBadge>
            <p>No responses yet. Add a status code above.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {responseEntries.map(([statusCode, response]) => (
              <ResponseCard
                key={statusCode}
                path={path}
                method={method}
                statusCode={statusCode}
                response={response}
                isDraggingTemplate={isDraggingTemplate}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
