import YAML from 'yaml'
import {
  isPlainRecord,
  parseSchemaRef,
  schemaRef,
  type SchemaObject,
} from './openapi'

export type ParseSchemaYamlResult =
  | { ok: true; empty: true }
  | {
      ok: true
      empty: false
      schema: SchemaObject
      example: unknown
      hasExample: boolean
    }
  | { ok: false; error: string }

interface InferredNode {
  schema: SchemaObject
  example: unknown
  hasExample: boolean
}

const STRUCTURAL_SCHEMA_KEYS = new Set([
  '$ref',
  'type',
  'format',
  'properties',
  'required',
  'items',
  'examples',
])

function isExplicitRefString(value: string): boolean {
  return (
    value.startsWith('#/') ||
    value.startsWith('http://') ||
    value.startsWith('https://') ||
    value.startsWith('./') ||
    value.startsWith('../')
  )
}

export function normalizeYamlRef(raw: string): string {
  const trimmed = raw.trim()
  if (isExplicitRefString(trimmed)) {
    return trimmed
  }
  return schemaRef(trimmed)
}

export function formatYamlRef(ref: string): string {
  const localName = parseSchemaRef(ref)
  if (localName !== null && localName.length > 0 && !isExplicitRefString(localName)) {
    return localName
  }
  return ref
}

export function preserveSchemaMetadata(
  prevSchema: SchemaObject | undefined,
  nextType?: string,
): Record<string, unknown> {
  if (!prevSchema) return {}
  const kept: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(prevSchema)) {
    if (!STRUCTURAL_SCHEMA_KEYS.has(key)) {
      kept[key] = value
    }
  }
  if (
    prevSchema.format !== undefined &&
    nextType !== undefined &&
    prevSchema.type === nextType
  ) {
    kept.format = prevSchema.format
  }
  return kept
}

function isYamlRefObject(value: unknown): value is { $ref: string } {
  if (!isPlainRecord(value)) return false
  const keys = Object.keys(value)
  return (
    keys.length === 1 &&
    keys[0] === '$ref' &&
    typeof value.$ref === 'string' &&
    value.$ref.trim().length > 0
  )
}

function schemaTypesList(schema: SchemaObject): string[] | null {
  if (schema.$ref || schema.properties || schema.items) return null
  if (typeof schema.type === 'string') return [schema.type]
  if (Array.isArray(schema.type)) {
    return schema.type.filter((entry): entry is string => typeof entry === 'string')
  }
  return null
}

function mergeSchemas(a: SchemaObject, b: SchemaObject): SchemaObject {
  if (a.$ref && b.$ref && a.$ref === b.$ref) {
    return a
  }

  if (a.type === 'object' && b.type === 'object' && !a.$ref && !b.$ref) {
    const properties: Record<string, SchemaObject> = { ...(a.properties ?? {}) }
    for (const [key, bProp] of Object.entries(b.properties ?? {})) {
      properties[key] = Object.prototype.hasOwnProperty.call(properties, key)
        ? mergeSchemas(properties[key], bProp)
        : bProp
    }
    const merged: SchemaObject = {
      ...a,
      type: 'object',
      properties,
    }
    if (Array.isArray(a.required) || Array.isArray(b.required)) {
      const req = Array.from(new Set([...(a.required ?? []), ...(b.required ?? [])])).filter((k) =>
        Object.prototype.hasOwnProperty.call(properties, k),
      )
      if (req.length > 0) {
        merged.required = req
      } else {
        delete merged.required
      }
    }
    return merged
  }

  const typesA = schemaTypesList(a)
  const typesB = schemaTypesList(b)
  if (typesA && typesB) {
    const combined = Array.from(new Set([...typesA, ...typesB]))
    if (combined.includes('integer') && combined.includes('number')) {
      const idx = combined.indexOf('integer')
      combined.splice(idx, 1)
    }
    return {
      ...a,
      type: combined.length === 1 ? combined[0] : combined,
    }
  }

  return a
}

