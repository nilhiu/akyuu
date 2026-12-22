import { expect, test } from '@playwright/test'
import { validate } from '@scalar/openapi-parser'
import { createEmptyDocument, type SchemaObject } from '../src/lib/openapi'
import {
  applyYamlTabIndent,
  describeSchemaBrief,
  parseSchemaYaml,
  schemaToExampleYaml,
  suggestRefFieldName,
} from '../src/lib/schemaYaml'

test('translates plain nested YAML examples into valid OpenAPI 3.1 schema + example and round-trips cleanly', async () => {
  const input = [
    'name: ""',
    'location: unquoted string',
    'age: 12',
    'size: 54.2',
    'nested:',
    '  nest:',
    '    int: 2',
    '    st: st',
  ].join('\n')

  const parsed = parseSchemaYaml(input)
  expect(parsed.ok).toBe(true)
  if (!parsed.ok || parsed.empty) throw new Error('Expected non-empty parsed result')

  expect(parsed.schema).toEqual({
    type: 'object',
    properties: {
      name: { type: 'string' },
      location: { type: 'string' },
      age: { type: 'integer' },
      size: { type: 'number' },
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
  })

  expect(parsed.hasExample).toBe(true)
  expect(parsed.example).toEqual({
    name: '',
    location: 'unquoted string',
    age: 12,
    size: 54.2,
    nested: {
      nest: {
        int: 2,
        st: 'st',
      },
    },
  })

  const roundTrippedYaml = schemaToExampleYaml(parsed.schema, parsed.example)
  expect(roundTrippedYaml).toBe(input)

  const doc = createEmptyDocument()
  doc.paths['/profile'] = {
    post: {
      requestBody: {
        content: {
          'application/json': {
            schema: parsed.schema,
            example: parsed.example,
          },
        },
      },
      responses: {
        '200': { description: 'OK' },
      },
    },
  }
  const validation = await validate(JSON.stringify(doc))
  expect(validation.valid).toBe(true)
  expect(validation.errors ?? []).toEqual([])
})

test('parses pasted JSON payloads including booleans, nulls, merged object arrays, mixed primitive arrays, and non-object roots', () => {
  const jsonPayload = JSON.stringify(
    {
      active: true,
      deletedAt: null,
      tags: ['alpha', 'beta'],
      scores: [1, 2.5],
      mixed: ['ok', null],
      emptyList: [],
      items: [
        { id: 1, title: 'First' },
        { id: 2, archived: false },
      ],
    },
    null,
    2,
  )

  const parsed = parseSchemaYaml(jsonPayload)
  expect(parsed.ok).toBe(true)
  if (!parsed.ok || parsed.empty) throw new Error('Expected non-empty parsed result')

  expect(parsed.schema).toEqual({
    type: 'object',
    properties: {
      active: { type: 'boolean' },
      deletedAt: { type: 'null' },
      tags: { type: 'array', items: { type: 'string' } },
      scores: { type: 'array', items: { type: 'number' } },
      mixed: { type: 'array', items: { type: ['string', 'null'] } },
      emptyList: { type: 'array', items: {} },
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'integer' },
            title: { type: 'string' },
            archived: { type: 'boolean' },
          },
        },
      },
    },
  })
  expect(parsed.hasExample).toBe(true)

  // Root array
  const rootArray = parseSchemaYaml('- id: 1\n  label: ok\n')
  expect(rootArray.ok && !rootArray.empty).toBe(true)
  if (rootArray.ok && !rootArray.empty) {
    expect(rootArray.schema).toEqual({
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          label: { type: 'string' },
        },
      },
    })
    expect(rootArray.example).toEqual([{ id: 1, label: 'ok' }])
  }

  // Root primitive
  const rootString = parseSchemaYaml('"pong"')
  expect(rootString.ok && !rootString.empty).toBe(true)
  if (rootString.ok && !rootString.empty) {
    expect(rootString.schema).toEqual({ type: 'string' })
    expect(rootString.example).toBe('pong')
  }

  // Synthesizing YAML without an example keeps float as number on re-parse
  const synthesized = schemaToExampleYaml({
    type: 'object',
    properties: {
      ratio: { type: 'number' },
      count: { type: 'integer' },
      ok: { type: 'boolean' },
    },
  })
  const reparsed = parseSchemaYaml(synthesized)
  expect(reparsed.ok && !reparsed.empty).toBe(true)
  if (reparsed.ok && !reparsed.empty) {
    expect(reparsed.schema.properties?.ratio?.type).toBe('number')
    expect(reparsed.schema.properties?.count?.type).toBe('integer')
    expect(reparsed.schema.properties?.ok?.type).toBe('boolean')
  }

  // Default empty object schema without example renders empty textarea string
  expect(schemaToExampleYaml({ type: 'object', properties: {} })).toBe('')
})

