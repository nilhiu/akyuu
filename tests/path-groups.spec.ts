import { expect, test } from '@playwright/test'
import { validate } from '@scalar/openapi-parser'
import { createEmptyDocument, type OpenApiDocument } from '../src/lib/openapi'
import {
  buildPathTree,
  getGroupPaths,
  normalizeGroupPrefix,
  splitPathSegments,
} from '../src/lib/pathGroups'
import { createDraftStore } from '../src/lib/store'

test('builds compacted nested path groups from URL prefixes and handles anarchy path strings', () => {
  expect(splitPathSegments('/api/v1/users/{id}')).toEqual(['api', 'v1', 'users', '{id}'])
  expect(splitPathSegments('/')).toEqual([])
  expect(splitPathSegments('api//v1/users/')).toEqual(['api', 'v1', 'users'])

  expect(normalizeGroupPrefix('  /api/v2/ ')).toBe('/api/v2')
  expect(normalizeGroupPrefix('api/v2')).toBe('/api/v2')
  expect(normalizeGroupPrefix('/')).toBe('/')
  expect(normalizeGroupPrefix('///')).toBe('/')
  expect(normalizeGroupPrefix('')).toBeNull()
  expect(normalizeGroupPrefix('   ')).toBeNull()

  // Empty, single, and non-overlapping paths stay flat leaves (no 1-item folders)
  expect(buildPathTree([])).toEqual([])
  expect(buildPathTree(['/hello'])).toEqual([
    { kind: 'path', path: '/hello', label: '/hello' },
  ])
  expect(buildPathTree(['/hello', '/users/{id}'])).toEqual([
    { kind: 'path', path: '/hello', label: '/hello' },
    { kind: 'path', path: '/users/{id}', label: '/users/{id}' },
  ])

  // Single-child chains compact into one group prefix (/api/v1)
  expect(buildPathTree(['/api/v1/users', '/api/v1/posts'])).toEqual([
    {
      kind: 'group',
      prefix: '/api/v1',
      segments: ['api', 'v1'],
      label: '/api/v1',
      pathCount: 2,
      paths: ['/api/v1/users', '/api/v1/posts'],
      children: [
        { kind: 'path', path: '/api/v1/users', label: '/users' },
        { kind: 'path', path: '/api/v1/posts', label: '/posts' },
      ],
    },
  ])

  // Nested versions and resources: /api -> /v1 (/users, /posts) and /v2, plus ungrouped /hello
  expect(
    buildPathTree([
      '/api/v1/users',
      '/api/v1/users/{id}',
      '/api/v1/posts',
      '/api/v1/posts/{id}',
      '/api/v2/users',
      '/api/v2/posts',
      '/hello',
    ]),
  ).toEqual([
    {
      kind: 'group',
      prefix: '/api',
      segments: ['api'],
      label: '/api',
      pathCount: 6,
      paths: [
        '/api/v1/users',
        '/api/v1/users/{id}',
        '/api/v1/posts',
        '/api/v1/posts/{id}',
        '/api/v2/users',
        '/api/v2/posts',
      ],
      children: [
        {
          kind: 'group',
          prefix: '/api/v1',
          segments: ['api', 'v1'],
          label: '/v1',
          pathCount: 4,
          paths: [
            '/api/v1/users',
            '/api/v1/users/{id}',
            '/api/v1/posts',
            '/api/v1/posts/{id}',
          ],
          children: [
            {
              kind: 'group',
              prefix: '/api/v1/users',
              segments: ['api', 'v1', 'users'],
              label: '/users',
              exactPath: '/api/v1/users',
              pathCount: 2,
              paths: ['/api/v1/users', '/api/v1/users/{id}'],
              children: [
                { kind: 'path', path: '/api/v1/users/{id}', label: '/{id}' },
              ],
            },
            {
              kind: 'group',
              prefix: '/api/v1/posts',
              segments: ['api', 'v1', 'posts'],
              label: '/posts',
              exactPath: '/api/v1/posts',
              pathCount: 2,
              paths: ['/api/v1/posts', '/api/v1/posts/{id}'],
              children: [
                { kind: 'path', path: '/api/v1/posts/{id}', label: '/{id}' },
              ],
            },
          ],
        },
        {
          kind: 'group',
          prefix: '/api/v2',
          segments: ['api', 'v2'],
          label: '/v2',
          pathCount: 2,
          paths: ['/api/v2/users', '/api/v2/posts'],
          children: [
            { kind: 'path', path: '/api/v2/users', label: '/users' },
            { kind: 'path', path: '/api/v2/posts', label: '/posts' },
          ],
        },
      ],
    },
    { kind: 'path', path: '/hello', label: '/hello' },
  ])

  // Single-path sub-branch stays a leaf until a sibling joins it
  expect(buildPathTree(['/api/v1/users', '/api/v1/posts', '/api/v2/orders'])).toEqual([
    {
      kind: 'group',
      prefix: '/api',
      segments: ['api'],
      label: '/api',
      pathCount: 3,
      paths: ['/api/v1/users', '/api/v1/posts', '/api/v2/orders'],
      children: [
        {
          kind: 'group',
          prefix: '/api/v1',
          segments: ['api', 'v1'],
          label: '/v1',
          pathCount: 2,
          paths: ['/api/v1/users', '/api/v1/posts'],
          children: [
            { kind: 'path', path: '/api/v1/users', label: '/users' },
            { kind: 'path', path: '/api/v1/posts', label: '/posts' },
          ],
        },
        { kind: 'path', path: '/api/v2/orders', label: '/v2/orders' },
      ],
    },
  ])

  // Parameterized prefix groups hoist their exact path onto the header (no '/' child)
  expect(
    buildPathTree(['/users/{id}', '/users/{id}/posts', '/users/{id}/comments']),
  ).toEqual([
    {
      kind: 'group',
      prefix: '/users/{id}',
      segments: ['users', '{id}'],
      label: '/users/{id}',
      exactPath: '/users/{id}',
      pathCount: 3,
      paths: ['/users/{id}', '/users/{id}/posts', '/users/{id}/comments'],
      children: [
        { kind: 'path', path: '/users/{id}/posts', label: '/posts' },
        { kind: 'path', path: '/users/{id}/comments', label: '/comments' },
      ],
    },
  ])

  // Deep REST hierarchy (e.g. App Store Connect) merges both collection and item prefixes with zero '/' rows
  expect(
    buildPathTree([
      '/v1/appScreenshotSets',
      '/v1/appScreenshotSets/{id}',
      '/v1/appScreenshotSets/{id}/appScreenshots',
      '/v1/appScreenshotSets/{id}/relationships/appScreenshots',
      '/v1/apps',
    ]),
  ).toEqual([
    {
      kind: 'group',
      prefix: '/v1',
      segments: ['v1'],
      label: '/v1',
      pathCount: 5,
      paths: [
        '/v1/appScreenshotSets',
        '/v1/appScreenshotSets/{id}',
        '/v1/appScreenshotSets/{id}/appScreenshots',
        '/v1/appScreenshotSets/{id}/relationships/appScreenshots',
        '/v1/apps',
      ],
      children: [
        {
          kind: 'group',
          prefix: '/v1/appScreenshotSets',
          segments: ['v1', 'appScreenshotSets'],
          label: '/appScreenshotSets',
          exactPath: '/v1/appScreenshotSets',
          pathCount: 4,
          paths: [
            '/v1/appScreenshotSets',
            '/v1/appScreenshotSets/{id}',
            '/v1/appScreenshotSets/{id}/appScreenshots',
            '/v1/appScreenshotSets/{id}/relationships/appScreenshots',
          ],
          children: [
            {
              kind: 'group',
              prefix: '/v1/appScreenshotSets/{id}',
              segments: ['v1', 'appScreenshotSets', '{id}'],
              label: '/{id}',
              exactPath: '/v1/appScreenshotSets/{id}',
              pathCount: 3,
              paths: [
                '/v1/appScreenshotSets/{id}',
                '/v1/appScreenshotSets/{id}/appScreenshots',
                '/v1/appScreenshotSets/{id}/relationships/appScreenshots',
              ],
              children: [
                {
                  kind: 'path',
                  path: '/v1/appScreenshotSets/{id}/appScreenshots',
                  label: '/appScreenshots',
                },
                {
                  kind: 'path',
                  path: '/v1/appScreenshotSets/{id}/relationships/appScreenshots',
                  label: '/relationships/appScreenshots',
                },
              ],
            },
          ],
        },
        { kind: 'path', path: '/v1/apps', label: '/apps' },
      ],
    },
  ])

  // Segment-boundary prefix matching: /api/v1 never matches /api/v10
  expect(getGroupPaths(['/api/v1/users', '/api/v10/users'], '/api/v1')).toEqual([
    '/api/v1/users',
  ])

  // Anarchy paths: root '/', trailing slash variants, double slashes, missing leading slash
  expect(buildPathTree(['/', '/users', '/users/'])).toEqual([
    { kind: 'path', path: '/', label: '/' },
    {
      kind: 'group',
      prefix: '/users',
      segments: ['users'],
      label: '/users',
      exactPath: '/users',
      pathCount: 2,
      paths: ['/users', '/users/'],
      children: [
        { kind: 'path', path: '/users/', label: '/users/' },
      ],
    },
  ])

  expect(buildPathTree(['api/v1/a', '/api//v1/b'])).toEqual([
    {
      kind: 'group',
      prefix: '/api/v1',
      segments: ['api', 'v1'],
      label: '/api/v1',
      pathCount: 2,
      paths: ['api/v1/a', '/api//v1/b'],
      children: [
        { kind: 'path', path: 'api/v1/a', label: 'api/v1/a' },
        { kind: 'path', path: '/api//v1/b', label: '/api//v1/b' },
      ],
    },
  ])
})

