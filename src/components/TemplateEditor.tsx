import { ArrowLeft, Boxes, Trash2 } from 'lucide-react'
import { CommitInput } from '@/components/CommitInput'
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
  const doc = useDraftStore((s) => s.doc)
  const selectedPath = useDraftStore((s) => s.selectedPath)
  const renameTemplate = useDraftStore((s) => s.renameTemplate)
  const updateTemplateDescription = useDraftStore((s) => s.updateTemplateDescription)
  const deleteTemplate = useDraftStore((s) => s.deleteTemplate)
  const selectPath = useDraftStore((s) => s.selectPath)
  const selectMethod = useDraftStore((s) => s.selectMethod)
  const selectTemplate = useDraftStore((s) => s.selectTemplate)
  const flushTypingBatch = useDraftStore((s) => s.flushTypingBatch)

  const schema = doc.components?.schemas?.[name]
  if (!isPlainRecord(schema)) return null

  const usages = findSchemaRefUsages(doc, name)
  const fallbackPath = selectedPath ?? getPathKeys(doc.paths)[0] ?? null

  return (
    <section aria-label={`Template editor for ${name}`} className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/20 px-4 py-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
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
          <Badge variant="outline" className="gap-1">
            <Boxes className="size-3" />
            Template
          </Badge>
          <CommitInput
            value={name}
            ariaLabel="Template name"
            className="w-60"
            inputClassName="h-8 font-mono text-sm font-semibold"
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

      <div className="flex-1 overflow-y-auto p-4">
        <div className="mx-auto max-w-3xl space-y-5">
          <div className="space-y-1.5">
            <p className="font-mono text-xs text-muted-foreground">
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
            <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              Schema (YAML or JSON example)
            </h2>
            <SchemaEditor
              owner={{ kind: 'template', name }}
              isDraggingTemplate={isDraggingTemplate}
              allowRootRef={false}
              dropZoneLabel={`Template ${name} schema`}
            />
          </div>

          <div className="space-y-2 border-t border-border pt-4">
            <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              Referenced by ({usages.length})
            </h2>
            {usages.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Not referenced yet. Switch to a path and drag this template from the sidebar onto a
                Request, Response, or YAML editor.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {usages.map((usage, idx) => {
                  if (usage.kind === 'template') {
                    return (
                      <Button
                        key={`tpl-${usage.name}-${idx}`}
                        type="button"
                        variant="outline"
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
