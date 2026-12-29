import { useMemo } from 'react'
import { AlertTriangle, Link2, Pencil } from 'lucide-react'
import { ExpandableYamlPreview } from '@/components/ExpandableYamlPreview'
import { ShapeBadge } from '@/components/ExpressiveShape'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  resolveComponentRequestBody,
  resolveComponentResponse,
  type RequestBodyObject,
  type ResolvedComponentEntry,
  type ResponseObject,
} from '@/lib/openapi'
import { schemaToExampleYaml } from '@/lib/schemaYaml'
import { useDraftStore } from '@/lib/store'

export function ComponentRefPreview({
  section,
  refValue,
  preservedNote,
}: {
  section: 'responses' | 'requestBodies'
  refValue: string
  preservedNote: string
}) {
  const components = useDraftStore((s) => s.doc.components)
  const selectTemplate = useDraftStore((s) => s.selectTemplate)

  const resolved = useMemo<ResolvedComponentEntry<ResponseObject | RequestBodyObject>>(
    () =>
      section === 'responses'
        ? resolveComponentResponse({ components }, refValue)
        : resolveComponentRequestBody({ components }, refValue),
    [components, section, refValue],
  )

  const previewYaml = useMemo(() => {
    if (resolved.linkedSchema) {
      return schemaToExampleYaml(resolved.linkedSchema, resolved.linkedSchemaExample)
    }
    if (resolved.schema || resolved.example !== undefined) {
      return schemaToExampleYaml(resolved.schema, resolved.example)
    }
    return ''
  }, [
    resolved.linkedSchema,
    resolved.linkedSchemaExample,
    resolved.schema,
    resolved.example,
  ])

  const description =
    typeof resolved.target?.description === 'string' && resolved.target.description.trim().length > 0
      ? resolved.target.description
      : null
  const isWarning = resolved.missing || resolved.cyclic
  const hasBody = Boolean(
    resolved.mediaType && (resolved.schema || resolved.example !== undefined),
  )

  return (
    <div className="space-y-2.5">
      <div className="flex items-start gap-2 rounded-2xl border border-tertiary/35 bg-tertiary-container/30 p-2.5">
        <ShapeBadge
          shape={isWarning ? 'softBurst' : 'clover8'}
          tone={isWarning ? 'sleeve' : 'tertiary'}
          size="sm"
        >
          {isWarning ? (
            <AlertTriangle className="size-3" aria-hidden="true" />
          ) : (
            <Link2 className="size-3" aria-hidden="true" />
          )}
        </ShapeBadge>
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="font-mono text-xs font-bold break-words text-foreground">
              {resolved.name ?? resolved.ref}
            </p>
            {resolved.target?.required === true && (
              <Badge variant="tertiary" className="text-[10px]">
                required
              </Badge>
            )}
          </div>
          <p className="font-mono text-[11px] break-all text-muted-foreground">
            $ref: {resolved.ref}
          </p>
          {description && <p className="pt-0.5 text-xs text-foreground/90">{description}</p>}
        </div>
      </div>

      {resolved.missing && (
        <p className="rounded-2xl border border-sleeve/50 bg-sleeve-container/60 px-2.5 py-1.5 text-[11px] text-on-sleeve-container">
          Component not found in <code className="font-mono">components.{section}</code>.
        </p>
      )}

      {resolved.cyclic && (
        <p className="rounded-2xl border border-sleeve/50 bg-sleeve-container/60 px-2.5 py-1.5 text-[11px] text-on-sleeve-container">
          Cyclic <code className="font-mono">$ref</code> chain detected in{' '}
          <code className="font-mono">components.{section}</code>.
        </p>
      )}

      {hasBody && (
        <div className="space-y-2 rounded-2xl border border-border/75 bg-surface-lowest/90 p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              {resolved.linkedSchemaName ? (
                <Badge
                  variant={resolved.linkedSchemaDangling ? 'sleeve' : 'tertiary'}
                  className="gap-1 font-mono text-[11px]"
                >
                  {resolved.linkedSchemaDangling ? (
                    <AlertTriangle className="size-3" aria-hidden="true" />
                  ) : (
                    <Link2 className="size-3" aria-hidden="true" />
                  )}
                  <span>
                    {resolved.linkedSchemaDangling
                      ? `Missing template: ${resolved.linkedSchemaName}`
                      : resolved.linkedSchemaName}
                  </span>
                </Badge>
              ) : (
                <span className="font-expressive text-[11px] font-bold text-muted-foreground">
                  Body
                </span>
              )}
              {resolved.mediaType && (
                <span className="rounded-full bg-surface-high px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
                  {resolved.mediaType}
                </span>
              )}
            </div>

            {resolved.linkedSchemaName && !resolved.linkedSchemaDangling && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => selectTemplate(resolved.linkedSchemaName!)}
              >
                <Pencil className="size-3" />
                Edit
              </Button>
            )}
          </div>

          {!resolved.linkedSchemaDangling && (
            <ExpandableYamlPreview
              yaml={previewYaml}
              emptyText="No fields defined on this schema yet."
            />
          )}
        </div>
      )}

      <p className="text-[11px] text-muted-foreground">{preservedNote}</p>
    </div>
  )
}
