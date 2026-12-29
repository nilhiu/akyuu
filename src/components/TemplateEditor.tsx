import { useMemo } from 'react'
import { ArrowLeft, Boxes, Trash2 } from 'lucide-react'
import { CommitInput } from '@/components/CommitInput'
import { ShapeBadge } from '@/components/ExpressiveShape'
import { MethodBadge } from '@/components/MethodBadge'
import { SchemaEditor } from '@/components/SchemaEditor'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { findSchemaRefUsages, getPathKeys, isPlainRecord } from '@/lib/openapi'
import { useDraftStore } from '@/lib/store'

export function TemplateEditor({
  name,
  isDraggingTemplate,
}: {
  name: string
  isDraggingTemplate: boolean
}) {
  const paths = useDraftStore((s) => s.doc.paths)
  const schemas = useDraftStore((s) => s.doc.components?.schemas)
  const selectedPath = useDraftStore((s) => s.selectedPath)
  const renameTemplate = useDraftStore((s) => s.renameTemplate)
  const updateTemplateDescription = useDraftStore((s) => s.updateTemplateDescription)
  const deleteTemplate = useDraftStore((s) => s.deleteTemplate)
  const selectPath = useDraftStore((s) => s.selectPath)
  const selectMethod = useDraftStore((s) => s.selectMethod)
  const selectTemplate = useDraftStore((s) => s.selectTemplate)
  const flushTypingBatch = useDraftStore((s) => s.flushTypingBatch)

  const rawSchema = schemas?.[name]
  const schema = isPlainRecord(rawSchema) ? rawSchema : undefined
  const usages = useMemo(
    () => (schema ? findSchemaRefUsages({ paths, components: { schemas } }, name) : []),
    [paths, schemas, name, schema],
  )
  const fallbackPath = selectedPath ?? getPathKeys(paths)[0] ?? null

  if (!schema) return null

  return (
    <section
      aria-label={`Template editor for ${name}`}
      className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[28px] border border-border/80 bg-surface-lowest shadow-xs"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 bg-surface-low/80 px-4 py-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          {fallbackPath && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => selectPath(fallbackPath)}
            >
              <ArrowLeft className="size-3.5" />
              Back to {fallbackPath}
            </Button>
          )}
          <ShapeBadge shape="flower" tone="tertiary" size="lg" interactive>
            <Boxes className="size-4" aria-hidden="true" />
          </ShapeBadge>
          <Badge variant="tertiary" className="gap-1">
            Template
          </Badge>
          <CommitInput
            value={name}
            ariaLabel="Template name"
            className="w-60"
            inputClassName="h-8 rounded-full bg-surface-lowest px-3.5 font-mono text-sm font-bold"
            onCommit={(next) => renameTemplate(name, next)}
          />
        </div>

        <Button
          type="button"
          variant="destructive"
          size="sm"
          aria-label={`Delete template ${name}`}
          onClick={() => deleteTemplate(name)}
        >
          <Trash2 className="size-3.5" />
          Delete template
        </Button>
      </header>

      <div className="flex-1 overflow-y-auto p-5">
        <div className="mx-auto max-w-3xl space-y-5">
          <div className="space-y-2 rounded-[22px] border border-tertiary/30 bg-tertiary-container/25 p-3.5">
            <p className="font-mono text-xs font-semibold text-on-tertiary-container">
              #/components/schemas/{name}
            </p>
            <Input
              aria-label="Template description"
              value={typeof schema.description === 'string' ? schema.description : ''}
              placeholder="Describe this reusable schema template (optional)"
              onChange={(e) => updateTemplateDescription(name, e.target.value)}
              onBlur={flushTypingBatch}
            />
          </div>

          <div className="space-y-2">
            <h2 className="font-expressive text-xs font-bold tracking-wide text-muted-foreground uppercase">
              Schema (YAML or JSON example)
            </h2>
            <SchemaEditor
              owner={{ kind: 'template', name }}
              isDraggingTemplate={isDraggingTemplate}
              allowRootRef={false}
              dropZoneLabel={`Template ${name} schema`}
            />
          </div>

          <div className="space-y-2.5 border-t border-border/70 pt-4">
            <h2 className="font-expressive text-xs font-bold tracking-wide text-muted-foreground uppercase">
              Referenced by ({usages.length})
            </h2>
            {usages.length === 0 ? (
              <p className="rounded-[20px] border border-dashed border-border bg-surface-low/60 p-4 text-xs text-muted-foreground">
                Not referenced yet. Switch to a path and drag this template from the sidebar onto a
                Request, Response, or YAML editor.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {usages.map((usage, idx) => {
                  if (usage.kind === 'template') {
                    return (
                      <Button
                        key={`tpl-${usage.name}-${idx}`}
                        type="button"
                        variant="tertiary"
                        size="xs"
                        onClick={() => selectTemplate(usage.name)}
                      >
                        Template {usage.name}
                        {usage.field ? `.${usage.field}` : ''}
                      </Button>
                    )
                  }
                  return (
                    <Button
                      key={`${usage.kind}-${usage.path}-${usage.method}-${idx}`}
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => {
                        selectPath(usage.path)
                        selectMethod(usage.method)
                      }}
                    >
                      <MethodBadge method={usage.method} compact />
                      <span className="font-mono">{usage.path}</span>
                      <span className="text-muted-foreground">
                        {usage.kind === 'request'
                          ? 'Request'
                          : `Response ${usage.statusCode}`}
                        {usage.field ? `.${usage.field}` : ''}
                      </span>
                    </Button>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
