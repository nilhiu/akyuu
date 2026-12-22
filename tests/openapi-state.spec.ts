import { expect, test } from '@playwright/test'
import { validate } from '@scalar/openapi-parser'
import {
  collectReferencedTemplates,
  createEmptyDocument,
  findSchemaRefUsages,
  isDanglingSchemaRef,
  parseSchemaRef,
  schemaRef,
  type OpenApiDocument,
  type SchemaOwner,
} from '../src/lib/openapi'
import {
  STORAGE_KEY,
  loadDraftFromStorage,
  saveDraftToStorage,
  type StorageLike,
} from '../src/lib/storage'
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

test('assembles a valid plain OpenAPI 3.1 document from YAML/JSON bodies, paths, methods, params, and headers', async () => {
  const store = createDraftStore({ initialDoc: createEmptyDocument() })
  const actions = store.getState()

  actions.setApiInfo({ title: 'Books API', version: '1.2.0', description: 'Library service' })
  actions.flushTypingBatch()

  const path = actions.addPath('/books/{id}')
  expect(path).toBe('/books/{id}')

  actions.addMethod(path, 'post')
  actions.updateOperationMeta(path, 'post', {
    summary: 'Create a book',
    operationId: 'createBook',
    description: 'Stores a new book record',
  })
  actions.flushTypingBatch()

  // Path parameter defaults to required: true; header parameter models request headers
  actions.addParameter(path, 'post', 'path')
  actions.updateParameter(path, 'post', 0, { name: 'id', schemaType: 'string' })
  actions.addParameter(path, 'post', 'header')
  actions.updateParameter(path, 'post', 1, {
    name: 'X-Trace-Id',
    schemaType: 'string',
    required: false,
    description: 'Correlation id',
  })
  actions.flushTypingBatch()

  const reqOwner: SchemaOwner = {
    kind: 'request',
    path,
    method: 'post',
    mediaType: 'application/json',
  }
  const reqRes = actions.applySchemaYaml(
    reqOwner,
    [
      'title: ""',
      'pages: 320',
      'rating: 4.8',
      'tags:',
      '  - fiction',
      'nested:',
      '  nest:',
      '    int: 2',
      '    st: st',
    ].join('\n'),
  )
  expect(reqRes.ok).toBe(true)
  actions.flushTypingBatch()

  actions.addResponse(path, 'post', '201')
  actions.updateResponseMeta(path, 'post', '201', { description: 'Created' })
  actions.addResponseHeader(path, 'post', '201', 'X-Request-Id')
  actions.updateResponseHeader(path, 'post', '201', 'X-Request-Id', {
    schemaType: 'string',
    description: 'Request identifier',
  })

  const resOwner: SchemaOwner = {
    kind: 'response',
    path,
    method: 'post',
    statusCode: '201',
    mediaType: 'application/json',
  }
  const resParsed = actions.applySchemaYaml(resOwner, '{"id": "bk_1", "created": true}')
  expect(resParsed.ok).toBe(true)
  actions.flushTypingBatch()

  const doc = store.getState().doc
  expect(doc.openapi).toBe('3.1.0')
  expect(doc.info).toEqual({
    title: 'Books API',
    version: '1.2.0',
    description: 'Library service',
  })

  const postOp = doc.paths['/books/{id}']?.post
  expect(postOp?.summary).toBe('Create a book')
  expect(postOp?.parameters).toEqual([
    { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
    {
      name: 'X-Trace-Id',
      in: 'header',
      required: false,
      description: 'Correlation id',
      schema: { type: 'string' },
    },
  ])
  expect(postOp?.requestBody?.content?.['application/json']).toEqual({
    schema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        pages: { type: 'integer' },
        rating: { type: 'number' },
        tags: { type: 'array', items: { type: 'string' } },
        nested: {
          type: 'object',
          properties: {
            nest: {
              type: 'object',
              properties: {
                int: { type: 'integer' },
                st: { type: 'string' },
              },
            },
          },
        },
      },
    },
    example: {
      title: '',
      pages: 320,
      rating: 4.8,
      tags: ['fiction'],
      nested: { nest: { int: 2, st: 'st' } },
    },
  })
  expect(postOp?.responses?.['201']).toEqual({
    description: 'Created',
    headers: {
      'X-Request-Id': {
        description: 'Request identifier',
        schema: { type: 'string' },
      },
    },
    content: {
      'application/json': {
        schema: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            created: { type: 'boolean' },
          },
        },
        example: {
          id: 'bk_1',
          created: true,
        },
      },
    },
  })

  const validation = await validate(JSON.stringify(doc))
  expect(validation.valid).toBe(true)
  expect(validation.errors ?? []).toEqual([])
})