function inferFromValue(
  value: unknown,
  prevSchema: SchemaObject | undefined,
  ancestors: Set<object>,
): InferredNode {
  if (value === null || value === undefined) {
    return {
      schema: {
        ...preserveSchemaMetadata(prevSchema, 'null'),
        type: 'null',
      },
      example: null,
      hasExample: true,
    }
  }

  if (typeof value === 'boolean') {
    return {
      schema: {
        ...preserveSchemaMetadata(prevSchema, 'boolean'),
        type: 'boolean',
      },
      example: value,
      hasExample: true,
    }
  }

  if (typeof value === 'number') {
    const type = Number.isInteger(value) ? 'integer' : 'number'
    return {
      schema: {
        ...preserveSchemaMetadata(prevSchema, type),
        type,
      },
      example: Number.isFinite(value) ? value : 0,
      hasExample: true,
    }
  }

  if (typeof value === 'string') {
    return {
      schema: {
        ...preserveSchemaMetadata(prevSchema, 'string'),
        type: 'string',
      },
      example: value,
      hasExample: true,
    }
  }

  if (typeof value === 'object') {
    if (ancestors.has(value)) {
      return {
        schema: Array.isArray(value)
          ? { type: 'array', items: {} }
          : { type: 'object', properties: {} },
        example: undefined,
        hasExample: false,
      }
    }

    if (isYamlRefObject(value)) {
      return {
        schema: {
          ...preserveSchemaMetadata(prevSchema),
          $ref: normalizeYamlRef(value.$ref),
        },
        example: undefined,
        hasExample: false,
      }
    }

    ancestors.add(value)
    try {
      if (Array.isArray(value)) {
        if (value.length === 0) {
          return {
            schema: {
              ...preserveSchemaMetadata(prevSchema, 'array'),
              type: 'array',
              items: {},
            },
            example: [],
            hasExample: true,
          }
        }

        const inferredItems = value.map((item) =>
          inferFromValue(item, prevSchema?.items, ancestors),
        )
        const itemSchema = inferredItems.map((entry) => entry.schema).reduce(mergeSchemas)
        const exampleItems = inferredItems
          .filter((entry) => entry.hasExample)
          .map((entry) => entry.example)

        return {
          schema: {
            ...preserveSchemaMetadata(prevSchema, 'array'),
            type: 'array',
            items: itemSchema,
          },
          example: exampleItems,
          hasExample: exampleItems.length > 0,
        }
      }

      if (isPlainRecord(value)) {
        const entries = Object.entries(value)
        const properties: Record<string, SchemaObject> = {}
        const exampleObj: Record<string, unknown> = {}
        let hasAnyConcreteProp = false

        for (const [key, propVal] of entries) {
          const prevProp = prevSchema?.properties?.[key]
          const child = inferFromValue(propVal, prevProp, ancestors)
          properties[key] = child.schema
          if (child.hasExample) {
            exampleObj[key] = child.example
            hasAnyConcreteProp = true
          }
        }

        const schema: SchemaObject = {
          ...preserveSchemaMetadata(prevSchema, 'object'),
          type: 'object',
          properties,
        }

        if (Array.isArray(prevSchema?.required)) {
          const keptRequired = prevSchema.required.filter((name) =>
            Object.prototype.hasOwnProperty.call(properties, name),
          )
          if (keptRequired.length > 0) {
            schema.required = keptRequired
          }
        }

        const hasExample = entries.length === 0 || hasAnyConcreteProp
        return {
          schema,
          example: hasExample ? exampleObj : undefined,
          hasExample,
        }
      }
    } finally {
      ancestors.delete(value)
    }
  }

  return {
    schema: {
      ...preserveSchemaMetadata(prevSchema, 'string'),
      type: 'string',
    },
    example: String(value),
    hasExample: true,
  }
}

