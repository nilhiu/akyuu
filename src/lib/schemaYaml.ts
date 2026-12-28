import YAML, {
  Pair,
  Scalar,
  YAMLMap,
  YAMLSeq,
  isAlias,
  isMap,
  isNode,
  isPair,
  isScalar,
  isSeq,
  type Document,
} from 'yaml'
import {
  isPlainRecord,
  parseSchemaRef,
  schemaRef,
  type SchemaObject,
} from './openapi'

export const CANONICAL_OPTIONAL_TAG = '!opt'

const OPTIONAL_TAGS = new Set(['!opt', '!optional'])

export function isOptionalTag(tag: string | undefined | null): boolean {
  return typeof tag === 'string' && OPTIONAL_TAGS.has(tag.toLowerCase())
}

export interface YamlParseErrorLocation {
  line: number
  col: number
  pos: number
  endPos: number
}

export type ParseSchemaYamlResult =
  | { ok: true; empty: true }
  | {
      ok: true
      empty: false
      schema: SchemaObject
      example: unknown
      hasExample: boolean
    }
  | { ok: false; error: string; location?: YamlParseErrorLocation }

export interface SchemaFieldCounts {
  required: number
  optional: number
}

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

function resolveScalarValue(node: Scalar): unknown {
  // Unresolved custom tags (!opt / !optional) prevent YAML's core schema from
  // typing plain scalars; re-parse plain source so !opt 12 stays integer and
  // !opt "12" (quoted) stays string.
  if (isOptionalTag(node.tag) && node.type === Scalar.PLAIN) {
    const source = typeof node.source === 'string' ? node.source : String(node.value ?? '')
    if (source.trim().length === 0) {
      return null
    }
    const reparsed = YAML.parseDocument(source, { logLevel: 'silent' })
    if (reparsed.errors.length === 0) {
      const resolved = reparsed.toJS()
      if (
        resolved === null ||
        typeof resolved === 'string' ||
        typeof resolved === 'number' ||
        typeof resolved === 'boolean'
      ) {
        return resolved
      }
    }
  }
  return node.value
}

function extractPairKey(keyNode: unknown): string {
  if (isScalar(keyNode)) {
    if (keyNode.value === null || keyNode.value === undefined) return ''
    return String(keyNode.value)
  }
  if (keyNode === null || keyNode === undefined) return ''
  return String(keyNode)
}

function getNodeTag(node: unknown): string | undefined {
  return isNode(node) ? node.tag : undefined
}

