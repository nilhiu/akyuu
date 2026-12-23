import YAML from 'yaml'
import { isPlainRecord, type OpenApiDocument } from './openapi'

export type ExportFormat = 'yaml' | 'json'

export interface SerializedSpec {
  format: ExportFormat
  content: string
  filename: string
  mimeType: string
}

export function prepareExportDocument(doc: OpenApiDocument): OpenApiDocument {
  if (!isPlainRecord(doc.components)) {
    return doc
  }

  const rawComponents = doc.components
  const hasEmptySchemas =
    Object.prototype.hasOwnProperty.call(rawComponents, 'schemas') &&
    isPlainRecord(rawComponents.schemas) &&
    Object.keys(rawComponents.schemas).length === 0

  const remainingEntries = Object.entries(rawComponents).filter(
    ([key]) => !(hasEmptySchemas && key === 'schemas'),
  )

  if (!hasEmptySchemas && remainingEntries.length > 0) {
    return doc
  }

  const nextDoc: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(doc)) {
    if (key === 'components') {
      if (remainingEntries.length > 0) {
        nextDoc.components = Object.fromEntries(remainingEntries)
      }
      continue
    }
    nextDoc[key] = value
  }
  return nextDoc as OpenApiDocument
}

export function buildExportFilename(
  title: string | undefined,
  format: ExportFormat,
): string {
  const slug = (title ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
    .replace(/-+$/, '')

  return `${slug || 'openapi'}.${format}`
}

export function serializeSpec(
  doc: OpenApiDocument,
  format: ExportFormat,
): SerializedSpec {
  const prepared = prepareExportDocument(doc)
  const filename = buildExportFilename(doc.info?.title, format)

  if (format === 'json') {
    return {
      format,
      content: `${JSON.stringify(prepared, null, 2)}\n`,
      filename,
      mimeType: 'application/json;charset=utf-8',
    }
  }

  const rawYaml = YAML.stringify(prepared, {
    indent: 2,
    lineWidth: 0,
    aliasDuplicateObjects: false,
  })
  const content = rawYaml.endsWith('\n') ? rawYaml : `${rawYaml}\n`

  return {
    format,
    content,
    filename,
    mimeType: 'application/yaml;charset=utf-8',
  }
}

export function downloadSerializedSpec(spec: SerializedSpec): void {
  const blob = new Blob([spec.content], { type: spec.mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = spec.filename
  link.rel = 'noopener'
  document.body.append(link)
  try {
    link.click()
  } finally {
    link.remove()
    // Defer revoke briefly so slower browsers finish initiating the download from the blob URL
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