export function parseSchemaYaml(
  yamlText: string,
  previousSchema?: SchemaObject,
): ParseSchemaYamlResult {
  if (yamlText.trim().length === 0) {
    return { ok: true, empty: true }
  }

  let doc: YAML.Document.Parsed
  try {
    doc = YAML.parseDocument(yamlText)
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    }
  }

  if (doc.errors.length > 0) {
    const firstLine = doc.errors[0].message.split('\n')[0]?.trim()
    return {
      ok: false,
      error: firstLine || 'Invalid YAML syntax',
    }
  }

  if (doc.contents === null) {
    return { ok: true, empty: true }
  }

  let parsed: unknown
  try {
    parsed = doc.toJS()
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    }
  }

  const inferred = inferFromValue(parsed, previousSchema, new Set<object>())
  return {
    ok: true,
    empty: false,
    schema: inferred.schema,
    example: inferred.example,
    hasExample: inferred.hasExample,
  }
}

function resolveDisplayType(schema: SchemaObject): string | undefined {
  if (!isPlainRecord(schema)) return undefined
  if (typeof schema.type === 'string') return schema.type
  if (Array.isArray(schema.type)) {
    const nonNull = schema.type.find((entry) => entry !== 'null')
    if (typeof nonNull === 'string') return nonNull
    if (schema.type.includes('null')) return 'null'
  }
  if (isPlainRecord(schema.properties)) return 'object'
  if (isPlainRecord(schema.items)) return 'array'
  return undefined
}

function buildYamlValue(
  schema: SchemaObject,
  example: unknown,
  ancestors: Set<SchemaObject>,
): unknown {
  if (!isPlainRecord(schema)) {
    return example !== undefined ? example : ''
  }
  if (ancestors.has(schema)) {
    return {}
  }

  if (typeof schema.$ref === 'string') {
    return { $ref: formatYamlRef(schema.$ref) }
  }

  ancestors.add(schema)
  try {
    const kind = resolveDisplayType(schema)

    if (kind === 'object') {
      const result: Record<string, unknown> = {}
      const exampleObj = isPlainRecord(example) ? example : undefined
      const props = isPlainRecord(schema.properties) ? Object.entries(schema.properties) : []
      for (const [propName, propSchema] of props) {
        result[propName] = buildYamlValue(propSchema, exampleObj?.[propName], ancestors)
      }
      return result
    }

    if (kind === 'array') {
      const itemSchema = isPlainRecord(schema.items) ? schema.items : undefined
      if (itemSchema && typeof itemSchema.$ref === 'string') {
        return [buildYamlValue(itemSchema, undefined, ancestors)]
      }
      if (Array.isArray(example)) {
        if (example.length === 0) return []
        if (itemSchema && Object.keys(itemSchema).length > 0) {
          return example.map((item) => buildYamlValue(itemSchema, item, ancestors))
        }
        return example
      }
      if (itemSchema && Object.keys(itemSchema).length > 0) {
        return [buildYamlValue(itemSchema, undefined, ancestors)]
      }
      return []
    }

    if (kind === 'string') {
      return typeof example === 'string' ? example : ''
    }
    if (kind === 'integer') {
      return typeof example === 'number' && Number.isInteger(example) ? example : 0
    }
    if (kind === 'number') {
      return typeof example === 'number' && Number.isFinite(example) ? example : 0.5
    }
    if (kind === 'boolean') {
      return typeof example === 'boolean' ? example : false
    }
    if (kind === 'null') {
      return null
    }

    return example !== undefined ? example : ''
  } finally {
    ancestors.delete(schema)
  }
}

export function schemaToExampleYaml(
  schema: SchemaObject | undefined,
  example?: unknown,
): string {
  if (!isPlainRecord(schema)) return ''

  const propertyCount = isPlainRecord(schema.properties) ? Object.keys(schema.properties).length : 0
  const isEmptyDefaultObject =
    !schema.$ref &&
    resolveDisplayType(schema) === 'object' &&
    propertyCount === 0 &&
    example === undefined

  if (isEmptyDefaultObject) {
    return ''
  }

  const value = buildYamlValue(schema, example, new Set<SchemaObject>())
  return YAML.stringify(value, { indent: 2 }).trimEnd()
}