function extractYamlRefFromMap(node: YAMLMap): string | null {
  if (node.items.length !== 1) return null
  const pair = node.items[0]
  if (!isPair(pair)) return null
  if (extractPairKey(pair.key) !== '$ref') return null
  if (!isScalar(pair.value)) return null
  const val = resolveScalarValue(pair.value)
  if (typeof val !== 'string' || val.trim().length === 0) return null
  return val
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
    const reqA = new Set(Array.isArray(a.required) ? a.required : [])
    const reqB = new Set(Array.isArray(b.required) ? b.required : [])
    const req = Object.keys(properties).filter((k) => reqA.has(k) && reqB.has(k))
    if (req.length > 0) {
      merged.required = req
    } else {
      delete merged.required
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

function inferFromPrimitive(
  value: unknown,
  prevSchema: SchemaObject | undefined,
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

  return {
    schema: {
      ...preserveSchemaMetadata(prevSchema, 'string'),
      type: 'string',
    },
    example: String(value),
    hasExample: true,
  }
}

function inferFromAstNode(
  node: unknown,
  prevSchema: SchemaObject | undefined,
  doc: Document.Parsed,
  ancestors: Set<object>,
): InferredNode {
  if (node === null || node === undefined) {
    return inferFromPrimitive(null, prevSchema)
  }

  if (isAlias(node)) {
    const resolved = node.resolve(doc)
    if (!resolved || (typeof resolved === 'object' && ancestors.has(resolved))) {
      return inferFromPrimitive(null, prevSchema)
    }
    return inferFromAstNode(resolved, prevSchema, doc, ancestors)
  }

  if (isScalar(node)) {
    return inferFromPrimitive(resolveScalarValue(node), prevSchema)
  }

  if (isSeq(node)) {
    if (ancestors.has(node)) {
      return {
        schema: { type: 'array', items: {} },
        example: undefined,
        hasExample: false,
      }
    }

    ancestors.add(node)
    try {
      if (node.items.length === 0) {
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

      const inferredItems = node.items.map((item) =>
        inferFromAstNode(item, prevSchema?.items, doc, ancestors),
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
    } finally {
      ancestors.delete(node)
    }
  }

  if (isMap(node)) {
    if (ancestors.has(node)) {
      return {
        schema: { type: 'object', properties: {} },
        example: undefined,
        hasExample: false,
      }
    }

    const refTarget = extractYamlRefFromMap(node)
    if (refTarget !== null) {
      return {
        schema: {
          ...preserveSchemaMetadata(prevSchema),
          $ref: normalizeYamlRef(refTarget),
        },
        example: undefined,
        hasExample: false,
      }
    }

    ancestors.add(node)
    try {
      const propEntries = new Map<
        string,
        {
          schema: SchemaObject
          optional: boolean
          example: unknown
          hasExample: boolean
        }
      >()

      for (const pair of node.items) {
        if (!isPair(pair)) continue
        const key = extractPairKey(pair.key)
        const optional =
          isOptionalTag(getNodeTag(pair.key)) || isOptionalTag(getNodeTag(pair.value))
        const prevProp = prevSchema?.properties?.[key]
        const child = inferFromAstNode(pair.value, prevProp, doc, ancestors)
        propEntries.set(key, {
          schema: child.schema,
          optional,
          example: child.example,
          hasExample: child.hasExample,
        })
      }

      const properties: Record<string, SchemaObject> = {}
      const required: string[] = []
      const exampleObj: Record<string, unknown> = {}
      let hasAnyConcreteProp = false

      for (const [key, entry] of propEntries) {
        properties[key] = entry.schema
        if (!entry.optional) {
          required.push(key)
        }
        if (entry.hasExample) {
          exampleObj[key] = entry.example
          hasAnyConcreteProp = true
        }
      }

      const schema: SchemaObject = {
        ...preserveSchemaMetadata(prevSchema, 'object'),
        type: 'object',
        properties,
      }

      if (required.length > 0) {
        schema.required = required
      }

      const hasExample = propEntries.size === 0 || hasAnyConcreteProp
      return {
        schema,
        example: hasExample ? exampleObj : undefined,
        hasExample,
      }
    } finally {
      ancestors.delete(node)
    }
  }

  return inferFromPrimitive(node, prevSchema)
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
    doc = YAML.parseDocument(yamlText, { logLevel: 'silent' })
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    }
  }

  if (doc.errors.length > 0) {
    const firstErr = doc.errors[0]
    const firstLine = firstErr.message.split('\n')[0]?.trim()
    const startLinePos = firstErr.linePos?.[0]
    const posStart = Array.isArray(firstErr.pos) ? firstErr.pos[0] : undefined
    const posEnd = Array.isArray(firstErr.pos) ? firstErr.pos[1] : posStart
    const location: YamlParseErrorLocation | undefined =
      startLinePos && typeof posStart === 'number'
        ? {
            line: startLinePos.line,
            col: startLinePos.col,
            pos: Math.max(0, Math.min(posStart, yamlText.length)),
            endPos: Math.max(0, Math.min(posEnd ?? posStart, yamlText.length)),
          }
        : undefined
    return {
      ok: false,
      error: firstLine || 'Invalid YAML syntax',
      ...(location ? { location } : {}),
    }
  }

  if (doc.contents === null) {
    return { ok: true, empty: true }
  }

  const inferred = inferFromAstNode(doc.contents, previousSchema, doc, new Set<object>())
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

function buildYamlAstNode(
  doc: YAML.Document,
  schema: SchemaObject,
  example: unknown,
  ancestors: Set<SchemaObject>,
  tag?: string,
) {
  if (!isPlainRecord(schema)) {
    const node = doc.createNode(example !== undefined ? example : '')
    if (tag && isNode(node)) node.tag = tag
    return node
  }
  if (ancestors.has(schema)) {
    const map = new YAMLMap()
    if (tag) map.tag = tag
    return map
  }

  if (typeof schema.$ref === 'string') {
    const refMap = new YAMLMap()
    if (tag) refMap.tag = tag
    refMap.add(new Pair(new Scalar('$ref'), new Scalar(formatYamlRef(schema.$ref))))
    return refMap
  }

  ancestors.add(schema)
  try {
    const kind = resolveDisplayType(schema)

    if (kind === 'object') {
      const map = new YAMLMap()
      if (tag) map.tag = tag
      const requiredSet = new Set(Array.isArray(schema.required) ? schema.required : [])
      const exampleObj = isPlainRecord(example) ? example : undefined
      const props = isPlainRecord(schema.properties) ? Object.entries(schema.properties) : []
      for (const [propName, propSchema] of props) {
        const propTag = requiredSet.has(propName) ? undefined : CANONICAL_OPTIONAL_TAG
        const valueNode = buildYamlAstNode(
          doc,
          propSchema,
          exampleObj?.[propName],
          ancestors,
          propTag,
        )
        map.add(new Pair(new Scalar(propName), valueNode))
      }
      return map
    }

    if (kind === 'array') {
      const seq = new YAMLSeq()
      if (tag) seq.tag = tag
      const itemSchema = isPlainRecord(schema.items) ? schema.items : undefined
      if (itemSchema && typeof itemSchema.$ref === 'string') {
        seq.add(buildYamlAstNode(doc, itemSchema, undefined, ancestors))
        return seq
      }
      if (Array.isArray(example)) {
        if (example.length === 0) return seq
        for (const item of example) {
          if (itemSchema && Object.keys(itemSchema).length > 0) {
            seq.add(buildYamlAstNode(doc, itemSchema, item, ancestors))
          } else {
            seq.add(doc.createNode(item))
          }
        }
        return seq
      }
      if (itemSchema && Object.keys(itemSchema).length > 0) {
        seq.add(buildYamlAstNode(doc, itemSchema, undefined, ancestors))
      }
      return seq
    }

    let scalar: ReturnType<YAML.Document['createNode']>
    if (kind === 'string') {
      scalar = new Scalar(typeof example === 'string' ? example : '')
    } else if (kind === 'integer') {
      scalar = new Scalar(
        typeof example === 'number' && Number.isInteger(example) ? example : 0,
      )
    } else if (kind === 'number') {
      scalar = new Scalar(
        typeof example === 'number' && Number.isFinite(example) ? example : 0.5,
      )
    } else if (kind === 'boolean') {
      scalar = new Scalar(typeof example === 'boolean' ? example : false)
    } else if (kind === 'null') {
      scalar = new Scalar(null)
    } else {
      scalar = doc.createNode(example !== undefined ? example : '')
    }

    if (tag && isNode(scalar)) {
      scalar.tag = tag
    }
    return scalar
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

  const doc = new YAML.Document()
  doc.contents = buildYamlAstNode(doc, schema, example, new Set<SchemaObject>())
  return doc.toString({ indent: 2, lineWidth: 0 }).trimEnd()
}

export function countSchemaFields(schema: SchemaObject | undefined): SchemaFieldCounts | null {
  if (!isPlainRecord(schema)) return null
  let required = 0
  let optional = 0
  const visited = new Set<SchemaObject>()

  const visit = (node: SchemaObject | undefined) => {
    if (!isPlainRecord(node) || node.$ref || visited.has(node)) return
    visited.add(node)
    const kind = resolveDisplayType(node)
    if (kind === 'object' && isPlainRecord(node.properties)) {
      const reqSet = new Set(Array.isArray(node.required) ? node.required : [])
      for (const [key, propSchema] of Object.entries(node.properties)) {
        if (reqSet.has(key)) {
          required += 1
        } else {
          optional += 1
        }
        visit(propSchema)
      }
      return
    }
    if (kind === 'array' && isPlainRecord(node.items)) {
      visit(node.items)
    }
  }

  visit(schema)
  if (required === 0 && optional === 0) return null
  return { required, optional }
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

function stripTrailingYamlComment(line: string): string {
  let quote: '"' | "'" | null = null
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]
    if (quote === '"') {
      if (ch === '\\') {
        i += 1
      } else if (ch === '"') {
        quote = null
      }
      continue
    }
    if (quote === "'") {
      if (ch === "'") {
        if (line[i + 1] === "'") {
          i += 1
        } else {
          quote = null
        }
      }
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      continue
    }
    if (ch === '#' && (i === 0 || line[i - 1] === ' ' || line[i - 1] === '\t')) {
      return line.slice(0, i)
    }
  }
  return line
}

function endsWithBlockOpener(trimmed: string): boolean {
  if (trimmed.length === 0) return false
  if (trimmed.endsWith('{') || trimmed.endsWith('[')) return true
  if (trimmed.endsWith(':')) return true
  return /:[ \t]+!opt(?:ional)?$/i.test(trimmed)
}

function looksLikeYamlMapping(trimmed: string): boolean {
  let quote: '"' | "'" | null = null
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i]
    if (quote === '"') {
      if (ch === '\\') {
        i += 1
      } else if (ch === '"') {
        quote = null
      }
      continue
    }
    if (quote === "'") {
      if (ch === "'") {
        if (trimmed[i + 1] === "'") {
          i += 1
        } else {
          quote = null
        }
      }
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      continue
    }
    if (ch === ':') {
      const next = trimmed[i + 1]
      if (next === undefined || next === ' ' || next === '\t') {
        return i > 0
      }
    }
  }
  return false
}

export function applyYamlEnterIndent(
  text: string,
  selectionStart: number,
  selectionEnd: number,
): TextSelectionEdit {
  const start = Math.max(0, Math.min(selectionStart, text.length))
  const end = Math.max(start, Math.min(selectionEnd, text.length))
  const lineStart = start === 0 ? 0 : text.lastIndexOf('\n', start - 1) + 1
  const beforeCaret = text.slice(lineStart, start)
  const baseIndent = beforeCaret.match(/^[ \t]*/)?.[0] ?? ''
  const withoutComment = stripTrailingYamlComment(beforeCaret).trimEnd()
  const content = withoutComment.slice(baseIndent.length)

  let nextIndent = baseIndent
  const listPrefixMatch = content.match(/^(-\s+)(.*)$/)
  if (listPrefixMatch) {
    const listIndent = `${baseIndent}${' '.repeat(listPrefixMatch[1].length)}`
    const listBody = listPrefixMatch[2].trimEnd()
    if (endsWithBlockOpener(listBody)) {
      nextIndent = `${listIndent}  `
    } else if (looksLikeYamlMapping(listBody)) {
      nextIndent = listIndent
    }
  } else if (endsWithBlockOpener(content)) {
    nextIndent = `${baseIndent}  `
  }

  const insertion = `\n${nextIndent}`
  const nextCaret = start + insertion.length
  return {
    text: `${text.slice(0, start)}${insertion}${text.slice(end)}`,
    selectionStart: nextCaret,
    selectionEnd: nextCaret,
  }
}

interface ParsedMappingLine {
  prefix: string
  keyTag: string
  key: string
  afterColon: string
  valueTagMatch: RegExpMatchArray | null
}

const MAPPING_LINE_PATTERN =
  /^([ \t]*(?:-[ \t]+)?)((?:!opt(?:ional)?[ \t]+)?)("(?:\\.|[^"\\])*"|'(?:''|[^'])*'|[^:#\n{}[\],"'][^:#\n]*?):(.*)$/i

