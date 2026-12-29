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

export const PRIMITIVE_FIELD_TYPES = ['string', 'number', 'integer', 'boolean'] as const

export const PARAMETER_LOCATIONS = ['path', 'query', 'header', 'cookie'] as const
export type ParameterLocation = (typeof PARAMETER_LOCATIONS)[number]

export const OPERATION_PARAMETER_LOCATIONS = ['query', 'header', 'cookie'] as const
export type OperationParameterLocation = (typeof OPERATION_PARAMETER_LOCATIONS)[number]

export const DEFAULT_MEDIA_TYPE = 'application/json'
export const SCHEMA_REF_PREFIX = '#/components/schemas/'
export const RESPONSE_REF_PREFIX = '#/components/responses/'
export const REQUEST_BODY_REF_PREFIX = '#/components/requestBodies/'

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
  responses?: Record<string, ResponseObject>
  requestBodies?: Record<string, RequestBodyObject>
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

export function parseComponentRef(ref: string | undefined, prefix: string): string | null {
  if (typeof ref !== 'string' || !ref.startsWith(prefix)) {
    return null
  }
  return unescapeJsonPointer(ref.slice(prefix.length))
}

export function parseSchemaRef(ref: string | undefined): string | null {
  return parseComponentRef(ref, SCHEMA_REF_PREFIX)
}

export interface ResolvedComponentEntry<T> {
  ref: string
  name: string | null
  target: T | undefined
  missing: boolean
  cyclic: boolean
  mediaType: string | null
  schema: SchemaObject | undefined
  example: unknown
  linkedSchemaName: string | null
  linkedSchema: SchemaObject | undefined
  linkedSchemaDangling: boolean
  linkedSchemaExample: unknown
}

export function extractSchemaExample(schema: SchemaObject | undefined): unknown {
  if (!isPlainRecord(schema)) return undefined
  if (Array.isArray(schema.examples) && schema.examples.length > 0) {
    return schema.examples[0]
  }
  return schema.example
}

function resolveComponentWithContent<T extends { $ref?: string; content?: Record<string, MediaTypeObject> }>(
  doc: Pick<OpenApiDocument, 'components'>,
  ref: string,
  section: 'responses' | 'requestBodies',
  prefix: string,
): ResolvedComponentEntry<T> {
  const initialName = parseComponentRef(ref, prefix)
  const empty: ResolvedComponentEntry<T> = {
    ref,
    name: initialName,
    target: undefined,
    missing: false,
    cyclic: false,
    mediaType: null,
    schema: undefined,
    example: undefined,
    linkedSchemaName: null,
    linkedSchema: undefined,
    linkedSchemaDangling: false,
    linkedSchemaExample: undefined,
  }

  if (initialName === null) {
    return empty
  }

  const rawMap = isPlainRecord(doc.components) ? doc.components[section] : undefined
  const map = isPlainRecord(rawMap) ? rawMap : undefined

  const visited = new Set<string>([initialName])
  let currentName = initialName
  let target: T | undefined

  while (true) {
    const rawEntry = map?.[currentName]
    if (!isPlainRecord(rawEntry)) {
      return { ...empty, missing: true }
    }
    const entry = rawEntry as T
    if (typeof entry.$ref === 'string') {
      const nextName = parseComponentRef(entry.$ref, prefix)
      if (nextName === null) {
        return empty
      }
      if (visited.has(nextName)) {
        return { ...empty, cyclic: true }
      }
      visited.add(nextName)
      currentName = nextName
      continue
    }
    target = entry
    break
  }

  const content = isPlainRecord(target.content) ? target.content : undefined
  const hasContent = Boolean(content && Object.keys(content).length > 0)
  const mediaType = hasContent ? getPrimaryMediaType(content) : null
  const mediaObj =
    mediaType && content && isPlainRecord(content[mediaType])
      ? (content[mediaType] as MediaTypeObject)
      : undefined
  const schema = isPlainRecord(mediaObj?.schema) ? (mediaObj.schema as SchemaObject) : undefined
  const example =
    mediaObj && mediaObj.example !== undefined ? mediaObj.example : extractSchemaExample(schema)

  const linkedSchemaName = parseSchemaRef(schema?.$ref)
  const rawLinkedSchema =
    linkedSchemaName !== null && isPlainRecord(doc.components?.schemas)
      ? doc.components.schemas[linkedSchemaName]
      : undefined
  const linkedSchema = isPlainRecord(rawLinkedSchema)
    ? (rawLinkedSchema as SchemaObject)
    : undefined
  const linkedSchemaDangling = linkedSchemaName !== null && !linkedSchema
  const linkedSchemaExample = extractSchemaExample(linkedSchema)

  return {
    ref,
    name: initialName,
    target,
    missing: false,
    cyclic: false,
    mediaType,
    schema,
    example,
    linkedSchemaName,
    linkedSchema,
    linkedSchemaDangling,
    linkedSchemaExample,
  }
}