export function describeSchemaBrief(schema: SchemaObject | undefined): string {
  if (!isPlainRecord(schema)) return 'empty'
  if (schema.$ref) return '$ref'
  const kind = resolveDisplayType(schema)
  if (kind === 'object') {
    const count = isPlainRecord(schema.properties) ? Object.keys(schema.properties).length : 0
    return `${count} ${count === 1 ? 'field' : 'fields'}`
  }
  return kind ?? 'schema'
}

export function suggestRefFieldName(templateName: string): string {
  const parts = templateName
    .split(/[^a-zA-Z0-9]+/)
    .filter((part) => part.length > 0)

  if (parts.length === 0) return 'item'

  const combined = parts
    .map((part, index) =>
      index === 0
        ? part[0].toLowerCase() + part.slice(1)
        : part[0].toUpperCase() + part.slice(1),
    )
    .join('')

  if (!combined) return 'item'
  return /^[0-9]/.test(combined) ? `item${combined}` : combined
}

export interface TextSelectionEdit {
  text: string
  selectionStart: number
  selectionEnd: number
}

export function applyYamlTabIndent(
  text: string,
  selectionStart: number,
  selectionEnd: number,
  outdent = false,
): TextSelectionEdit {
  const start = Math.max(0, Math.min(selectionStart, text.length))
  const end = Math.max(start, Math.min(selectionEnd, text.length))

  if (!outdent) {
    const selected = text.slice(start, end)
    if (start === end || !selected.includes('\n')) {
      return {
        text: `${text.slice(0, start)}  ${text.slice(end)}`,
        selectionStart: start + 2,
        selectionEnd: start + 2,
      }
    }

    const lineStart = start === 0 ? 0 : text.lastIndexOf('\n', start - 1) + 1
    const effectiveEnd = end > start && text[end - 1] === '\n' ? end - 1 : end
    const lineEndIdx = text.indexOf('\n', effectiveEnd)
    const blockEnd = lineEndIdx === -1 ? text.length : lineEndIdx
    const lines = text.slice(lineStart, blockEnd).split('\n')
    const indented = lines.map((line) => `  ${line}`).join('\n')

    return {
      text: `${text.slice(0, lineStart)}${indented}${text.slice(blockEnd)}`,
      selectionStart: start + 2,
      selectionEnd: end + lines.length * 2,
    }
  }

  const lineStart = start === 0 ? 0 : text.lastIndexOf('\n', start - 1) + 1
  const effectiveEnd = end > start && text[end - 1] === '\n' ? end - 1 : end
  const lineEndIdx = text.indexOf('\n', effectiveEnd)
  const blockEnd = lineEndIdx === -1 ? text.length : lineEndIdx
  const lines = text.slice(lineStart, blockEnd).split('\n')

  let firstLineRemoved = 0
  let totalRemoved = 0
  const outdentedLines = lines.map((line, index) => {
    let remove = 0
    if (line.startsWith('  ')) {
      remove = 2
    } else if (line.startsWith(' ') || line.startsWith('\t')) {
      remove = 1
    }
    if (index === 0) firstLineRemoved = remove
    totalRemoved += remove
    return line.slice(remove)
  })

  const nextStart = Math.max(lineStart, start - firstLineRemoved)
  const lastLineOldStart = blockEnd - lines[lines.length - 1].length
  let nextEnd: number
  if (end >= lastLineOldStart && end <= blockEnd) {
    const lastLineNewStart =
      lineStart + outdentedLines.slice(0, -1).reduce((sum, line) => sum + line.length + 1, 0)
    const lastRemoved =
      lines[lines.length - 1].length - outdentedLines[outdentedLines.length - 1].length
    nextEnd = lastLineNewStart + Math.max(0, end - lastLineOldStart - lastRemoved)
  } else {
    nextEnd = Math.max(nextStart, end - totalRemoved)
  }

  return {
    text: `${text.slice(0, lineStart)}${outdentedLines.join('\n')}${text.slice(blockEnd)}`,
    selectionStart: nextStart,
    selectionEnd: Math.max(nextStart, nextEnd),
  }
}
