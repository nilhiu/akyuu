import { expect, test } from '@playwright/test'
import { validate } from '@scalar/openapi-parser'
import YAML from 'yaml'
import { serializeSpec } from '../src/lib/exportSpec'
import { parseImportedSpec } from '../src/lib/importSpec'
import {
  createEmptyDocument,
  getExampleAtOwner,
  getPathKeys,
  getTemplateEntries,
  type OpenApiDocument,
} from '../src/lib/openapi'
import { STORAGE_KEY, type StorageLike } from '../src/lib/storage'
import { createDraftStore } from '../src/lib/store'

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & {
  data: Record<string, string>
} {
  const data = { ...initial }
  return {
    data,
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null
    },
    setItem(key, value) {
      data[key] = value
    },
    removeItem(key) {
      delete data[key]
    },
  }
}

test('imports OpenAPI 3.1 YAML and JSON specs verbatim, preserving unknown fields, x-* extensions, and export parity', async () => {
  const yamlInput = `\uFEFF# Archive API spec
openapi: 3.1.0
info:
  title: Archive API
  version: 2.1
  x-team: records
servers:
  - url: https://archive.example.com
tags:
  - name: Records
x-root-ext:
  keep: true
x-anchor: &shared_meta
  x-inherited: yes
paths:
  x-paths-ext: preserved
  /records/{id}:
    x-path-ext: keep-path
    parameters:
      - name: id
        in: path
        required: true
        schema:
          type: integer
    get:
      <<: *shared_meta
      summary: Fetch record
      tags:
        - Records
      responses:
        x-responses-ext: keep-responses
        200:
          description: OK
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Record'
              examples:
                sample:
                  value:
                    id: 7
                    title: Chronicle
        404:
          $ref: '#/components/responses/NotFound'
    post:
      summary: Create record
      requestBody:
        $ref: '#/components/requestBodies/CreateRecord'
      responses:
        201:
          description: Created
  /health:
components:
  x-components-ext: keep-components
  schemas:
    Record:
      type: object
      x-schema-ext: keep-schema
      properties:
        id:
          type: integer
        title:
          type: string
      examples:
        - id: 1
          title: First
    AllowAnything: true
  responses:
    NotFound:
      description: Not Found
  requestBodies:
    CreateRecord:
      required: true
      content:
        application/json:
          schema:
            $ref: '#/components/schemas/Record'
`

  const yamlResult = parseImportedSpec(yamlInput)
  expect(yamlResult.ok).toBe(true)
  if (!yamlResult.ok) return

  expect(yamlResult.notices).toEqual([])
  expect(yamlResult.summary).toEqual({
    format: 'yaml',
    openapi: '3.1.0',
    title: 'Archive API',
    version: '2.1',
    pathCount: 2,
    operationCount: 2,
    templateCount: 1,
  })

  const doc = yamlResult.doc
  expect(doc.info.version).toBe('2.1')
  expect(doc.info['x-team']).toBe('records')
  expect(doc.servers).toEqual([{ url: 'https://archive.example.com' }])
  expect(doc['x-root-ext']).toEqual({ keep: true })
  expect(doc.paths['x-paths-ext']).toBe('preserved')
  // Empty YAML path item (/health:) becomes an editable plain object
  expect(doc.paths['/health']).toEqual({})
  expect(doc.paths['/records/{id}'].get?.['x-inherited']).toBe('yes')
  expect(doc.paths['/records/{id}'].get?.responses?.['x-responses-ext']).toBe('keep-responses')
  expect(doc.paths['/records/{id}'].get?.responses?.['404']).toEqual({
    $ref: '#/components/responses/NotFound',
  })
  expect(doc.paths['/records/{id}'].post?.requestBody).toEqual({
    $ref: '#/components/requestBodies/CreateRecord',
  })
  // Boolean OpenAPI 3.1 schema stays preserved verbatim while getTemplateEntries skips non-records safely
  expect(doc.components?.schemas?.AllowAnything).toBe(true)
  expect(getPathKeys(doc.paths)).toEqual(['/records/{id}', '/health'])
  expect(getTemplateEntries(doc).map(([name]) => name)).toEqual(['Record'])

  // Named mediaType.examples value is read cleanly without mutating the document
  expect(
    getExampleAtOwner(doc, {
      kind: 'response',
      path: '/records/{id}',
      method: 'get',
      statusCode: '200',
      mediaType: 'application/json',
    }),
  ).toEqual({ id: 7, title: 'Chronicle' })

  // Export to JSON and re-import via JSON path produces identical document
  const exportedJson = serializeSpec(doc, 'json')
  const jsonResult = parseImportedSpec(`\uFEFF${exportedJson.content}`)
  expect(jsonResult.ok).toBe(true)
  if (!jsonResult.ok) return

  expect(jsonResult.summary.format).toBe('json')
  expect(jsonResult.notices).toEqual([])
  expect(jsonResult.doc).toEqual(doc)

  // Exported YAML validates cleanly as OpenAPI 3.1
  const cleanSpec: OpenApiDocument = {
    openapi: '3.1.0',
    info: { title: 'Clean Round Trip', version: '1.0.0' },
    paths: {
      '/items': {
        get: {
          summary: 'List items',
          responses: {
            '200': {
              description: 'OK',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/Item' },
                },
              },
            },
          },
        },
      },
    },
    components: {
      schemas: {
        Item: {
          type: 'object',
          properties: { id: { type: 'string' } },
        },
      },
    },
  }
  const reparsed = parseImportedSpec(serializeSpec(cleanSpec, 'yaml').content)
  expect(reparsed.ok).toBe(true)
  if (!reparsed.ok) return
  const validation = await validate(serializeSpec(reparsed.doc, 'yaml').content)
  expect(validation.valid).toBe(true)
  expect(validation.errors).toEqual([])
})