export function resolveComponentResponse(
  doc: Pick<OpenApiDocument, 'components'>,
  ref: string,
): ResolvedComponentEntry<ResponseObject> {
  return resolveComponentWithContent<ResponseObject>(doc, ref, 'responses', RESPONSE_REF_PREFIX)
}

export function resolveComponentRequestBody(
  doc: Pick<OpenApiDocument, 'components'>,
  ref: string,
): ResolvedComponentEntry<RequestBodyObject> {
  return resolveComponentWithContent<RequestBodyObject>(
    doc,
    ref,
    'requestBodies',
    REQUEST_BODY_REF_PREFIX,
  )
}

export function isDanglingSchemaRef(
  doc: Pick<OpenApiDocument, 'components'>,
  schema: SchemaObject | undefined,
): boolean {
  if (!isPlainRecord(schema)) return false
  const name = parseSchemaRef(schema.$ref)
  if (name === null) {
    return false
  }
  return !isPlainRecord(doc.components?.schemas?.[name])
}

export function getPathKeys(paths: Record<string, unknown> | undefined): string[] {
  if (!isPlainRecord(paths)) return []
  return Object.keys(paths).filter((key) => !key.startsWith('x-') && isPlainRecord(paths[key]))
}

export function getTemplateEntries(
  doc: Pick<OpenApiDocument, 'components'>,
): Array<[string, SchemaObject]> {
  if (!isPlainRecord(doc.components) || !isPlainRecord(doc.components.schemas)) {
    return []
  }
  return Object.entries(doc.components.schemas).filter(
    (entry): entry is [string, SchemaObject] => isPlainRecord(entry[1]),
  )
}

export function getPathMethods(pathItem: PathItemObject | undefined): HttpMethod[] {
  if (!isPlainRecord(pathItem)) return []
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
  if (!isPlainRecord(content)) return DEFAULT_MEDIA_TYPE
  const keys = Object.keys(content)
  return keys[0] ?? DEFAULT_MEDIA_TYPE
}

export function getSchemaPrimaryType(schema: SchemaObject | undefined): FieldType {
  if (!isPlainRecord(schema)) return 'string'
  const rawType = Array.isArray(schema.type)
    ? schema.type.find((entry) => entry !== 'null')
    : schema.type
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
    const schema = doc.components?.schemas?.[owner.name]
    return isPlainRecord(schema) ? schema : undefined
  }
  const pathItem = doc.paths[owner.path]
  const op = isPlainRecord(pathItem) ? pathItem[owner.method] : undefined
  if (!isPlainRecord(op)) return undefined
  if (owner.kind === 'request') {
    const content = isPlainRecord(op.requestBody) ? op.requestBody.content : undefined
    const mediaObj = isPlainRecord(content) ? content[owner.mediaType] : undefined
    return isPlainRecord(mediaObj) && isPlainRecord(mediaObj.schema) ? mediaObj.schema : undefined
  }
  const response = isPlainRecord(op.responses) ? op.responses[owner.statusCode] : undefined
  const content = isPlainRecord(response) ? response.content : undefined
  const mediaObj = isPlainRecord(content) ? content[owner.mediaType] : undefined
  return isPlainRecord(mediaObj) && isPlainRecord(mediaObj.schema) ? mediaObj.schema : undefined
}

function extractMediaExample(mediaObj: MediaTypeObject | undefined): unknown {
  if (!isPlainRecord(mediaObj)) return undefined
  if (mediaObj.example !== undefined) return mediaObj.example
  if (isPlainRecord(mediaObj.examples)) {
    for (const entry of Object.values(mediaObj.examples)) {
      if (isPlainRecord(entry) && 'value' in entry && entry.value !== undefined) {
        return entry.value
      }
    }
  }
  return extractSchemaExample(mediaObj.schema)
}