function parseToggleableMappingLine(line: string): ParsedMappingLine | null {
  const match = line.match(MAPPING_LINE_PATTERN)
  if (!match) return null
  const [, prefix, keyTag, key, afterColon] = match
  if (afterColon.length > 0 && afterColon[0] !== ' ' && afterColon[0] !== '\t') {
    return null
  }
  const unquotedKey = key.trim().replace(/^["']|["']$/g, '')
  if (unquotedKey.length === 0 || unquotedKey === '$ref') {
    return null
  }
  const valueTagMatch = afterColon.match(/^([ \t]+)(!opt(?:ional)?)(?=[ \t]|$)/i)
  return {
    prefix,
    keyTag,
    key,
    afterColon,
    valueTagMatch,
  }
}

function toggleMappingLine(
  line: string,
  parsed: ParsedMappingLine,
  mode: 'add' | 'remove',
): { line: string; editPos: number; delta: number } {
  if (mode === 'remove') {
    let nextLine = line
    let editPos = parsed.prefix.length + parsed.keyTag.length + parsed.key.length + 1
    if (parsed.keyTag.length > 0) {
      editPos = parsed.prefix.length
      nextLine = `${parsed.prefix}${parsed.key}:${parsed.afterColon}`
    }
    const postColonStart = parsed.prefix.length + parsed.key.length + 1
    const afterColon = nextLine.slice(postColonStart)
    const valTagMatch = afterColon.match(/^([ \t]+)(!opt(?:ional)?)(?=[ \t]|$)/i)
    if (valTagMatch) {
      editPos = postColonStart
      const stripped = afterColon.slice(valTagMatch[0].length)
      const cleaned = stripped.trim().length === 0 ? '' : stripped
      nextLine = `${nextLine.slice(0, postColonStart)}${cleaned}`
    }
    return { line: nextLine, editPos, delta: nextLine.length - line.length }
  }

  // Already optional -> leave untouched when adding across mixed selections
  if (parsed.keyTag.length > 0 || parsed.valueTagMatch !== null) {
    return { line, editPos: line.length, delta: 0 }
  }

  const colonEnd = parsed.prefix.length + parsed.keyTag.length + parsed.key.length + 1
  const nextAfter =
    parsed.afterColon.trim().length === 0
      ? ` ${CANONICAL_OPTIONAL_TAG}`
      : ` ${CANONICAL_OPTIONAL_TAG}${parsed.afterColon}`
  const nextLine = `${line.slice(0, colonEnd)}${nextAfter}`
  return {
    line: nextLine,
    editPos: colonEnd,
    delta: nextLine.length - line.length,
  }
}

export function toggleYamlOptionalLines(
  text: string,
  selectionStart: number,
  selectionEnd: number,
): TextSelectionEdit {
  const start = Math.max(0, Math.min(selectionStart, text.length))
  const end = Math.max(start, Math.min(selectionEnd, text.length))

  const lineStart = start === 0 ? 0 : text.lastIndexOf('\n', start - 1) + 1
  const effectiveEnd = end > start && text[end - 1] === '\n' ? end - 1 : end
  const lineEndIdx = text.indexOf('\n', effectiveEnd)
  const blockEnd = lineEndIdx === -1 ? text.length : lineEndIdx

  const lines = text.slice(lineStart, blockEnd).split('\n')
  const parsedLines = lines.map((line) => parseToggleableMappingLine(line))
  const eligible = parsedLines.filter((item): item is ParsedMappingLine => item !== null)

  if (eligible.length === 0) {
    return { text, selectionStart: start, selectionEnd: end }
  }

  const allOptional = eligible.every(
    (item) => item.keyTag.length > 0 || item.valueTagMatch !== null,
  )
  const mode: 'add' | 'remove' = allOptional ? 'remove' : 'add'

  const transformed = lines.map((line, index) => {
    const parsed = parsedLines[index]
    if (!parsed) {
      return { line, editPos: line.length, delta: 0 }
    }
    return toggleMappingLine(line, parsed, mode)
  })

  const nextBlock = transformed.map((item) => item.line).join('\n')
  const nextText = `${text.slice(0, lineStart)}${nextBlock}${text.slice(blockEnd)}`

  const first = transformed[0]
  const startInFirstLine = start - lineStart
  const nextStart =
    startInFirstLine >= first.editPos
      ? Math.max(lineStart + first.editPos, start + first.delta)
      : start

  if (start === end) {
    return {
      text: nextText,
      selectionStart: nextStart,
      selectionEnd: nextStart,
    }
  }

  const totalDelta = nextBlock.length - (blockEnd - lineStart)
  const nextEnd = Math.max(nextStart, end + totalDelta)
  return {
    text: nextText,
    selectionStart: nextStart,
    selectionEnd: nextEnd,
  }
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