test('imports OpenAPI 3.0.x as-is with a non-blocking notice and preserves 3.0 fields verbatim', () => {
  const spec30 = YAML.stringify({
    openapi: '3.0.3',
    info: { title: 'Legacy Petstore', version: '1.0.3' },
    paths: {
      '/pets': {
        get: {
          summary: 'List pets',
          responses: {
            '200': {
              description: 'OK',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      nickname: { type: 'string', nullable: true },
                    },
                    example: { nickname: 'Mochi' },
                  },
                },
              },
            },
          },
        },
      },
    },
    components: {
      schemas: {
        Pet: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            tag: { type: 'string', nullable: true },
          },
          example: { name: 'Kuro', tag: null },
        },
      },
    },
  })

  const result = parseImportedSpec(spec30)
  expect(result.ok).toBe(true)
  if (!result.ok) return

  expect(result.doc.openapi).toBe('3.0.3')
  expect(result.summary.openapi).toBe('3.0.3')
  expect(result.notices.some((note) => note.includes('3.0.3'))).toBe(true)
  expect(result.doc.components?.schemas?.Pet?.properties?.tag?.nullable).toBe(true)
  expect(getExampleAtOwner(result.doc, { kind: 'template', name: 'Pet' })).toEqual({
    name: 'Kuro',
    tag: null,
  })
  expect(
    getExampleAtOwner(result.doc, {
      kind: 'response',
      path: '/pets',
      method: 'get',
      statusCode: '200',
      mediaType: 'application/json',
    }),
  ).toEqual({ nickname: 'Mochi' })

  // Round-trip export keeps 3.0.3 and nullable: true untouched
  const exported = YAML.parse(serializeSpec(result.doc, 'yaml').content) as OpenApiDocument
  expect(exported.openapi).toBe('3.0.3')
  expect(exported.components?.schemas?.Pet?.properties?.tag?.nullable).toBe(true)
})