test('recognizes $ref nodes in YAML, excludes $ref from stored examples, and round-trips local/escaped/external refs', () => {
  const input = [
    'id: 42',
    'owner:',
    '  $ref: User',
    'profile:',
    '  $ref: User/Profile~1',
    'account:',
    '  $ref: "#/components/schemas/Account"',
    'external:',
    '  $ref: https://example.com/common.json',
    'members:',
    '  - $ref: User',
  ].join('\n')

  const parsed = parseSchemaYaml(input)
  expect(parsed.ok).toBe(true)
  if (!parsed.ok || parsed.empty) throw new Error('Expected non-empty parsed result')

  expect(parsed.schema).toEqual({
    type: 'object',
    properties: {
      id: { type: 'integer' },
      owner: { $ref: '#/components/schemas/User' },
      profile: { $ref: '#/components/schemas/User~1Profile~01' },
      account: { $ref: '#/components/schemas/Account' },
      external: { $ref: 'https://example.com/common.json' },
      members: {
        type: 'array',
        items: { $ref: '#/components/schemas/User' },
      },
    },
  })

  // Exported example contains only concrete JSON fields — no fake $ref objects
  expect(parsed.hasExample).toBe(true)
  expect(parsed.example).toEqual({ id: 42 })

  // Round-trip re-emits $ref cleanly from schema while keeping concrete example values
  const yamlOut = schemaToExampleYaml(parsed.schema, parsed.example)
  expect(yamlOut).toContain('id: 42')
  expect(yamlOut).toContain('$ref: User')
  expect(yamlOut).toContain('$ref: User/Profile~1')
  expect(yamlOut).toContain('$ref: Account')
  expect(yamlOut).toContain('$ref: https://example.com/common.json')

  const reparsed = parseSchemaYaml(yamlOut)
  expect(reparsed.ok && !reparsed.empty).toBe(true)
  if (reparsed.ok && !reparsed.empty) {
    expect(reparsed.schema).toEqual(parsed.schema)
    expect(reparsed.example).toEqual({ id: 42 })
  }

  // Object containing only $ref fields produces hasExample: false
  const refsOnly = parseSchemaYaml('owner:\n  $ref: User\n')
  expect(refsOnly.ok && !refsOnly.empty).toBe(true)
  if (refsOnly.ok && !refsOnly.empty) {
    expect(refsOnly.hasExample).toBe(false)
    expect(refsOnly.schema).toEqual({
      type: 'object',
      properties: {
        owner: { $ref: '#/components/schemas/User' },
      },
    })
  }
})

test('preserves existing field metadata (description, format, surviving required, x-*) on matching keys', () => {
  const existing: SchemaObject = {
    type: 'object',
    description: 'User record',
    'x-root': true,
    required: ['email', 'removedField'],
    properties: {
      email: {
        type: 'string',
        format: 'email',
        description: 'Contact address',
        'x-pii': true,
      },
      age: {
        type: 'string',
        format: 'date',
        description: 'Changed from string to integer',
        'x-keep': 'yes',
      },
      nested: {
        type: 'object',
        'x-nested': 1,
        required: ['code'],
        properties: {
          code: { type: 'string', format: 'uuid', description: 'Nested ID' },
        },
      },
    },
  }

  const parsed = parseSchemaYaml(
    'email: a@b.com\nage: 30\nnested:\n  code: abc\nadded: true\n',
    existing,
  )
  expect(parsed.ok && !parsed.empty).toBe(true)
  if (!parsed.ok || parsed.empty) return

  expect(parsed.schema).toEqual({
    type: 'object',
    description: 'User record',
    'x-root': true,
    required: ['email'],
    properties: {
      email: {
        type: 'string',
        format: 'email',
        description: 'Contact address',
        'x-pii': true,
      },
      age: {
        type: 'integer',
        description: 'Changed from string to integer',
        'x-keep': 'yes',
      },
      nested: {
        type: 'object',
        'x-nested': 1,
        required: ['code'],
        properties: {
          code: { type: 'string', format: 'uuid', description: 'Nested ID' },
        },
      },
      added: { type: 'boolean' },
    },
  })
})

