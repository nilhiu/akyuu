import { expect, test } from '@playwright/test'
import { validate } from '@scalar/openapi-parser'
import YAML from 'yaml'
import {
  buildExportFilename,
  prepareExportDocument,
  serializeSpec,
} from '../src/lib/exportSpec'
import {
  createEmptyDocument,
  createStarterDocument,
  type OpenApiDocument,
} from '../src/lib/openapi'
import { createDraftStore } from '../src/lib/store'

test('omits empty components.schemas and empty components without mutating source or losing sibling/x-* keys', () => {
  const starter = createStarterDocument()
  const preparedStarter = prepareExportDocument(starter)

  expect(preparedStarter).not.toHaveProperty('components')
  // Source store document stays completely untouched
  expect(starter.components).toEqual({ schemas: {} })

  const withSiblings: OpenApiDocument = {
    openapi: '3.1.0',
    info: { title: 'Chronicle API', version: '1.2.0', 'x-team': 'archive' },
    'x-top-level': { preserved: true },
    paths: {
      '/items': {
        'x-path-ext': 'keep',
        get: {
          responses: { '200': { description: 'OK' } },
        },
      },
    },
    components: {
      schemas: {},
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer' },
      },
      'x-comp-ext': 42,
    },
  }

  const preparedWithSiblings = prepareExportDocument(withSiblings)
  expect(preparedWithSiblings.components).toEqual({
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer' },
    },
    'x-comp-ext': 42,
  })
  expect(preparedWithSiblings['x-top-level']).toEqual({ preserved: true })
  expect(preparedWithSiblings.info['x-team']).toBe('archive')
  expect(preparedWithSiblings.paths['/items']['x-path-ext']).toBe('keep')
  expect(Object.keys(preparedWithSiblings)).toEqual([
    'openapi',
    'info',
    'x-top-level',
    'paths',
    'components',
  ])
  expect(withSiblings.components?.schemas).toEqual({})

  const emptyComponentsDoc: OpenApiDocument = {
    ...createEmptyDocument(),
    components: {},
  }
  expect(prepareExportDocument(emptyComponentsDoc)).not.toHaveProperty('components')
})

test('serializes rich store drafts to clean YAML and JSON that round-trip and validate as OpenAPI 3.1', async () => {
  const store = createDraftStore({ initialDoc: createEmptyDocument() })
  const api = store.getState()

  api.setApiInfo({
    title: 'Chronicle API',
    version: '2.0.0',
    description: 'Archive records across eras.',
  })

  api.addTemplate('UserProfile')
  api.applySchemaYaml(
    { kind: 'template', name: 'UserProfile' },
    'id: 42\nname: Ada\nactive: true\n',
  )

  api.addTemplate('Ghost')

  api.addPath('/users/{id}')
  api.updatePathParameter('/users/{id}', 'id', {
    schemaType: 'integer',
    description: 'Unique user ID',
  })
  api.addMethod('/users/{id}', 'post')
  api.updateOperationMeta('/users/{id}', 'post', {
    summary: 'Update user profile',
    operationId: 'updateUserProfile',
  })
  api.applySchemaYaml(
    { kind: 'request', path: '/users/{id}', method: 'post', mediaType: 'application/json' },
    'bio: Historian\ntags:\n  - editor\n',
  )
  api.linkSchemaRef(
    {
      kind: 'response',
      path: '/users/{id}',
      method: 'post',
      statusCode: '200',
      mediaType: 'application/json',
    },
    'UserProfile',
  )
  api.addResponse('/users/{id}', 'post', '404')
  api.linkSchemaRef(
    {
      kind: 'response',
      path: '/users/{id}',
      method: 'post',
      statusCode: '404',
      mediaType: 'application/json',
    },
    'Ghost',
  )
  // Leave a dangling $ref deliberately to verify export never blocks or strips it
  api.deleteTemplate('Ghost')

  const doc = store.getState().doc
  const yamlExport = serializeSpec(doc, 'yaml')
  const jsonExport = serializeSpec(doc, 'json')

  expect(yamlExport.filename).toBe('chronicle-api.yaml')
  expect(yamlExport.mimeType).toBe('application/yaml;charset=utf-8')
  expect(yamlExport.content.endsWith('\n')).toBe(true)

  expect(jsonExport.filename).toBe('chronicle-api.json')
  expect(jsonExport.mimeType).toBe('application/json;charset=utf-8')
  expect(jsonExport.content.endsWith('\n')).toBe(true)

  const parsedYaml = YAML.parse(yamlExport.content) as OpenApiDocument
  const parsedJson = JSON.parse(jsonExport.content) as OpenApiDocument
  expect(parsedYaml).toEqual(parsedJson)

  expect(parsedYaml.openapi).toBe('3.1.0')
  expect(parsedYaml.paths['/users/{id}'].parameters?.[0]).toMatchObject({
    name: 'id',
    in: 'path',
    required: true,
    schema: { type: 'integer' },
  })
  expect(
    parsedYaml.paths['/users/{id}'].post?.responses?.['200']?.content?.['application/json']
      ?.schema,
  ).toEqual({
    $ref: '#/components/schemas/UserProfile',
  })
  expect(
    parsedYaml.paths['/users/{id}'].post?.responses?.['404']?.content?.['application/json']
      ?.schema,
  ).toEqual({
    $ref: '#/components/schemas/Ghost',
  })
  expect(parsedYaml.components?.schemas?.UserProfile).toMatchObject({
    type: 'object',
    examples: [{ id: 42, name: 'Ada', active: true }],
  })

  // Once the missing template is recreated, the exported YAML validates cleanly as OpenAPI 3.1
  store.getState().recreateMissingTemplate('Ghost')
  const cleanYaml = serializeSpec(store.getState().doc, 'yaml')
  const observation = await validate(cleanYaml.content)
  expect(observation.errors).toEqual([])
  expect(observation.valid).toBe(true)
})

