import { expect, test } from '@playwright/test'
import { validate } from '@scalar/openapi-parser'
import { createEmptyDocument, type SchemaObject } from '../src/lib/openapi'
import {
  applyYamlEnterIndent,
  applyYamlTabIndent,
  countSchemaFields,
  describeSchemaBrief,
  parseSchemaYaml,
  schemaToExampleYaml,
  suggestRefFieldName,
  toggleYamlOptionalLines,
} from '../src/lib/schemaYaml'
import { tokenizeYamlLine, tokenizeYamlLines } from '../src/lib/yamlHighlight'

test('translates plain nested YAML examples into valid OpenAPI 3.1 schema with required-by-default fields and round-trips cleanly', async () => {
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
    required: ['name', 'location', 'age', 'size', 'nested'],
    properties: {
      name: { type: 'string' },
      location: { type: 'string' },
      age: { type: 'integer' },
      size: { type: 'number' },
      nested: {
        type: 'object',
        required: ['nest'],
        properties: {
          nest: {
            type: 'object',
            required: ['int', 'st'],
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

test('supports !opt and !optional tags on values and keys across all types, keeps clean examples, and validates as OpenAPI 3.1', async () => {
  const input = [
    'id: 1',
    'nickname: !opt Akyuu',
    'emptyStr: !opt ""',
    'quotedNum: !opt "12"',
    'quotedBool: !optional "true"',
    'age: !opt 28',
    'ratio: !optional 3.5',
    'active: !opt true',
    'deletedAt: !opt null',
    'blankOpt: !opt',
    '!opt keyTaggedInt: 7',
    '!optional keyTaggedBool: false',
    'emptyObj: !opt {}',
    'emptyArr: !opt []',
    'bio: !opt',
    '  text: Historian',
    '  footnote: !optional draft',
    'tags: !optional',
    '  - chronicle',
    'owner: !opt',
    '  $ref: User',
  ].join('\n')

  const parsed = parseSchemaYaml(input)
  expect(parsed.ok).toBe(true)
  if (!parsed.ok || parsed.empty) throw new Error('Expected non-empty parsed result')

  expect(parsed.schema).toEqual({
    type: 'object',
    required: ['id'],
    properties: {
      id: { type: 'integer' },
      nickname: { type: 'string' },
      emptyStr: { type: 'string' },
      quotedNum: { type: 'string' },
      quotedBool: { type: 'string' },
      age: { type: 'integer' },
      ratio: { type: 'number' },
      active: { type: 'boolean' },
      deletedAt: { type: 'null' },
      blankOpt: { type: 'null' },
      keyTaggedInt: { type: 'integer' },
      keyTaggedBool: { type: 'boolean' },
      emptyObj: { type: 'object', properties: {} },
      emptyArr: { type: 'array', items: {} },
      bio: {
        type: 'object',
        required: ['text'],
        properties: {
          text: { type: 'string' },
          footnote: { type: 'string' },
        },
      },
      tags: { type: 'array', items: { type: 'string' } },
      owner: { $ref: '#/components/schemas/User' },
    },
  })

  // Examples stay pure JSON with zero !opt tag leakage
  expect(parsed.hasExample).toBe(true)
  expect(parsed.example).toEqual({
    id: 1,
    nickname: 'Akyuu',
    emptyStr: '',
    quotedNum: '12',
    quotedBool: 'true',
    age: 28,
    ratio: 3.5,
    active: true,
    deletedAt: null,
    blankOpt: null,
    keyTaggedInt: 7,
    keyTaggedBool: false,
    emptyObj: {},
    emptyArr: [],
    bio: {
      text: 'Historian',
      footnote: 'draft',
    },
    tags: ['chronicle'],
  })

  // Canonical serialization emits !opt on values and round-trips losslessly
  const canonicalYaml = schemaToExampleYaml(parsed.schema, parsed.example)
  expect(canonicalYaml).toContain('nickname: !opt Akyuu')
  expect(canonicalYaml).toContain('emptyStr: !opt ""')
  expect(canonicalYaml).toContain('quotedNum: !opt "12"')
  expect(canonicalYaml).toContain('age: !opt 28')
  expect(canonicalYaml).toContain('active: !opt true')
  expect(canonicalYaml).toContain('keyTaggedInt: !opt 7')
  expect(canonicalYaml).toContain('bio: !opt\n  text: Historian\n  footnote: !opt draft')
  expect(canonicalYaml).toContain('owner: !opt\n  $ref: User')
  expect(canonicalYaml).not.toContain('!optional')

  const reparsed = parseSchemaYaml(canonicalYaml)
  expect(reparsed.ok && !reparsed.empty).toBe(true)
  if (reparsed.ok && !reparsed.empty) {
    expect(reparsed.schema).toEqual(parsed.schema)
    expect(reparsed.example).toEqual(parsed.example)
  }

  // All-optional object omits empty required array
  const allOptional = parseSchemaYaml('a: !opt 1\nb: !optional hi\n')
  expect(allOptional.ok && !allOptional.empty).toBe(true)
  if (allOptional.ok && !allOptional.empty) {
    expect(allOptional.schema.required).toBeUndefined()
    expect(schemaToExampleYaml(allOptional.schema, allOptional.example)).toBe(
      'a: !opt 1\nb: !opt hi',
    )
  }

  const doc = createEmptyDocument()
  doc.components = {
    schemas: {
      User: { type: 'object', required: ['id'], properties: { id: { type: 'integer' } } },
    },
  }
  doc.paths['/records'] = {
    post: {
      requestBody: {
        content: {
          'application/json': {
            schema: parsed.schema,
            example: parsed.example,
          },
        },
      },
      responses: { '200': { description: 'OK' } },
    },
  }
  const validation = await validate(JSON.stringify(doc))
  expect(validation.valid).toBe(true)
  expect(validation.errors ?? []).toEqual([])
})

test('parses pasted JSON payloads including booleans, nulls, merged object arrays with intersected required, mixed primitive arrays, and non-object roots', () => {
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
    required: ['active', 'deletedAt', 'tags', 'scores', 'mixed', 'emptyList', 'items'],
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
          required: ['id'],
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
        required: ['id', 'label'],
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

  // Synthesizing YAML from an imported schema without required emits !opt and preserves types
  const importedSchema: SchemaObject = {
    type: 'object',
    properties: {
      ratio: { type: 'number' },
      count: { type: 'integer' },
      ok: { type: 'boolean' },
    },
  }
  const synthesized = schemaToExampleYaml(importedSchema)
  expect(synthesized).toBe('ratio: !opt 0.5\ncount: !opt 0\nok: !opt false')
  const reparsed = parseSchemaYaml(synthesized)
  expect(reparsed.ok && !reparsed.empty).toBe(true)
  if (reparsed.ok && !reparsed.empty) {
    expect(reparsed.schema).toEqual(importedSchema)
  }

  // Default empty object schema without example renders empty textarea string
  expect(schemaToExampleYaml({ type: 'object', properties: {} })).toBe('')
})

test('recognizes $ref nodes in YAML, excludes $ref from stored examples, and round-trips local/escaped/external refs', () => {
  const input = [
    'id: 42',
    'owner:',
    '  $ref: User',
    'profile: !opt',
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
    required: ['id', 'owner', 'account', 'external', 'members'],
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

  // Round-trip re-emits $ref and !opt cleanly from schema while keeping concrete example values
  const yamlOut = schemaToExampleYaml(parsed.schema, parsed.example)
  expect(yamlOut).toContain('id: 42')
  expect(yamlOut).toContain('owner:\n  $ref: User')
  expect(yamlOut).toContain('profile: !opt\n  $ref: User/Profile~1')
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
      required: ['owner'],
      properties: {
        owner: { $ref: '#/components/schemas/User' },
      },
    })
  }
})

test('preserves existing field metadata (description, format, x-*) on matching keys and preserves imported optionality on round-trip', () => {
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

  // Rendering existing imported schema marks non-required properties with !opt
  const renderedExisting = schemaToExampleYaml(existing)
  expect(renderedExisting).toBe('email: ""\nage: !opt ""\nnested: !opt\n  code: ""')

  // Editing with explicit !opt preserves optionality; unmarked new fields become required
  const parsed = parseSchemaYaml(
    'email: a@b.com\nage: !opt 30\nnested:\n  code: abc\nadded: true\n',
    existing,
  )
  expect(parsed.ok && !parsed.empty).toBe(true)
  if (!parsed.ok || parsed.empty) return

  expect(parsed.schema).toEqual({
    type: 'object',
    description: 'User record',
    'x-root': true,
    required: ['email', 'nested', 'added'],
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

test('survives anarchy inputs (empty, comment-only, explicit null, malformed YAML/JSON with error locations, non-finite numbers)', () => {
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

  // Malformed YAML / half-typed JSON never throws and reports line/col location
  for (const broken of ['name: "unclosed', '{\n  "a": ', 'a:\n\tb: 1', 'foo: [1, 2']) {
    const res = parseSchemaYaml(broken)
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.error.length).toBeGreaterThan(0)
      expect(res.location?.line).toBeGreaterThanOrEqual(1)
      expect(res.location?.col).toBeGreaterThanOrEqual(1)
      expect(res.location?.pos).toBeGreaterThanOrEqual(0)
    }
  }

  // Non-finite YAML numbers (including tagged !opt) stay JSON-safe
  const nonFinite = parseSchemaYaml('big: .inf\nnan: !opt .nan\n')
  expect(nonFinite.ok && !nonFinite.empty).toBe(true)
  if (nonFinite.ok && !nonFinite.empty) {
    expect(nonFinite.schema.required).toEqual(['big'])
    expect(nonFinite.schema.properties?.big?.type).toBe('number')
    expect(nonFinite.schema.properties?.nan?.type).toBe('number')
    expect(() => JSON.stringify(nonFinite.example)).not.toThrow()
  }

  // Duplicate YAML keys report a calm parse error with line/col location rather than crashing
  const dup = parseSchemaYaml('id: 1\nid: !opt 2\n')
  expect(dup.ok).toBe(false)
  if (!dup.ok) {
    expect(dup.location?.line).toBe(2)
  }

  // Field counts summary across flat, nested, array, and non-object schemas
  expect(countSchemaFields(undefined)).toBeNull()
  expect(countSchemaFields({ type: 'string' })).toBeNull()
  expect(countSchemaFields({ type: 'object', properties: {} })).toBeNull()
  expect(
    countSchemaFields({
      type: 'object',
      required: ['id', 'profile'],
      properties: {
        id: { type: 'integer' },
        nickname: { type: 'string' },
        profile: {
          type: 'object',
          required: ['role'],
          properties: {
            role: { type: 'string' },
            bio: { type: 'string' },
          },
        },
      },
    }),
  ).toEqual({ required: 3, optional: 2 })
  expect(
    countSchemaFields({
      type: 'array',
      items: {
        type: 'object',
        required: ['id'],
        properties: { id: { type: 'integer' }, note: { type: 'string' } },
      },
    }),
  ).toEqual({ required: 1, optional: 1 })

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

test('auto-indents cleanly on Enter and toggles !opt across single and multi-line selections', () => {
  // Enter auto-indent after block openers, !opt blocks, list items, and JSON braces
  expect(applyYamlEnterIndent('profile:', 8, 8)).toEqual({
    text: 'profile:\n  ',
    selectionStart: 11,
    selectionEnd: 11,
  })
  expect(applyYamlEnterIndent('bio: !opt', 9, 9)).toEqual({
    text: 'bio: !opt\n  ',
    selectionStart: 12,
    selectionEnd: 12,
  })
  expect(applyYamlEnterIndent('  name: Ada', 11, 11)).toEqual({
    text: '  name: Ada\n  ',
    selectionStart: 14,
    selectionEnd: 14,
  })
  expect(applyYamlEnterIndent('  - id: 1', 9, 9)).toEqual({
    text: '  - id: 1\n    ',
    selectionStart: 14,
    selectionEnd: 14,
  })
  expect(applyYamlEnterIndent('  - meta:', 9, 9)).toEqual({
    text: '  - meta:\n      ',
    selectionStart: 16,
    selectionEnd: 16,
  })
  expect(applyYamlEnterIndent('  - admin', 9, 9)).toEqual({
    text: '  - admin\n  ',
    selectionStart: 12,
    selectionEnd: 12,
  })
  expect(applyYamlEnterIndent('{', 1, 1)).toEqual({
    text: '{\n  ',
    selectionStart: 4,
    selectionEnd: 4,
  })

  // Toggle !opt on single line (add then remove)
  const added = toggleYamlOptionalLines('name: Ada', 9, 9)
  expect(added).toEqual({
    text: 'name: !opt Ada',
    selectionStart: 14,
    selectionEnd: 14,
  })
  const removed = toggleYamlOptionalLines(added.text, added.selectionStart, added.selectionEnd)
  expect(removed).toEqual({
    text: 'name: Ada',
    selectionStart: 9,
    selectionEnd: 9,
  })

  // Toggle !opt on empty block opener and key-tagged !optional
  expect(toggleYamlOptionalLines('bio:', 4, 4).text).toBe('bio: !opt')
  expect(toggleYamlOptionalLines('bio: !opt', 9, 9).text).toBe('bio:')
  expect(toggleYamlOptionalLines('!optional age: 12', 4, 4).text).toBe('age: 12')
  expect(toggleYamlOptionalLines('  - id: 1', 9, 9).text).toBe('  - id: !opt 1')

  // Multi-line mixed selection adds !opt to remaining required lines, then removes from all
  const mixed = 'id: 1\nname: !opt Ada\nage: 28'
  const allOpt = toggleYamlOptionalLines(mixed, 0, mixed.length)
  expect(allOpt.text).toBe('id: !opt 1\nname: !opt Ada\nage: !opt 28')
  const allReq = toggleYamlOptionalLines(allOpt.text, 0, allOpt.text.length)
  expect(allReq.text).toBe('id: 1\nname: Ada\nage: 28')

  // Non-toggleable lines ($ref, comments, URLs, blank lines) are safe no-ops
  for (const unchanged of [
    '  $ref: User',
    '# comment',
    '  - https://example.com',
    '   ',
  ]) {
    expect(toggleYamlOptionalLines(unchanged, 2, 2).text).toBe(unchanged)
  }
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

test('syntax tokenizer preserves every character verbatim and classifies YAML/JSON/!opt/$ref tokens accurately', () => {
  const sample = [
    '# chronicle payload',
    'id: 42',
    'nickname: !opt "Akyuu" # optional alias',
    '!optional active: true',
    'deletedAt: !opt null',
    'owner: !opt',
    '  $ref: User/Profile~1',
    'tags:',
    '  - admin',
    '  - {"k": 1, "ok": false}',
    '{',
    '  "name": "日本語",',
    '  "count": 3.14,',
    '  "broken": "unclosed',
    '}',
  ].join('\n')

  const lines = sample.split('\n')
  const tokenized = tokenizeYamlLines(sample)
  expect(tokenized.length).toBe(lines.length)
  for (let i = 0; i < lines.length; i += 1) {
    expect(tokenized[i].map((token) => token.text).join('')).toBe(lines[i])
  }

  expect(tokenizeYamlLine('nickname: !opt "Akyuu" # note')).toEqual([
    { kind: 'key', text: 'nickname' },
    { kind: 'punctuation', text: ':' },
    { kind: 'plain', text: ' ' },
    { kind: 'tag', text: '!opt' },
    { kind: 'plain', text: ' ' },
    { kind: 'string', text: '"Akyuu"' },
    { kind: 'plain', text: ' ' },
    { kind: 'comment', text: '# note' },
  ])

  expect(tokenizeYamlLine('  $ref: User')).toEqual([
    { kind: 'plain', text: '  ' },
    { kind: 'refKey', text: '$ref' },
    { kind: 'punctuation', text: ':' },
    { kind: 'plain', text: ' ' },
    { kind: 'refValue', text: 'User' },
  ])

  expect(tokenizeYamlLine('  "count": 3.14,')).toEqual([
    { kind: 'plain', text: '  ' },
    { kind: 'key', text: '"count"' },
    { kind: 'punctuation', text: ':' },
    { kind: 'plain', text: ' ' },
    { kind: 'number', text: '3.14' },
    { kind: 'punctuation', text: ',' },
  ])
})