test('survives anarchy inputs (empty, comment-only, explicit null, malformed YAML/JSON, non-finite numbers)', () => {
  // Empty and comment-only inputs
  for (const blank of ['', '   \n\t  ', '# just a comment\n']) {
    const res = parseSchemaYaml(blank)
    expect(res).toEqual({ ok: true, empty: true })
  }

  // Explicit null literal is distinct from blank
  const explicitNull = parseSchemaYaml('null')
  expect(explicitNull).toEqual({
    ok: true,
    empty: false,
    schema: { type: 'null' },
    example: null,
    hasExample: true,
  })

  // Malformed YAML / half-typed JSON never throws
  for (const broken of ['name: "unclosed', '{\n  "a": ', 'a:\n\tb: 1', 'foo: [1, 2']) {
    const res = parseSchemaYaml(broken)
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.error.length).toBeGreaterThan(0)
    }
  }

  // Non-finite YAML numbers stay JSON-safe
  const nonFinite = parseSchemaYaml('big: .inf\nnan: .nan\n')
  expect(nonFinite.ok && !nonFinite.empty).toBe(true)
  if (nonFinite.ok && !nonFinite.empty) {
    expect(nonFinite.schema.properties?.big?.type).toBe('number')
    expect(nonFinite.schema.properties?.nan?.type).toBe('number')
    expect(() => JSON.stringify(nonFinite.example)).not.toThrow()
  }

  // Brief labels & ref field name helpers
  expect(describeSchemaBrief({ type: 'object', properties: { a: { type: 'string' } } })).toBe(
    '1 field',
  )
  expect(describeSchemaBrief({ type: 'array', items: { type: 'string' } })).toBe('array')
  expect(describeSchemaBrief({ $ref: '#/components/schemas/User' })).toBe('$ref')
  expect(suggestRefFieldName('User')).toBe('user')
  expect(suggestRefFieldName('OrderItem')).toBe('orderItem')
  expect(suggestRefFieldName('User/Profile~1')).toBe('userProfile1')
  expect(suggestRefFieldName('///')).toBe('item')
})

test('indents and outdents YAML text cleanly with Tab and Shift+Tab across carets and selections', () => {
  // Single caret indent
  expect(applyYamlTabIndent('profile:\n', 9, 9, false)).toEqual({
    text: 'profile:\n  ',
    selectionStart: 11,
    selectionEnd: 11,
  })

  // Multi-line indent
  expect(applyYamlTabIndent('a: 1\nb: 2\nc: 3', 0, 9, false)).toEqual({
    text: '  a: 1\n  b: 2\nc: 3',
    selectionStart: 2,
    selectionEnd: 13,
  })

  // Multi-line outdent (2 spaces, 1 space, tab, and 0 spaces)
  expect(applyYamlTabIndent('  a: 1\n b: 2\n\tc: 3\nd: 4', 0, 23, true)).toEqual({
    text: 'a: 1\nb: 2\nc: 3\nd: 4',
    selectionStart: 0,
    selectionEnd: 19,
  })

  // Single-line outdent clamps cleanly when caret is inside leading spaces
  expect(applyYamlTabIndent('  role: admin', 1, 1, true)).toEqual({
    text: 'role: admin',
    selectionStart: 0,
    selectionEnd: 0,
  })

  // Single-line outdent on unindented line is a safe no-op
  expect(applyYamlTabIndent('role: admin', 4, 4, true)).toEqual({
    text: 'role: admin',
    selectionStart: 4,
    selectionEnd: 4,
  })
})
