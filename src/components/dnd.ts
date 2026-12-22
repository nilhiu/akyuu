import type { SchemaOwner } from '@/lib/openapi'

export const TEMPLATE_DRAG_TYPE = 'schema-template'

export interface TemplateDragData {
  kind: 'schema-template'
  templateName: string
  [key: string]: unknown
}

export type CanvasDropData =
  | {
      kind: 'schema-body'
      owner: SchemaOwner
      [key: string]: unknown
    }
  | {
      kind: 'schema-field'
      owner: SchemaOwner
      fieldName: string
      [key: string]: unknown
    }

export function isTemplateDragData(data: unknown): data is TemplateDragData {
  return (
    typeof data === 'object' &&
    data !== null &&
    (data as { kind?: unknown }).kind === 'schema-template' &&
    typeof (data as { templateName?: unknown }).templateName === 'string'
  )
}

export function isCanvasDropData(data: unknown): data is CanvasDropData {
  if (typeof data !== 'object' || data === null) return false
  const kind = (data as { kind?: unknown }).kind
  return kind === 'schema-body' || kind === 'schema-field'
}

export function ownerKey(owner: SchemaOwner): string {
  if (owner.kind === 'template') return `tpl:${owner.name}`
  if (owner.kind === 'request') return `req:${owner.path}:${owner.method}:${owner.mediaType}`
  return `res:${owner.path}:${owner.method}:${owner.statusCode}:${owner.mediaType}`
}