test('preserves unknown OpenAPI fields and x-* vendor extensions across YAML edits, renames, and ref links', () => {
  const initialDoc: OpenApiDocument = {
    openapi: '3.1.0',
    info: { title: 'Custom API', version: '0.1.0', 'x-info': 'keep-info' },
    servers: [{ url: 'https://api.example.com' }],
    'x-root': { custom: true },
    paths: {
      '/legacy': {
        'x-path': 'keep-path',
        post: {
          deprecated: true,
          'x-op': 'keep-op',
          requestBody: {
            'x-req-body': 'keep-req',
            content: {
              'application/json': {
                'x-media': 'keep-media',
                schema: {
                  type: 'object',
                  'x-schema': 'keep-schema',
                  required: ['name'],
                  properties: {
                    name: {
                      type: 'string',
                      format: 'hostname',
                      description: 'Host label',
                      'x-prop': 'keep-prop',
                    },
                  },
                },
              },
            },
          },
          responses: {
            '200': {
              description: 'OK',
              'x-res': 'keep-res',
              headers: {
                'X-Old': {
                  description: 'Header',
                  'x-hdr': 'keep-hdr',
                  schema: { type: 'string' },
                },
              },
            },
          },
        },
      },
    },
    components: {
      'x-components': 'keep-components',
      schemas: {
        Item: {
          type: 'object',
          'x-template': 'keep-template',
          properties: { id: { type: 'string' } },
        },
      },
    },
  }

  const store = createDraftStore({ initialDoc })
  const actions = store.getState()

  const reqOwner: SchemaOwner = {
    kind: 'request',
    path: '/v2/items',
    method: 'post',
    mediaType: 'application/json',
  }

  expect(actions.renamePath('/legacy', '/v2/items')).toEqual({ ok: true })
  actions.updateOperationMeta('/v2/items', 'post', { summary: 'Updated' })
  actions.flushTypingBatch()

  // Edit request body YAML first and verify field metadata + x-* survive
  expect(actions.applySchemaYaml(reqOwner, 'name: api.example.com\nretries: 3\n').ok).toBe(true)
  actions.flushTypingBatch()
  const afterYamlSchema =
    store.getState().doc.paths['/v2/items']?.post?.requestBody?.content?.['application/json']
      ?.schema
  expect(afterYamlSchema?.['x-schema']).toBe('keep-schema')
  expect(afterYamlSchema?.required).toEqual(['name'])
  expect(afterYamlSchema?.properties?.name).toEqual({
    type: 'string',
    format: 'hostname',
    description: 'Host label',
    'x-prop': 'keep-prop',
  })

  expect(actions.renameResponseStatus('/v2/items', 'post', '200', '201')).toEqual({ ok: true })
  expect(
    actions.renameResponseHeader('/v2/items', 'post', '201', 'X-Old', 'X-New'),
  ).toEqual({ ok: true })
  expect(actions.renameTemplate('Item', 'Record')).toEqual({ ok: true })
  actions.linkSchemaRef(reqOwner, 'Record')

  const doc = store.getState().doc
  expect(doc['x-root']).toEqual({ custom: true })
  expect(doc.servers).toEqual([{ url: 'https://api.example.com' }])
  expect(doc.info['x-info']).toBe('keep-info')
  expect(doc.components?.['x-components']).toBe('keep-components')
  expect(doc.components?.schemas?.Record?.['x-template']).toBe('keep-template')

  const pathItem = doc.paths['/v2/items']
  expect(pathItem?.['x-path']).toBe('keep-path')
  expect(pathItem?.post?.deprecated).toBe(true)
  expect(pathItem?.post?.['x-op']).toBe('keep-op')
  expect(pathItem?.post?.requestBody?.['x-req-body']).toBe('keep-req')
  expect(pathItem?.post?.requestBody?.content?.['application/json']?.['x-media']).toBe('keep-media')
  expect(pathItem?.post?.requestBody?.content?.['application/json']?.schema?.['x-schema']).toBe(
    'keep-schema',
  )
  expect(pathItem?.post?.requestBody?.content?.['application/json']?.schema?.$ref).toBe(
    '#/components/schemas/Record',
  )
  expect(pathItem?.post?.requestBody?.content?.['application/json']?.example).toBeUndefined()
  expect(pathItem?.post?.responses?.['201']?.['x-res']).toBe('keep-res')
  expect(pathItem?.post?.responses?.['201']?.headers?.['X-New']?.['x-hdr']).toBe('keep-hdr')
})

