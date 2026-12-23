export const HTTP_METHODS = [
  'get',
  'post',
  'put',
  'patch',
  'delete',
  'head',
  'options',
  'trace',
] as const

export type HttpMethod = (typeof HTTP_METHODS)[number]

export const FIELD_TYPES = [
  'string',
  'number',
  'integer',
  'boolean',
  'object',
  'array',
] as const

export type FieldType = (typeof FIELD_TYPES)[number]

export const PARAMETER_LOCATIONS = ['path', 'query', 'header', 'cookie'] as const
export type ParameterLocation = (typeof PARAMETER_LOCATIONS)[number]

export const OPERATION_PARAMETER_LOCATIONS = ['query', 'header', 'cookie'] as const
export type OperationParameterLocation = (typeof OPERATION_PARAMETER_LOCATIONS)[number]

export const DEFAULT_MEDIA_TYPE = 'application/json'
export const SCHEMA_REF_PREFIX = '#/components/schemas/'

export interface SchemaObject {
  $ref?: string
  type?: string | string[]
  format?: string
  description?: string
  properties?: Record<string, SchemaObject>
  required?: string[]
  items?: SchemaObject
  enum?: unknown[]
  example?: unknown
  examples?: unknown[]
  [key: string]: unknown
}

export interface ParameterObject {
  $ref?: string
  name: string
  in: ParameterLocation | string
  required?: boolean
  description?: string
  schema?: SchemaObject
  [key: string]: unknown
}

export interface HeaderObject {
  $ref?: string
  description?: string
  required?: boolean
  schema?: SchemaObject
  [key: string]: unknown
}

export interface MediaTypeObject {
  schema?: SchemaObject
  example?: unknown
  [key: string]: unknown
}

export interface RequestBodyObject {
  $ref?: string
  description?: string
  required?: boolean
  content?: Record<string, MediaTypeObject>
  [key: string]: unknown
}

export interface ResponseObject {
  $ref?: string
  description?: string
  headers?: Record<string, HeaderObject>
  content?: Record<string, MediaTypeObject>
  [key: string]: unknown
}

export interface OperationObject {
  summary?: string
  description?: string
  operationId?: string
  parameters?: ParameterObject[]
  requestBody?: RequestBodyObject
  responses?: Record<string, ResponseObject>
  [key: string]: unknown
}

export interface PathItemObject {
  summary?: string
  description?: string
  parameters?: ParameterObject[]
  get?: OperationObject
  post?: OperationObject
  put?: OperationObject
  patch?: OperationObject
  delete?: OperationObject
  head?: OperationObject
  options?: OperationObject
  trace?: OperationObject
  [key: string]: unknown
}

export interface ComponentsObject {
  schemas?: Record<string, SchemaObject>
  [key: string]: unknown
}

export interface InfoObject {
  title: string
  version: string
  description?: string
  [key: string]: unknown
}

export interface OpenApiDocument {
  openapi: string
  info: InfoObject
  paths: Record<string, PathItemObject>
  components?: ComponentsObject
  [key: string]: unknown
}

export type SchemaOwner =
  | { kind: 'request'; path: string; method: HttpMethod; mediaType: string }
  | {
      kind: 'response'
      path: string
      method: HttpMethod
      statusCode: string
      mediaType: string
    }
  | { kind: 'template'; name: string }

export type SchemaRefUsage =
  | { kind: 'request'; path: string; method: HttpMethod; mediaType: string; field?: string }
  | {
      kind: 'response'
      path: string
      method: HttpMethod
      statusCode: string
      mediaType: string
      field?: string
    }
  | { kind: 'template'; name: string; field?: string }

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function createEmptyDocument(): OpenApiDocument {
  return {
    openapi: '3.1.0',
    info: {
      title: 'Untitled API',
      version: '0.1.0',
    },
    paths: {},
    components: {
      schemas: {},
    },
  }
}