export function getExampleAtOwner(doc: OpenApiDocument, owner: SchemaOwner): unknown {
  if (owner.kind === 'template') {
    return extractSchemaExample(doc.components?.schemas?.[owner.name])
  }
  const pathItem = doc.paths[owner.path]
  const op = isPlainRecord(pathItem) ? pathItem[owner.method] : undefined
  if (!isPlainRecord(op)) return undefined
  if (owner.kind === 'request') {
    const content = isPlainRecord(op.requestBody) ? op.requestBody.content : undefined
    return extractMediaExample(isPlainRecord(content) ? content[owner.mediaType] : undefined)
  }
  const response = isPlainRecord(op.responses) ? op.responses[owner.statusCode] : undefined
  const content = isPlainRecord(response) ? response.content : undefined
  return extractMediaExample(isPlainRecord(content) ? content[owner.mediaType] : undefined)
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

function walkSchemaTree(
  schema: SchemaObject | undefined,
  visit: (node: SchemaObject, fieldPath: string) => void,
  fieldPath = '',
  seen = new Set<SchemaObject>(),
) {
  if (!isPlainRecord(schema) || seen.has(schema)) return
  seen.add(schema)
  visit(schema, fieldPath)

  if (isPlainRecord(schema.items)) {
    walkSchemaTree(schema.items, visit, fieldPath ? `${fieldPath}[]` : 'items', seen)
  }
  if (isPlainRecord(schema.properties)) {
    for (const [propName, propSchema] of Object.entries(schema.properties)) {
      walkSchemaTree(propSchema, visit, fieldPath ? `${fieldPath}.${propName}` : propName, seen)
    }
  }
  if (isPlainRecord(schema.additionalProperties)) {
    walkSchemaTree(
      schema.additionalProperties as SchemaObject,
      visit,
      fieldPath ? `${fieldPath}.*` : '*',
      seen,
    )
  }
  for (const combinator of ['allOf', 'anyOf', 'oneOf'] as const) {
    const list = schema[combinator]
    if (Array.isArray(list)) {
      for (const item of list) {
        if (isPlainRecord(item)) {
          walkSchemaTree(item as SchemaObject, visit, fieldPath, seen)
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
  doc: Pick<OpenApiDocument, 'components'>,
  schema: SchemaObject | undefined,
): ReferencedTemplateInfo[] {
  const seenNames = new Set<string>()
  const results: ReferencedTemplateInfo[] = []

  walkSchemaTree(schema, (node) => {
    const localName = parseSchemaRef(node.$ref)
    if (localName !== null && !seenNames.has(localName)) {
      seenNames.add(localName)
      results.push({
        name: localName,
        dangling: !isPlainRecord(doc.components?.schemas?.[localName]),
      })
    }
  })

  return results
}

function forEachEditableSchema(
  doc: Pick<OpenApiDocument, 'paths' | 'components'>,
  visit: (schema: SchemaObject | undefined, owner: SchemaOwner) => void,
) {
  for (const path of getPathKeys(doc.paths)) {
    const pathItem = doc.paths[path]
    for (const method of getPathMethods(pathItem)) {
      const op = pathItem[method]
      if (!isPlainRecord(op)) continue

      if (isPlainRecord(op.requestBody) && isPlainRecord(op.requestBody.content)) {
        for (const [mediaType, mediaObj] of Object.entries(op.requestBody.content)) {
          if (!isPlainRecord(mediaObj)) continue
          visit(mediaObj.schema, { kind: 'request', path, method, mediaType })
        }
      }

      if (isPlainRecord(op.responses)) {
        for (const [statusCode, response] of Object.entries(op.responses)) {
          if (!isPlainRecord(response) || !isPlainRecord(response.content)) continue
          for (const [mediaType, mediaObj] of Object.entries(response.content)) {
            if (!isPlainRecord(mediaObj)) continue
            visit(mediaObj.schema, { kind: 'response', path, method, statusCode, mediaType })
          }
        }
      }
    }
  }

  for (const [name, schema] of getTemplateEntries(doc)) {
    visit(schema, { kind: 'template', name })
  }
}

export function countSchemaRefUsages(
  doc: Pick<OpenApiDocument, 'paths' | 'components'>,
): Map<string, number> {
  const counts = new Map<string, number>()

  forEachEditableSchema(doc, (schema) => {
    walkSchemaTree(schema, (node) => {
      const localName = parseSchemaRef(node.$ref)
      if (localName !== null) {
        counts.set(localName, (counts.get(localName) ?? 0) + 1)
      }
    })
  })

  return counts
}

export function findSchemaRefUsages(
  doc: Pick<OpenApiDocument, 'paths' | 'components'>,
  templateName: string,
): SchemaRefUsage[] {
  const targetRef = schemaRef(templateName)
  const usages: SchemaRefUsage[] = []

  forEachEditableSchema(doc, (schema, owner) => {
    walkSchemaTree(schema, (node, fieldPath) => {
      if (node.$ref === targetRef) {
        usages.push({ ...owner, field: fieldPath || undefined })
      }
    })
  })

  return usages
}

export function rewriteSchemaRefs(doc: OpenApiDocument, oldName: string, nextName: string) {
  const oldRef = schemaRef(oldName)
  const nextRef = schemaRef(nextName)
  const seen = new Set<object>()

  const walk = (value: unknown) => {
    if (typeof value !== 'object' || value === null || seen.has(value)) return
    seen.add(value)
    if (Array.isArray(value)) {
      for (const item of value) walk(item)
      return
    }
    const record = value as Record<string, unknown>
    if (record.$ref === oldRef) {
      record.$ref = nextRef
    }
    for (const [key, child] of Object.entries(record)) {
      if (key.startsWith('x-')) continue
      walk(child)
    }
  }

  walk(doc)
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