test('handles template $ref linking (root & nested YAML), JSON Pointer escaping, atomic rename rewiring, dangling refs, and detach with examples', () => {
  const store = createDraftStore({ initialDoc: createEmptyDocument() })
  const actions = store.getState()

  const weirdName = 'User/Profile~1'
  expect(schemaRef(weirdName)).toBe('#/components/schemas/User~1Profile~01')
  expect(parseSchemaRef('#/components/schemas/User~1Profile~01')).toBe(weirdName)
  expect(parseSchemaRef('https://example.com/schema.json')).toBeNull()

  actions.addTemplate(weirdName)
  const tplOwner: SchemaOwner = { kind: 'template', name: weirdName }
  expect(actions.applySchemaYaml(tplOwner, 'email: ada@example.com\nage: 28\n').ok).toBe(true)
  actions.flushTypingBatch()

  expect(store.getState().doc.components?.schemas?.[weirdName]).toEqual({
    type: 'object',
    properties: {
      email: { type: 'string' },
      age: { type: 'integer' },
    },
    examples: [{ email: 'ada@example.com', age: 28 }],
  })

  actions.addPath('/accounts')
  actions.addMethod('/accounts', 'post')
  actions.addResponse('/accounts', 'post', '200')

  const reqOwner: SchemaOwner = {
    kind: 'request',
    path: '/accounts',
    method: 'post',
    mediaType: 'application/json',
  }
  const resOwner: SchemaOwner = {
    kind: 'response',
    path: '/accounts',
    method: 'post',
    statusCode: '200',
    mediaType: 'application/json',
  }

  // Link template at body level on request, and deeply nested + array items + insert helper on response
  actions.linkSchemaRef(reqOwner, weirdName)
  expect(
    actions.applySchemaYaml(
      resOwner,
      [
        'id: 1',
        'nested:',
        '  primary:',
        `    $ref: ${weirdName}`,
        'members:',
        `  - $ref: ${weirdName}`,
      ].join('\n'),
    ).ok,
  ).toBe(true)
  actions.flushTypingBatch()

  const insertedKey = actions.insertSchemaRefField(resOwner, weirdName)
  expect(insertedKey).toBe('userProfile1')

  const usages = findSchemaRefUsages(store.getState().doc, weirdName)
  expect(usages.length).toBe(4)
  expect(usages.map((u) => u.field)).toEqual([undefined, 'nested.primary', 'members[]', 'userProfile1'])

  // Rename template -> rewires every local $ref atomically in 1 undo step
  const beforeRenameCount = store.temporal.getState().pastStates.length
  expect(actions.renameTemplate(weirdName, 'Account')).toEqual({ ok: true })
  expect(store.temporal.getState().pastStates.length).toBe(beforeRenameCount + 1)

  const afterRename = store.getState().doc
  expect(
    afterRename.paths['/accounts']?.post?.requestBody?.content?.['application/json']?.schema?.$ref,
  ).toBe('#/components/schemas/Account')
  const resProps =
    afterRename.paths['/accounts']?.post?.responses?.['200']?.content?.['application/json']?.schema
      ?.properties
  expect(resProps?.nested?.properties?.primary?.$ref).toBe('#/components/schemas/Account')
  expect(resProps?.members?.items?.$ref).toBe('#/components/schemas/Account')
  expect(resProps?.userProfile1?.$ref).toBe('#/components/schemas/Account')

  // Deleting template intentionally leaves dangling $ref without crashing
  actions.deleteTemplate('Account')
  const afterDelete = store.getState().doc
  const reqSchema =
    afterDelete.paths['/accounts']?.post?.requestBody?.content?.['application/json']?.schema
  const resSchema =
    afterDelete.paths['/accounts']?.post?.responses?.['200']?.content?.['application/json']?.schema
  expect(reqSchema?.$ref).toBe('#/components/schemas/Account')
  expect(isDanglingSchemaRef(afterDelete, reqSchema)).toBe(true)
  expect(collectReferencedTemplates(afterDelete, resSchema)).toEqual([
    { name: 'Account', dangling: true },
  ])

  // Undo restores the template and heals all dangling refs immediately
  actions.undo()
  const afterUndo = store.getState().doc
  expect(afterUndo.components?.schemas?.Account?.properties?.email?.type).toBe('string')
  expect(
    isDanglingSchemaRef(
      afterUndo,
      afterUndo.paths['/accounts']?.post?.requestBody?.content?.['application/json']?.schema,
    ),
  ).toBe(false)
  expect(
    collectReferencedTemplates(
      afterUndo,
      afterUndo.paths['/accounts']?.post?.responses?.['200']?.content?.['application/json']?.schema,
    ),
  ).toEqual([{ name: 'Account', dangling: false }])

  // Delete again and recreate missing template directly
  actions.deleteTemplate('Account')
  actions.recreateMissingTemplate('Account')
  expect(store.getState().doc.components?.schemas?.Account).toEqual({
    type: 'object',
    properties: {},
  })

  // Undo back to original Account with email + examples, then detach request body to inline copy
  actions.undo()
  actions.undo()
  actions.detachSchemaRef(reqOwner)
  const detachedMedia =
    store.getState().doc.paths['/accounts']?.post?.requestBody?.content?.['application/json']
  expect(detachedMedia?.schema?.$ref).toBeUndefined()
  expect(detachedMedia?.schema?.properties?.email?.type).toBe('string')
  expect(detachedMedia?.schema?.examples).toBeUndefined()
  expect(detachedMedia?.example).toEqual({ email: 'ada@example.com', age: 28 })

  // Editing detached copy must not mutate the template
  expect(actions.applySchemaYaml(reqOwner, 'email: changed@example.com\nnickname: ada\n').ok).toBe(
    true,
  )
  actions.flushTypingBatch()
  expect(store.getState().doc.components?.schemas?.Account?.properties?.nickname).toBeUndefined()
})