test('accepts partial OpenAPI drafts gracefully and rejects Swagger 2.0, broken syntax, cyclic anchors, and non-OpenAPI files', () => {
  // Partial draft missing openapi and info still loads with calm notices
  const partialYaml = `paths:
  /draft:
    get:
      summary: Work in progress
`
  const partialRes = parseImportedSpec(partialYaml)
  expect(partialRes.ok).toBe(true)
  if (partialRes.ok) {
    expect(partialRes.doc.openapi).toBe('3.1.0')
    expect(partialRes.doc.info).toEqual({ title: 'Untitled API', version: '0.1.0' })
    expect(partialRes.doc.paths['/draft']?.get?.summary).toBe('Work in progress')
    expect(partialRes.notices.some((n) => n.includes('3.1.0'))).toBe(true)
  }

  // OpenAPI 3.1 webhooks-only document (no paths key) loads safely and keeps webhooks verbatim
  const webhooksOnly = parseImportedSpec(
    JSON.stringify({
      openapi: '3.1.0',
      info: { title: 'Hooks API', version: '1.0.0' },
      webhooks: {
        newOrder: { post: { responses: { '200': { description: 'OK' } } } },
      },
    }),
  )
  expect(webhooksOnly.ok).toBe(true)
  if (webhooksOnly.ok) {
    expect(webhooksOnly.doc.paths).toEqual({})
    expect(webhooksOnly.doc.webhooks).toEqual({
      newOrder: { post: { responses: { '200': { description: 'OK' } } } },
    })
  }

  // Invalid paths shape falls back to {} with a non-blocking notice
  const weirdPaths = parseImportedSpec(
    JSON.stringify({
      openapi: '3.1.0',
      info: { title: 'Weird Paths', version: '1.0.0' },
      paths: ['not', 'an', 'object'],
    }),
  )
  expect(weirdPaths.ok).toBe(true)
  if (weirdPaths.ok) {
    expect(weirdPaths.doc.paths).toEqual({})
    expect(weirdPaths.notices.length).toBeGreaterThan(0)
  }

  // Rejections
  const rejections: Array<{ label: string; input: string; match: RegExp }> = [
    { label: 'empty', input: '   \n\t  ', match: /paste or choose/i },
    { label: 'broken JSON', input: '{ "openapi": "3.1.0", ', match: /./ },
    { label: 'broken YAML', input: 'openapi: "unclosed\npaths: [', match: /./ },
    { label: 'multi-doc YAML', input: 'openapi: 3.1.0\n---\nopenapi: 3.1.0\n', match: /./ },
    {
      label: 'cyclic YAML anchor',
      input: 'openapi: 3.1.0\ninfo: &a\n  title: Loop\n  version: "1.0"\n  self: *a\npaths: {}\n',
      match: /circular/i,
    },
    { label: 'array root', input: '[1, 2, 3]', match: /object/i },
    { label: 'primitive root', input: '"just a string"', match: /object/i },
    { label: 'null root', input: 'null', match: /object/i },
    {
      label: 'Swagger 2.0 string',
      input: JSON.stringify({
        swagger: '2.0',
        info: { title: 'Old API', version: '1.0.0' },
        paths: {},
      }),
      match: /swagger 2\.0/i,
    },
    {
      label: 'Swagger 2.0 unquoted YAML number',
      input: 'swagger: 2.0\ninfo:\n  title: Old API\n  version: 1.0\npaths: {}\n',
      match: /swagger 2\.0/i,
    },
    {
      label: 'Unsupported openapi version 2.0',
      input: JSON.stringify({ openapi: '2.0.0', info: { title: 'Bad', version: '1.0' }, paths: {} }),
      match: /unsupported openapi version/i,
    },
    {
      label: 'Unsupported openapi version 4.0',
      input: JSON.stringify({ openapi: '4.0.0', info: { title: 'Future', version: '1.0' }, paths: {} }),
      match: /unsupported openapi version/i,
    },
    {
      label: 'Unrelated package.json',
      input: JSON.stringify({ name: 'akyuu', version: '0.1.0', dependencies: { react: '^19.0.0' } }),
      match: /does not look like an openapi/i,
    },
  ]

  for (const item of rejections) {
    const res = parseImportedSpec(item.input)
    expect(res.ok, `Expected rejection for ${item.label}`).toBe(false)
    if (!res.ok) {
      expect(res.error, `Error mismatch for ${item.label}`).toMatch(item.match)
    }
  }
})