test('handles anarchy drafts, escaped template refs, shared object references, long strings, and chaotic API titles safely', () => {
  const escapedStore = createDraftStore({ initialDoc: createEmptyDocument() })
  escapedStore.getState().addTemplate('User/Profile~1')
  escapedStore.getState().addPath('/weird')
  escapedStore.getState().addMethod('/weird', 'get')
  escapedStore.getState().linkSchemaRef(
    {
      kind: 'response',
      path: '/weird',
      method: 'get',
      statusCode: '200',
      mediaType: 'application/json',
    },
    'User/Profile~1',
  )
  const escapedYaml = serializeSpec(escapedStore.getState().doc, 'yaml')
  const escapedParsed = YAML.parse(escapedYaml.content) as OpenApiDocument
  expect(
    escapedParsed.paths['/weird'].get?.responses?.['200']?.content?.['application/json']?.schema,
  ).toEqual({
    $ref: '#/components/schemas/User~1Profile~01',
  })
  expect(escapedParsed.components?.schemas?.['User/Profile~1']).toBeDefined()

  const sharedSchema = { type: 'string', format: 'uuid' }
  const longDescription =
    'This is an intentionally long unbroken single-line description exceeding eighty columns so exported YAML stays clean and readable without unexpected hard wrapping.'

  const messyDoc: OpenApiDocument = {
    openapi: '3.1.0',
    info: {
      title: '   ',
      version: '',
      description: longDescription,
    },
    paths: {
      '/incomplete': {
        // Operation with no responses yet
        get: {},
      },
      '/shared': {
        parameters: [
          { name: 'a', in: 'query', schema: sharedSchema },
          { name: 'b', in: 'query', schema: sharedSchema },
        ],
      },
    },
    components: {
      // Chaotic non-object schemas entry should not crash prepareExportDocument
      schemas: 'not-an-object' as unknown as Record<string, never>,
    },
  }

  const yamlOut = serializeSpec(messyDoc, 'yaml')
  expect(yamlOut.filename).toBe('openapi.yaml')
  // No YAML anchors/aliases emitted for shared object references
  expect(yamlOut.content).not.toMatch(/&a\d+|\*a\d+/)
  expect(yamlOut.content).toContain(longDescription)

  const jsonOut = serializeSpec(messyDoc, 'json')
  expect(jsonOut.filename).toBe('openapi.json')
  expect(YAML.parse(yamlOut.content)).toEqual(JSON.parse(jsonOut.content))

  // Filename normalization across chaotic titles
  expect(buildExportFilename('Untitled API', 'yaml')).toBe('untitled-api.yaml')
  expect(buildExportFilename('My / Weird: API * v2!', 'json')).toBe('my-weird-api-v2.json')
  expect(buildExportFilename('', 'yaml')).toBe('openapi.yaml')
  expect(buildExportFilename('   ---   ', 'json')).toBe('openapi.json')
  expect(buildExportFilename('日本語', 'yaml')).toBe('openapi.yaml')
  expect(buildExportFilename('日本語 API', 'json')).toBe('api.json')

  const hugeTitle = 'a'.repeat(120)
  const hugeName = buildExportFilename(hugeTitle, 'yaml')
  expect(hugeName).toBe(`${'a'.repeat(64)}.yaml`)
})