test('rejects empty/duplicate renames, invalid YAML, and root template self-ref without corrupting state or undo history', () => {
  const store = createDraftStore({ initialDoc: createEmptyDocument() })
  const actions = store.getState()

  actions.addPath('/a')
  actions.addPath('/b')
  actions.addPath('/c')

  expect(actions.renamePath('/b', '')).toEqual({ ok: false, reason: 'empty' })
  expect(actions.renamePath('/b', '/a')).toEqual({ ok: false, reason: 'duplicate' })
  expect(actions.renamePath('/b', '/b-renamed')).toEqual({ ok: true })
  expect(Object.keys(store.getState().doc.paths)).toEqual(['/a', '/b-renamed', '/c'])

  actions.addTemplate('First')
  actions.addTemplate('Second')
  expect(actions.renameTemplate('First', '   ')).toEqual({ ok: false, reason: 'empty' })
  expect(actions.renameTemplate('First', 'Second')).toEqual({ ok: false, reason: 'duplicate' })

  const tplOwner: SchemaOwner = { kind: 'template', name: 'First' }
  expect(actions.applySchemaYaml(tplOwner, 'alpha: "ok"\nbeta: 3.14\n').ok).toBe(true)
  actions.flushTypingBatch()

  const docBeforeInvalid = store.getState().doc
  const historyBeforeInvalid = store.temporal.getState().pastStates.length

  // Broken YAML does not mutate doc or push undo history
  const badYaml = actions.applySchemaYaml(tplOwner, 'alpha: "unclosed')
  expect(badYaml.ok).toBe(false)
  expect(store.getState().doc).toBe(docBeforeInvalid)
  expect(store.temporal.getState().pastStates.length).toBe(historyBeforeInvalid)

  // Root self-reference on the same template is rejected cleanly
  const selfRef = actions.applySchemaYaml(tplOwner, '$ref: First')
  expect(selfRef.ok).toBe(false)
  expect(store.getState().doc).toBe(docBeforeInvalid)

  // Nested self-reference (tree node) is allowed
  const nestedSelfRef = actions.applySchemaYaml(tplOwner, 'id: 1\nparent:\n  $ref: First\n')
  expect(nestedSelfRef.ok).toBe(true)
  actions.flushTypingBatch()
  expect(store.getState().doc.components?.schemas?.First?.properties?.parent?.$ref).toBe(
    '#/components/schemas/First',
  )

  actions.addMethod('/a', 'get')
  actions.addResponse('/a', 'get', '200')
  actions.addResponse('/a', 'get', '404')
  expect(actions.renameResponseStatus('/a', 'get', '200', '404')).toEqual({
    ok: false,
    reason: 'duplicate',
  })
  expect(actions.renameResponseStatus('/a', 'get', '200', '201')).toEqual({ ok: true })
  expect(Object.keys(store.getState().doc.paths['/a']?.get?.responses ?? {})).toEqual([
    '201',
    '404',
  ])
})