test('importDocument replaces draft as a single undo step, reconciles selection, and preserves corrupt localStorage', () => {
  const storage = createMemoryStorage()
  const store = createDraftStore({ initialDoc: createEmptyDocument(), storage })
  const api = store.getState()

  api.setApiInfo({ title: 'Original API', version: '1.0.0' })
  api.addPath('/existing')
  api.addMethod('/existing', 'post')
  // Leave a typing batch active before importing to ensure import flushes it cleanly
  api.updateOperationMeta('/existing', 'post', { summary: 'Before import' })

  const beforeImportHistory = store.temporal.getState().pastStates.length

  const parsed = parseImportedSpec(
    YAML.stringify({
      openapi: '3.1.0',
      info: { title: 'Imported API', version: '3.0.0' },
      paths: {
        'x-meta': true,
        '/pets': {
          get: { summary: 'List pets', responses: { '200': { description: 'OK' } } },
        },
        '/owners': {
          delete: { summary: 'Remove owner', responses: { '204': { description: 'No Content' } } },
        },
      },
      components: {
        schemas: {
          Pet: { type: 'object', properties: { name: { type: 'string' } } },
        },
      },
    }),
  )
  expect(parsed.ok).toBe(true)
  if (!parsed.ok) return

  api.importDocument(parsed.doc)

  expect(store.temporal.getState().pastStates.length).toBe(beforeImportHistory + 1)
  expect(store.getState().doc.info.title).toBe('Imported API')
  expect(store.getState().activeView).toBe('path')
  expect(store.getState().selectedPath).toBe('/pets')
  expect(store.getState().selectedMethod).toBe('get')
  expect(store.getState().selectedTemplate).toBeNull()
  expect(JSON.parse(storage.data[STORAGE_KEY]).info.title).toBe('Imported API')

  // Single Undo restores original draft, typing edit, and selection
  api.undo()
  expect(store.getState().doc.info.title).toBe('Original API')
  expect(store.getState().doc.paths['/existing']?.post?.summary).toBe('Before import')
  expect(store.getState().selectedPath).toBe('/existing')
  expect(store.getState().selectedMethod).toBe('post')

  // Redo brings back Imported API
  api.redo()
  expect(store.getState().doc.info.title).toBe('Imported API')
  expect(store.getState().selectedPath).toBe('/pets')

  // Importing a templates-only spec opens the Template Editor directly
  api.importDocument({
    openapi: '3.1.0',
    info: { title: 'Schemas Only', version: '1.0.0' },
    paths: {},
    components: {
      schemas: {
        Address: { type: 'object', properties: { city: { type: 'string' } } },
      },
    },
  })
  expect(store.getState().activeView).toBe('template')
  expect(store.getState().selectedTemplate).toBe('Address')
  expect(store.getState().selectedPath).toBeNull()
  expect(store.getState().selectedMethod).toBeNull()

  // Undoing templates-only import returns to /pets path view cleanly
  api.undo()
  expect(store.getState().activeView).toBe('path')
  expect(store.getState().selectedPath).toBe('/pets')
  expect(store.getState().selectedMethod).toBe('get')

  // Importing an empty spec lands on empty path state cleanly
  api.importDocument(createEmptyDocument())
  expect(store.getState().activeView).toBe('path')
  expect(store.getState().selectedPath).toBeNull()
  expect(store.getState().selectedMethod).toBeNull()
  expect(store.getState().selectedTemplate).toBeNull()

  // Corrupt localStorage stays untouched when importing until explicit reset
  const corruptStorage = createMemoryStorage({ [STORAGE_KEY]: '{broken-saved-draft' })
  const corruptStore = createDraftStore({ storage: corruptStorage })
  expect(corruptStore.getState().corruptDraftRaw).toBe('{broken-saved-draft')

  corruptStore.getState().importDocument(parsed.doc)
  expect(corruptStore.getState().doc.info.title).toBe('Imported API')
  expect(corruptStorage.data[STORAGE_KEY]).toBe('{broken-saved-draft')
})