export function createStarterDocument(): OpenApiDocument {
  return {
    openapi: '3.1.0',
    info: {
      title: 'Untitled API',
      version: '0.1.0',
    },
    paths: {
      '/hello': {
        get: {
          summary: 'Say hello',
          responses: {
            '200': {
              description: 'OK',
            },
          },
        },
      },
    },
    components: {
      schemas: {},
    },
  }
}

export function escapeJsonPointer(segment: string): string {
  return segment.replace(/~/g, '~0').replace(/\//g, '~1')
}

export function unescapeJsonPointer(segment: string): string {
  return segment.replace(/~1/g, '/').replace(/~0/g, '~')
}

export function schemaRef(templateName: string): string {
  return `${SCHEMA_REF_PREFIX}${escapeJsonPointer(templateName)}`
}

export function parseSchemaRef(ref: string | undefined): string | null {
  if (typeof ref !== 'string' || !ref.startsWith(SCHEMA_REF_PREFIX)) {
    return null
  }
  return unescapeJsonPointer(ref.slice(SCHEMA_REF_PREFIX.length))
}

export function isDanglingSchemaRef(
  doc: OpenApiDocument,
  schema: SchemaObject | undefined,
): boolean {
  const name = parseSchemaRef(schema?.$ref)
  if (name === null) {
    return false
  }
  return !doc.components?.schemas?.[name]
}

export function getPathMethods(pathItem: PathItemObject | undefined): HttpMethod[] {
  if (!pathItem) return []
  return HTTP_METHODS.filter((method) => isPlainRecord(pathItem[method]))
}

export function extractPathParameterNames(path: string): string[] {
  const names: string[] = []
  const seen = new Set<string>()
  for (const match of path.matchAll(/\{([^{}/]+)\}/g)) {
    const name = match[1].trim()
    if (name.length > 0 && !seen.has(name)) {
      seen.add(name)
      names.push(name)
    }
  }
  return names
}

export function resolvePathParameters(
  path: string,
  pathItem: PathItemObject | undefined,
): ParameterObject[] {
  const names = extractPathParameterNames(path)
  if (names.length === 0) return []

  const existingByName = new Map<string, ParameterObject>()
  if (Array.isArray(pathItem?.parameters)) {
    for (const param of pathItem.parameters) {
      if (
        isPlainRecord(param) &&
        !param.$ref &&
        param.in === 'path' &&
        typeof param.name === 'string' &&
        !existingByName.has(param.name)
      ) {
        existingByName.set(param.name, param)
      }
    }
  }

  return names.map((name) => {
    const existing = existingByName.get(name)
    if (existing) {
      return existing
    }
    return {
      name,
      in: 'path',
      required: true,
      schema: { type: 'string' },
    }
  })
}

export function syncPathItemParameters(pathItem: PathItemObject, nextPath: string): void {
  const nextNames = extractPathParameterNames(nextPath)
  const existingParams = Array.isArray(pathItem.parameters) ? pathItem.parameters : []

  const existingPathParams: ParameterObject[] = []
  const otherParams: ParameterObject[] = []

  for (const param of existingParams) {
    if (isPlainRecord(param) && !param.$ref && param.in === 'path') {
      existingPathParams.push(param)
    } else {
      otherParams.push(param)
    }
  }

  const existingByName = new Map<string, ParameterObject>()
  for (const param of existingPathParams) {
    if (typeof param.name === 'string' && !existingByName.has(param.name)) {
      existingByName.set(param.name, param)
    }
  }

  const matchedOldNames = new Set<string>()
  const unmatchedNewNames: string[] = []
  for (const name of nextNames) {
    if (existingByName.has(name)) {
      matchedOldNames.add(name)
    } else {
      unmatchedNewNames.push(name)
    }
  }

  const unmatchedOldParams: ParameterObject[] = []
  for (const [name, param] of existingByName.entries()) {
    if (!matchedOldNames.has(name)) {
      unmatchedOldParams.push(param)
    }
  }

  // Carry over schema, description, and x-* metadata when parameters are renamed in place
  const renameMap = new Map<string, ParameterObject>()
  if (unmatchedNewNames.length > 0 && unmatchedNewNames.length === unmatchedOldParams.length) {
    for (let i = 0; i < unmatchedNewNames.length; i += 1) {
      renameMap.set(unmatchedNewNames[i], unmatchedOldParams[i])
    }
  }

  const syncedPathParams: ParameterObject[] = nextNames.map((name) => {
    const source = existingByName.get(name) ?? renameMap.get(name)
    if (source) {
      return {
        ...source,
        name,
        in: 'path',
        required: true,
        schema: isPlainRecord(source.schema) ? source.schema : { type: 'string' },
      }
    }
    return {
      name,
      in: 'path',
      required: true,
      schema: { type: 'string' },
    }
  })

  const merged = [...syncedPathParams, ...otherParams]
  if (merged.length === 0) {
    delete pathItem.parameters
  } else {
    pathItem.parameters = merged
  }
}

export function getPrimaryMediaType(
  content: Record<string, MediaTypeObject> | undefined,
): string {
  if (!content) return DEFAULT_MEDIA_TYPE
  const keys = Object.keys(content)
  return keys[0] ?? DEFAULT_MEDIA_TYPE
}

export function getSchemaPrimaryType(schema: SchemaObject | undefined): FieldType {
  const rawType = Array.isArray(schema?.type)
    ? schema.type.find((entry) => entry !== 'null')
    : schema?.type
  if (typeof rawType === 'string' && (FIELD_TYPES as readonly string[]).includes(rawType)) {
    return rawType as FieldType
  }
  return 'string'
}

export function getSchemaAtOwner(
  doc: OpenApiDocument,
  owner: SchemaOwner,
): SchemaObject | undefined {
  if (owner.kind === 'template') {
    return doc.components?.schemas?.[owner.name]
  }
  const op = doc.paths[owner.path]?.[owner.method]
  if (!op) return undefined
  if (owner.kind === 'request') {
    return op.requestBody?.content?.[owner.mediaType]?.schema
  }
  return op.responses?.[owner.statusCode]?.content?.[owner.mediaType]?.schema
}

export function getExampleAtOwner(doc: OpenApiDocument, owner: SchemaOwner): unknown {
  if (owner.kind === 'template') {
    const examples = doc.components?.schemas?.[owner.name]?.examples
    return Array.isArray(examples) ? examples[0] : undefined
  }
  const op = doc.paths[owner.path]?.[owner.method]
  if (!op) return undefined
  if (owner.kind === 'request') {
    return op.requestBody?.content?.[owner.mediaType]?.example
  }
  return op.responses?.[owner.statusCode]?.content?.[owner.mediaType]?.example
}

export function renameObjectKey<T>(
  record: Record<string, T>,
  oldKey: string,
  nextKey: string,
): Record<string, T> {
  const next: Record<string, T> = {}
  for (const [key, value] of Object.entries(record)) {
    next[key === oldKey ? nextKey : key] = value
  }
  return next
}

export function nextUniqueKey(record: Record<string, unknown> | undefined, base: string): string {
  if (!record || !Object.prototype.hasOwnProperty.call(record, base)) {
    return base
  }
  let suffix = 2
  while (Object.prototype.hasOwnProperty.call(record, `${base}${suffix}`)) {
    suffix += 1
  }
  return `${base}${suffix}`
}

export function nextUniquePath(paths: Record<string, unknown>, base = '/new-path'): string {
  if (!Object.prototype.hasOwnProperty.call(paths, base)) {
    return base
  }
  let suffix = 2
  while (Object.prototype.hasOwnProperty.call(paths, `${base}-${suffix}`)) {
    suffix += 1
  }
  return `${base}-${suffix}`
}

function collectSchemaMatches(
  schema: SchemaObject | undefined,
  targetRef: string,
  onMatch: (field?: string) => void,
  prefix = '',
  seen = new Set<SchemaObject>(),
) {
  if (!schema || !isPlainRecord(schema) || seen.has(schema)) return
  seen.add(schema)

  if (schema.$ref === targetRef) {
    onMatch(prefix || undefined)
  }
  if (schema.items && isPlainRecord(schema.items)) {
    collectSchemaMatches(
      schema.items,
      targetRef,
      onMatch,
      prefix ? `${prefix}[]` : 'items',
      seen,
    )
  }
  if (schema.properties && isPlainRecord(schema.properties)) {
    for (const [propName, propSchema] of Object.entries(schema.properties)) {
      collectSchemaMatches(
        propSchema,
        targetRef,
        onMatch,
        prefix ? `${prefix}.${propName}` : propName,
        seen,
      )
    }
  }
  if (isPlainRecord(schema.additionalProperties)) {
    collectSchemaMatches(
      schema.additionalProperties as SchemaObject,
      targetRef,
      onMatch,
      prefix ? `${prefix}.*` : '*',
      seen,
    )
  }
  for (const combinator of ['allOf', 'anyOf', 'oneOf'] as const) {
    const list = schema[combinator]
    if (Array.isArray(list)) {
      for (const item of list) {
        if (isPlainRecord(item)) {
          collectSchemaMatches(item as SchemaObject, targetRef, onMatch, prefix, seen)
        }
      }
    }
  }
}

export interface ReferencedTemplateInfo {
  name: string
  dangling: boolean
}

export function collectReferencedTemplates(
  doc: OpenApiDocument,
  schema: SchemaObject | undefined,
): ReferencedTemplateInfo[] {
  const seenNodes = new Set<SchemaObject>()
  const seenNames = new Set<string>()
  const results: ReferencedTemplateInfo[] = []

  const walk = (node: SchemaObject | undefined) => {
    if (!node || !isPlainRecord(node) || seenNodes.has(node)) return
    seenNodes.add(node)

    const localName = parseSchemaRef(node.$ref)
    if (localName !== null && !seenNames.has(localName)) {
      seenNames.add(localName)
      results.push({
        name: localName,
        dangling: !doc.components?.schemas?.[localName],
      })
    }

    if (node.items && isPlainRecord(node.items)) {
      walk(node.items)
    }
    if (node.properties && isPlainRecord(node.properties)) {
      for (const prop of Object.values(node.properties)) {
        walk(prop)
      }
    }
    if (isPlainRecord(node.additionalProperties)) {
      walk(node.additionalProperties as SchemaObject)
    }
    for (const combinator of ['allOf', 'anyOf', 'oneOf'] as const) {
      const list = node[combinator]
      if (Array.isArray(list)) {
        for (const item of list) {
          if (isPlainRecord(item)) {
            walk(item as SchemaObject)
          }
        }
      }
    }
  }

  walk(schema)
  return results
}

export function findSchemaRefUsages(doc: OpenApiDocument, templateName: string): SchemaRefUsage[] {
  const targetRef = schemaRef(templateName)
  const usages: SchemaRefUsage[] = []

  for (const [path, pathItem] of Object.entries(doc.paths)) {
    for (const method of getPathMethods(pathItem)) {
      const op = pathItem[method]
      if (!op) continue

      if (op.requestBody?.content) {
        for (const [mediaType, mediaObj] of Object.entries(op.requestBody.content)) {
          collectSchemaMatches(mediaObj.schema, targetRef, (field) => {
            usages.push({ kind: 'request', path, method, mediaType, field })
          })
        }
      }

      if (op.responses) {
        for (const [statusCode, response] of Object.entries(op.responses)) {
          if (!response.content) continue
          for (const [mediaType, mediaObj] of Object.entries(response.content)) {
            collectSchemaMatches(mediaObj.schema, targetRef, (field) => {
              usages.push({ kind: 'response', path, method, statusCode, mediaType, field })
            })
          }
        }
      }
    }
  }

  if (doc.components?.schemas) {
    for (const [name, schema] of Object.entries(doc.components.schemas)) {
      collectSchemaMatches(schema, targetRef, (field) => {
        usages.push({ kind: 'template', name, field })
      })
    }
  }

  return usages
}

function rewriteRefsInSchema(schema: SchemaObject | undefined, oldRef: string, nextRef: string) {
  if (!schema || !isPlainRecord(schema)) return
  if (schema.$ref === oldRef) {
    schema.$ref = nextRef
  }
  if (schema.items && isPlainRecord(schema.items)) {
    rewriteRefsInSchema(schema.items, oldRef, nextRef)
  }
  if (schema.properties && isPlainRecord(schema.properties)) {
    for (const prop of Object.values(schema.properties)) {
      rewriteRefsInSchema(prop, oldRef, nextRef)
    }
  }
  if (isPlainRecord(schema.additionalProperties)) {
    rewriteRefsInSchema(schema.additionalProperties as SchemaObject, oldRef, nextRef)
  }
  for (const combinator of ['allOf', 'anyOf', 'oneOf'] as const) {
    const list = schema[combinator]
    if (Array.isArray(list)) {
      for (const item of list) {
        if (isPlainRecord(item)) {
          rewriteRefsInSchema(item as SchemaObject, oldRef, nextRef)
        }
      }
    }
  }
}

export function rewriteSchemaRefs(doc: OpenApiDocument, oldName: string, nextName: string) {
  const oldRef = schemaRef(oldName)
  const nextRef = schemaRef(nextName)

  for (const pathItem of Object.values(doc.paths)) {
    if (!isPlainRecord(pathItem)) continue
    if (Array.isArray(pathItem.parameters)) {
      for (const param of pathItem.parameters) {
        rewriteRefsInSchema(param.schema, oldRef, nextRef)
      }
    }
    for (const method of getPathMethods(pathItem)) {
      const op = pathItem[method]
      if (!op) continue
      if (Array.isArray(op.parameters)) {
        for (const param of op.parameters) {
          rewriteRefsInSchema(param.schema, oldRef, nextRef)
        }
      }
      if (op.requestBody?.content) {
        for (const mediaObj of Object.values(op.requestBody.content)) {
          rewriteRefsInSchema(mediaObj.schema, oldRef, nextRef)
        }
      }
      if (op.responses) {
        for (const res of Object.values(op.responses)) {
          if (res.headers) {
            for (const header of Object.values(res.headers)) {
              rewriteRefsInSchema(header.schema, oldRef, nextRef)
            }
          }
          if (res.content) {
            for (const mediaObj of Object.values(res.content)) {
              rewriteRefsInSchema(mediaObj.schema, oldRef, nextRef)
            }
          }
        }
      }
    }
  }

  if (doc.components?.schemas) {
    for (const schema of Object.values(doc.components.schemas)) {
      rewriteRefsInSchema(schema, oldRef, nextRef)
    }
  }
}

export function preserveUnknownSchemaKeys(schema: SchemaObject | undefined): Record<string, unknown> {
  if (!schema) return {}
  const kept: Record<string, unknown> = {}
  const replacedKeys = new Set(['$ref', 'type', 'format', 'properties', 'required', 'items'])
  for (const [key, value] of Object.entries(schema)) {
    if (!replacedKeys.has(key)) {
      kept[key] = value
    }
  }
  return kept
}

export type NormalizeDocumentResult =
  | { ok: true; doc: OpenApiDocument }
  | { ok: false; reason: string }

export function normalizeLoadedDocument(raw: unknown): NormalizeDocumentResult {
  if (!isPlainRecord(raw)) {
    return { ok: false, reason: 'Saved draft must be a JSON object.' }
  }

  const rawInfo = isPlainRecord(raw.info) ? raw.info : {}
  const info: InfoObject = {
    ...rawInfo,
    title: typeof rawInfo.title === 'string' ? rawInfo.title : 'Untitled API',
    version: typeof rawInfo.version === 'string' ? rawInfo.version : '0.1.0',
  }

  const paths = isPlainRecord(raw.paths) ? (raw.paths as Record<string, PathItemObject>) : {}

  const doc: OpenApiDocument = {
    ...raw,
    openapi:
      typeof raw.openapi === 'string' && raw.openapi.trim().length > 0 ? raw.openapi : '3.1.0',
    info,
    paths,
  }

  if (isPlainRecord(raw.components)) {
    doc.components = raw.components as ComponentsObject
  }

  return { ok: true, doc }
}