test('tracks only doc in Zundo history, batches YAML typing bursts, isolates canceled drags, and reconciles selection on undo', () => {
  const store = createDraftStore({ initialDoc: createEmptyDocument() })
  const actions = store.getState()

  actions.addPath('/users')
  actions.addMethod('/users', 'get')
  actions.addPath('/posts')
  actions.addMethod('/posts', 'post')

  const baseHistoryLength = store.temporal.getState().pastStates.length

  // Selection changes must not pollute undo history
  actions.selectPath('/users')
  actions.selectMethod('get')
  actions.selectPath('/posts')
  actions.selectMethod('post')
  expect(store.temporal.getState().pastStates.length).toBe(baseHistoryLength)

  // Typing burst in YAML batches into a single undo entry
  const reqOwner: SchemaOwner = {
    kind: 'request',
    path: '/posts',
    method: 'post',
    mediaType: 'application/json',
  }
  actions.applySchemaYaml(reqOwner, 'title: A')
  actions.applySchemaYaml(reqOwner, 'title: Ak')
  actions.applySchemaYaml(reqOwner, 'title: Akyuu')
  actions.flushTypingBatch()
  expect(store.temporal.getState().pastStates.length).toBe(baseHistoryLength + 1)

  actions.undo()
  expect(store.getState().doc.paths['/posts']?.post?.requestBody).toBeUndefined()
  actions.redo()
  expect(
    store.getState().doc.paths['/posts']?.post?.requestBody?.content?.['application/json']
      ?.example,
  ).toEqual({ title: 'Akyuu' })

  // Canceled drag pause/resume leaves history untouched
  const beforeDrag = store.temporal.getState().pastStates.length
  actions.pauseHistoryForDrag()
  actions.resumeHistoryAfterDrag()
  expect(store.temporal.getState().pastStates.length).toBe(beforeDrag)

  // Undoing a newly added path reconciles selectedPath to an existing path
  actions.addPath('/temporary')
  expect(store.getState().selectedPath).toBe('/temporary')
  actions.undo()
  expect(store.getState().doc.paths['/temporary']).toBeUndefined()
  const selectedAfterUndo = store.getState().selectedPath
  expect(selectedAfterUndo).not.toBeNull()
  expect(selectedAfterUndo).not.toBe('/temporary')
  expect(store.getState().doc.paths[selectedAfterUndo!]).toBeTruthy()
})

test('recovers safely from corrupt, non-object, partial, or throwing localStorage without losing raw payload', () => {
  // Invalid JSON
  const corruptStorage = createMemoryStorage({ [STORAGE_KEY]: '{corrupt-unclosed-json' })
  const corruptResult = loadDraftFromStorage(corruptStorage)
  expect(corruptResult.status).toBe('corrupt')
  if (corruptResult.status === 'corrupt') {
    expect(corruptResult.raw).toBe('{corrupt-unclosed-json')
  }

  // Valid JSON but wrong root shapes
  for (const raw of ['42', '"hello"', '[]', 'null']) {
    const res = loadDraftFromStorage(createMemoryStorage({ [STORAGE_KEY]: raw }))
    expect(res.status).toBe('corrupt')
    if (res.status === 'corrupt') {
      expect(res.raw).toBe(raw)
    }
  }

  // Partial plain object gets safe defaults while preserving x-* keys
  const partialStorage = createMemoryStorage({
    [STORAGE_KEY]: JSON.stringify({ info: { title: 'Half Built' }, 'x-keep': 'yes' }),
  })
  const partialResult = loadDraftFromStorage(partialStorage)
  expect(partialResult.status).toBe('loaded')
  if (partialResult.status === 'loaded') {
    expect(partialResult.doc.openapi).toBe('3.1.0')
    expect(partialResult.doc.info.title).toBe('Half Built')
    expect(partialResult.doc.info.version).toBe('0.1.0')
    expect(partialResult.doc.paths).toEqual({})
    expect(partialResult.doc['x-keep']).toBe('yes')
  }

  // Throwing storage never crashes
  const lockedStorage: StorageLike = {
    getItem() {
      throw new Error('SecurityError')
    },
    setItem() {
      throw new Error('QuotaExceededError')
    },
    removeItem() {
      throw new Error('SecurityError')
    },
  }
  expect(loadDraftFromStorage(lockedStorage).status).toBe('unavailable')
  expect(saveDraftToStorage(createEmptyDocument(), lockedStorage).ok).toBe(false)

  // Store booted with corrupt storage preserves raw string and pauses auto-save until explicit reset
  const store = createDraftStore({ storage: corruptStorage })
  expect(store.getState().corruptDraftRaw).toBe('{corrupt-unclosed-json')

  store.getState().setApiInfo({ title: 'In Memory Edit' })
  store.getState().flushTypingBatch()
  expect(corruptStorage.data[STORAGE_KEY]).toBe('{corrupt-unclosed-json')

  store.getState().resetCorruptStorage()
  expect(store.getState().corruptDraftRaw).toBeNull()
  expect(JSON.parse(corruptStorage.data[STORAGE_KEY]).info.title).toBe('In Memory Edit')
})
