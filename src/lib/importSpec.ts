import YAML from 'yaml'
import {
  getPathKeys,
  getPathMethods,
  getTemplateEntries,
  isPlainRecord,
  type InfoObject,
  type OpenApiDocument,
  type PathItemObject,
} from './openapi'

export type ImportFormat = 'yaml' | 'json'

export interface ImportSummary {
  format: ImportFormat
  openapi: string
  title: string
  version: string
  pathCount: number
  operationCount: number
  templateCount: number
}

export type ParseImportResult =
  | {
      ok: true
      doc: OpenApiDocument
      summary: ImportSummary
      notices: string[]
    }
  | {
      ok: false
      error: string
    }

export const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024

const OPENAPI_3X_PATTERN = /^3\.\d+(?:\.\d+(?:[-+][0-9A-Za-z.-]+)?)?$/

function firstErrorLine(err: unknown, fallback: string): string {
  const message = err instanceof Error ? err.message : String(err)
  const line = message.split('\n')[0]?.trim()
  return line || fallback
}

function coerceStringField(value: unknown, fallback: string): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return fallback
}

function parseRawText(
  cleaned: string,
): { ok: true; value: unknown; format: ImportFormat } | { ok: false; error: string } {
  const trimmed = cleaned.trim()
  let jsonError: string | null = null

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return { ok: true, value: JSON.parse(trimmed), format: 'json' }
    } catch (err) {
      jsonError = firstErrorLine(err, 'Invalid JSON syntax.')
    }
  }

  let yamlDocs: YAML.Document.Parsed[]
  try {
    yamlDocs = YAML.parseAllDocuments(cleaned, { merge: true, logLevel: 'silent' })
  } catch (err) {
    return { ok: false, error: firstErrorLine(err, 'Invalid YAML syntax.') }
  }

  const nonEmptyDocs = yamlDocs.filter(
    (doc) => doc.contents !== null || doc.errors.length > 0,
  )
  if (nonEmptyDocs.length > 1) {
    return {
      ok: false,
      error: 'Multiple YAML documents found. Import a single OpenAPI specification.',
    }
  }

  const yamlDoc = nonEmptyDocs[0]
  if (!yamlDoc) {
    return { ok: true, value: null, format: 'yaml' }
  }

  if (yamlDoc.errors.length > 0) {
    const yamlError = yamlDoc.errors[0].message.split('\n')[0]?.trim()
    return {
      ok: false,
      error: yamlError || jsonError || 'Invalid YAML syntax.',
    }
  }

  if (yamlDoc.contents === null) {
    return { ok: true, value: null, format: 'yaml' }
  }

  let parsed: unknown
  try {
    parsed = yamlDoc.toJS()
  } catch (err) {
    return { ok: false, error: firstErrorLine(err, 'Could not parse YAML document.') }
  }

  // Round-trip through JSON to decouple YAML alias references and reject cyclic anchors safely
  try {
    const serialized = JSON.stringify(parsed)
    return {
      ok: true,
      value: serialized === undefined ? null : JSON.parse(serialized),
      format: 'yaml',
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    if (/circular|cyclic/i.test(message)) {
      return {
        ok: false,
        error: 'Specification contains circular YAML references that cannot be imported.',
      }
    }
    return { ok: false, error: firstErrorLine(err, 'Specification could not be converted to JSON.') }
  }
}

export function parseImportedSpec(rawText: string): ParseImportResult {
  const cleaned = rawText.replace(/^\uFEFF/, '')
  if (cleaned.trim().length === 0) {
    return {
      ok: false,
      error: 'Paste or choose an OpenAPI YAML or JSON file to import.',
    }
  }

  const parsed = parseRawText(cleaned)
  if (!parsed.ok) {
    return parsed
  }

  if (!isPlainRecord(parsed.value)) {
    return {
      ok: false,
      error: 'OpenAPI specification must be a YAML or JSON object.',
    }
  }

  const raw = parsed.value
  const hasSwaggerField =
    typeof raw.swagger === 'string' ||
    (typeof raw.swagger === 'number' && Number.isFinite(raw.swagger))

  if (hasSwaggerField && raw.openapi === undefined) {
    return {
      ok: false,
      error:
        'Swagger 2.0 is not supported. Convert the specification to OpenAPI 3.x (3.0 or 3.1) before importing.',
    }
  }

  const notices: string[] = []
  let openapiVersion: string

  if (raw.openapi !== undefined) {
    const candidate =
      typeof raw.openapi === 'string'
        ? raw.openapi.trim()
        : typeof raw.openapi === 'number' && Number.isFinite(raw.openapi)
          ? String(raw.openapi)
          : null

    if (candidate === null || !OPENAPI_3X_PATTERN.test(candidate)) {
      return {
        ok: false,
        error: `Unsupported OpenAPI version "${candidate ?? String(raw.openapi)}". Akyuu supports OpenAPI 3.x specifications.`,
      }
    }

    openapiVersion = candidate
    if (openapiVersion !== '3.1' && !openapiVersion.startsWith('3.1.')) {
      notices.push(
        `OpenAPI ${openapiVersion} will be imported as-is; Akyuu edits using OpenAPI 3.1 conventions.`,
      )
    }
  } else {
    const looksLikeOpenApi =
      isPlainRecord(raw.paths) ||
      isPlainRecord(raw.info) ||
      isPlainRecord(raw.components) ||
      isPlainRecord(raw.webhooks)

    if (!looksLikeOpenApi) {
      return {
        ok: false,
        error:
          'This does not look like an OpenAPI 3.x document (missing "openapi", "info", "paths", or "components").',
      }
    }

    openapiVersion = '3.1.0'
    notices.push('Missing "openapi" field; defaulted to OpenAPI 3.1.0.')
  }

  const rawInfo = isPlainRecord(raw.info) ? raw.info : {}
  const info: InfoObject = {
    ...rawInfo,
    title: coerceStringField(rawInfo.title, 'Untitled API'),
    version: coerceStringField(rawInfo.version, '0.1.0'),
  }

  let paths: Record<string, PathItemObject>
  if (isPlainRecord(raw.paths)) {
    paths = {}
    for (const [key, value] of Object.entries(raw.paths)) {
      // Empty YAML path entries (e.g. `/health:`) parse as null; turn them into editable path items
      if (!key.startsWith('x-') && value === null) {
        paths[key] = {}
      } else {
        paths[key] = value as PathItemObject
      }
    }
  } else {
    if (raw.paths !== undefined && raw.paths !== null) {
      notices.push('Invalid "paths" value was replaced with an empty paths object.')
    }
    paths = {}
  }

  const doc: OpenApiDocument = {
    ...raw,
    openapi: openapiVersion,
    info,
    paths,
  }

  const pathKeys = getPathKeys(doc.paths)
  let operationCount = 0
  for (const path of pathKeys) {
    operationCount += getPathMethods(doc.paths[path]).length
  }
  const templateCount = getTemplateEntries(doc).length

  return {
    ok: true,
    doc,
    summary: {
      format: parsed.format,
      openapi: doc.openapi,
      title: doc.info.title,
      version: doc.info.version,
      pathCount: pathKeys.length,
      operationCount,
      templateCount,
    },
    notices,
  }
}