test('renames and deletes path groups atomically with single-step undo, param sync, collision checks, and valid OpenAPI 3.1 output', async () => {
  const initialDoc: OpenApiDocument = {
    openapi: '3.1.0',
    info: { title: 'Grouped API', version: '1.0.0' },
    paths: {
      '/api/v1/users': {
        'x-keep': 'users-root',
        get: { responses: { '200': { description: 'OK' } } },
      },
      '/api/v1/users/{id}': {
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'User ID',
            schema: { type: 'integer' },
            'x-param': 'keep-param',
          },
        ],
        get: { responses: { '200': { description: 'OK' } } },
      },
      '/api/v1/users/{id}/posts': {
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'Author ID',
            schema: { type: 'integer' },
          },
        ],
        get: { responses: { '200': { description: 'OK' } } },
      },
      '/api/v10/health': {
        get: { responses: { '200': { description: 'OK' } } },
      },
      '/api/v2/orders': {
        get: { responses: { '200': { description: 'OK' } } },
      },
    },
    components: { schemas: {} },
  }

  const store = createDraftStore({ initialDoc })
  const actions = store.getState()

  actions.selectPath('/api/v1/users/{id}')

  // Reject empty, missing, and root source prefixes without pushing history
  const basePast = store.temporal.getState().pastStates.length
  expect(actions.renamePathGroup('/api/v1', '')).toEqual({ ok: false, reason: 'empty' })
  expect(actions.renamePathGroup('/api/v1', '   ')).toEqual({ ok: false, reason: 'empty' })
  expect(actions.renamePathGroup('/missing', '/api/v3')).toEqual({ ok: false, reason: 'missing' })
  expect(actions.renamePathGroup('/', '/api')).toEqual({ ok: false, reason: 'missing' })
  expect(actions.renamePathGroup('/api/v1', 'api/v1/')).toEqual({ ok: true })
  expect(store.temporal.getState().pastStates.length).toBe(basePast)

  // Bulk rename /api/v1 -> /api/v3 preserves order, x-*, selection, and skips /api/v10
  expect(actions.renamePathGroup('/api/v1', '/api/v3')).toEqual({ ok: true })
  expect(store.temporal.getState().pastStates.length).toBe(basePast + 1)
  expect(Object.keys(store.getState().doc.paths)).toEqual([
    '/api/v3/users',
    '/api/v3/users/{id}',
    '/api/v3/users/{id}/posts',
    '/api/v10/health',
    '/api/v2/orders',
  ])
  expect(store.getState().selectedPath).toBe('/api/v3/users/{id}')
  expect(store.getState().doc.paths['/api/v3/users']?.['x-keep']).toBe('users-root')

  // Single Undo rolls back every path in the group and restores selectedPath cleanly
  actions.undo()
  expect(Object.keys(store.getState().doc.paths)).toEqual([
    '/api/v1/users',
    '/api/v1/users/{id}',
    '/api/v1/users/{id}/posts',
    '/api/v10/health',
    '/api/v2/orders',
  ])
  expect(store.getState().selectedPath).toBe('/api/v1/users/{id}')

  // Single Redo re-applies the group rename and selection
  actions.redo()
  expect(store.getState().selectedPath).toBe('/api/v3/users/{id}')

  // Bulk rename carrying a {param} rename preserves parameter type, description, and x-* across child paths
  expect(
    actions.renamePathGroup('/api/v3/users/{id}', '/api/v3/members/{memberId}'),
  ).toEqual({ ok: true })
  expect(store.getState().selectedPath).toBe('/api/v3/members/{memberId}')
  expect(store.getState().doc.paths['/api/v3/members/{memberId}']?.parameters).toEqual([
    {
      name: 'memberId',
      in: 'path',
      required: true,
      description: 'User ID',
      schema: { type: 'integer' },
      'x-param': 'keep-param',
    },
  ])
  expect(store.getState().doc.paths['/api/v3/members/{memberId}/posts']?.parameters).toEqual([
    {
      name: 'memberId',
      in: 'path',
      required: true,
      description: 'Author ID',
      schema: { type: 'integer' },
    },
  ])

  // Adding a new path inside a parameterized group inherits and syncs its {param}
  const addedInGroup = actions.addPath('/api/v3/members/{memberId}/new-path')
  expect(addedInGroup).toBe('/api/v3/members/{memberId}/new-path')
  expect(store.getState().doc.paths[addedInGroup]?.parameters).toEqual([
    { name: 'memberId', in: 'path', required: true, schema: { type: 'string' } },
  ])

  // Non-overlapping merge rename into /api/v2 succeeds cleanly
  expect(actions.renamePathGroup('/api/v3', '/api/v2')).toEqual({ ok: true })
  expect(Object.keys(store.getState().doc.paths)).toEqual([
    '/api/v2/users',
    '/api/v2/members/{memberId}',
    '/api/v2/members/{memberId}/posts',
    '/api/v10/health',
    '/api/v2/orders',
    '/api/v2/members/{memberId}/new-path',
  ])

  // Flattening a group prefix to '/' strips the prefix cleanly
  expect(actions.renamePathGroup('/api/v2', '/')).toEqual({ ok: true })
  expect(Object.keys(store.getState().doc.paths)).toContain('/users')
  expect(Object.keys(store.getState().doc.paths)).toContain('/orders')
  expect(Object.keys(store.getState().doc.paths)).toContain('/members/{memberId}')

  // External collision check rejects atomically with no doc mutation or undo entry
  actions.addPath('/v1/items')
  actions.addPath('/v1/prices')
  actions.addPath('/v2/items')
  const beforeCollisionDoc = store.getState().doc
  const beforeCollisionHistory = store.temporal.getState().pastStates.length
  expect(actions.renamePathGroup('/v1', '/v2')).toEqual({ ok: false, reason: 'duplicate' })
  expect(store.getState().doc).toBe(beforeCollisionDoc)
  expect(store.temporal.getState().pastStates.length).toBe(beforeCollisionHistory)

  // Bulk delete removes all matching paths in one undoable step and reconciles selection
  actions.selectPath('/members/{memberId}')
  const beforeDeleteHistory = store.temporal.getState().pastStates.length
  actions.deletePathGroup('/members/{memberId}')
  expect(store.temporal.getState().pastStates.length).toBe(beforeDeleteHistory + 1)
  expect(store.getState().doc.paths['/members/{memberId}']).toBeUndefined()
  expect(store.getState().doc.paths['/members/{memberId}/posts']).toBeUndefined()
  expect(store.getState().doc.paths['/members/{memberId}/new-path']).toBeUndefined()
  expect(store.getState().selectedPath).not.toBeNull()
  expect(store.getState().doc.paths[store.getState().selectedPath!]).toBeTruthy()

  // Single Undo restores the entire deleted group cleanly
  actions.undo()
  expect(store.getState().doc.paths['/members/{memberId}']).toBeTruthy()
  expect(store.getState().doc.paths['/members/{memberId}/posts']).toBeTruthy()
  expect(store.getState().doc.paths['/members/{memberId}/new-path']).toBeTruthy()

  // Deleting a missing prefix or '/' does not mutate or push undo history
  const beforeNoopDelete = store.temporal.getState().pastStates.length
  actions.deletePathGroup('/not-here')
  actions.deletePathGroup('/')
  expect(store.temporal.getState().pastStates.length).toBe(beforeNoopDelete)

  // Internal collision check: '/dup' and '/dup/' collapsing to '/renamed' is rejected safely
  const collisionStore = createDraftStore({
    initialDoc: {
      ...createEmptyDocument(),
      paths: {
        '/dup': {},
        '/dup/': {},
      },
    },
  })
  expect(collisionStore.getState().renamePathGroup('/dup', '/renamed')).toEqual({
    ok: false,
    reason: 'duplicate',
  })
  expect(Object.keys(collisionStore.getState().doc.paths)).toEqual(['/dup', '/dup/'])

  // Clean document stays 100% standard OpenAPI 3.1.0 with zero extra group metadata
  const validDocStore = createDraftStore({ initialDoc })
  validDocStore.getState().renamePathGroup('/api/v1', '/api/v3')
  const validation = await validate(JSON.stringify(validDocStore.getState().doc))
  expect(validation.valid).toBe(true)
  expect(validation.errors ?? []).toEqual([])

  // Vendor extensions on doc.paths (even matching a group segment name) survive bulk rename & delete
  const extStore = createDraftStore({
    initialDoc: {
      ...createEmptyDocument(),
      paths: {
        'x-beta': { preserved: true } as never,
        '/x-beta/a': {},
        '/x-beta/b': {},
      },
    },
  })
  expect(extStore.getState().renamePathGroup('/x-beta', '/v2')).toEqual({ ok: true })
  expect(extStore.getState().doc.paths['x-beta']).toEqual({ preserved: true })
  expect(extStore.getState().doc.paths['/v2/a']).toBeTruthy()
  expect(extStore.getState().doc.paths['/v2/b']).toBeTruthy()

  extStore.getState().renamePathGroup('/v2', '/x-beta')
  extStore.getState().deletePathGroup('/x-beta')
  expect(extStore.getState().doc.paths['x-beta']).toEqual({ preserved: true })
  expect(extStore.getState().doc.paths['/x-beta/a']).toBeUndefined()
  expect(extStore.getState().doc.paths['/x-beta/b']).toBeUndefined()
})
