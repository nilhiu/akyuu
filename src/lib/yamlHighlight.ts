export type HighlightTokenKind =
  | 'plain'
  | 'key'
  | 'refKey'
  | 'refValue'
  | 'tag'
  | 'string'
  | 'number'
  | 'boolean'
  | 'null'
  | 'comment'
  | 'punctuation'

export interface HighlightToken {
  kind: HighlightTokenKind
  text: string
}

// Strict zero-layout-shift classes: identical font weight, style, and box width
// across every token so the backdrop aligns pixel-for-pixel with the textarea caret.
export const HIGHLIGHT_TOKEN_CLASSES: Record<HighlightTokenKind, string> = {
  plain: 'text-foreground',
  key: 'text-primary',
  refKey: 'rounded-[3px] bg-tertiary-container/70 text-on-tertiary-container',
  refValue: 'text-tertiary',
  tag: 'rounded-[3px] bg-sleeve-container/80 text-on-sleeve-container',
  string: 'text-secondary',
  number: 'text-tertiary',
  boolean: 'text-destructive',
  null: 'text-muted-foreground',
  comment: 'text-muted-foreground/75',
  punctuation: 'text-muted-foreground',
}

const NUMBER_PATTERN =
  /^(?:-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|[+-]?\.inf|\.nan)$/i
const BOOLEAN_PATTERN = /^(?:true|false)$/
const NULL_PATTERN = /^(?:null|~)$/

function pushToken(tokens: HighlightToken[], kind: HighlightTokenKind, text: string) {
  if (text.length === 0) return
  const prev = tokens[tokens.length - 1]
  if (prev && prev.kind === kind) {
    prev.text += text
  } else {
    tokens.push({ kind, text })
  }
}

export function findUnquotedCommentStart(text: string): number {
  let quote: '"' | "'" | null = null
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if (quote === '"') {
      if (ch === '\\') {
        i += 1
      } else if (ch === '"') {
        quote = null
      }
      continue
    }
    if (quote === "'") {
      if (ch === "'") {
        if (text[i + 1] === "'") {
          i += 1
        } else {
          quote = null
        }
      }
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      continue
    }
    if (ch === '#' && (i === 0 || text[i - 1] === ' ' || text[i - 1] === '\t')) {
      return i
    }
  }
  return -1
}

function tokenizeFlow(text: string, tokens: HighlightToken[]) {
  let i = 0
  while (i < text.length) {
    const ch = text[i]

    if (ch === ' ' || ch === '\t') {
      let j = i + 1
      while (j < text.length && (text[j] === ' ' || text[j] === '\t')) j += 1
      pushToken(tokens, 'plain', text.slice(i, j))
      i = j
      continue
    }

    if (ch === '#') {
      pushToken(tokens, 'comment', text.slice(i))
      return
    }

    if (ch === '{' || ch === '}' || ch === '[' || ch === ']' || ch === ',' || ch === ':') {
      pushToken(tokens, 'punctuation', ch)
      i += 1
      continue
    }

    if (ch === '"' || ch === "'") {
      const quote = ch
      let j = i + 1
      while (j < text.length) {
        if (quote === '"' && text[j] === '\\') {
          j += 2
          continue
        }
        if (quote === "'" && text[j] === "'" && text[j + 1] === "'") {
          j += 2
          continue
        }
        if (text[j] === quote) {
          j += 1
          break
        }
        j += 1
      }
      const raw = text.slice(i, j)
      let lookahead = j
      while (lookahead < text.length && (text[lookahead] === ' ' || text[lookahead] === '\t')) {
        lookahead += 1
      }
      if (text[lookahead] === ':') {
        const inner = raw.slice(1, raw.endsWith(quote) ? -1 : raw.length)
        pushToken(tokens, inner === '$ref' ? 'refKey' : 'key', raw)
      } else {
        pushToken(tokens, 'string', raw)
      }
      i = j
      continue
    }

    const rest = text.slice(i)
    const tagMatch = rest.match(/^!opt(?:ional)?(?=[ \t,}\]]|$)/i)
    if (tagMatch) {
      pushToken(tokens, 'tag', tagMatch[0])
      i += tagMatch[0].length
      continue
    }

    let j = i
    while (
      j < text.length &&
      text[j] !== ',' &&
      text[j] !== '}' &&
      text[j] !== ']' &&
      text[j] !== ':' &&
      text[j] !== '{' &&
      text[j] !== '[' &&
      text[j] !== '#'
    ) {
      j += 1
    }
    if (j === i) {
      pushToken(tokens, 'plain', text[i])
      i += 1
      continue
    }

    const chunk = text.slice(i, j)
    const trimmed = chunk.trim()
    const leadLen = chunk.length - chunk.trimStart().length
    const trailLen = chunk.length - chunk.trimEnd().length

    pushToken(tokens, 'plain', chunk.slice(0, leadLen))
    if (trimmed.length > 0) {
      if (text[j] === ':') {
        pushToken(tokens, trimmed === '$ref' ? 'refKey' : 'key', trimmed)
      } else if (BOOLEAN_PATTERN.test(trimmed)) {
        pushToken(tokens, 'boolean', trimmed)
      } else if (NULL_PATTERN.test(trimmed)) {
        pushToken(tokens, 'null', trimmed)
      } else if (NUMBER_PATTERN.test(trimmed)) {
        pushToken(tokens, 'number', trimmed)
      } else {
        pushToken(tokens, 'string', trimmed)
      }
    }
    if (trailLen > 0) {
      pushToken(tokens, 'plain', chunk.slice(chunk.length - trailLen))
    }
    i = j
  }
}

function tokenizeScalarOrFlowValue(
  raw: string,
  tokens: HighlightToken[],
  isRefTarget: boolean,
) {
  if (raw.length === 0) return

  const commentIdx = findUnquotedCommentStart(raw)
  const valuePart = commentIdx === -1 ? raw : raw.slice(0, commentIdx)
  const commentPart = commentIdx === -1 ? '' : raw.slice(commentIdx)

  let rest = valuePart
  const leadSpaces = rest.match(/^[ \t]+/)?.[0] ?? ''
  if (leadSpaces.length > 0) {
    pushToken(tokens, 'plain', leadSpaces)
    rest = rest.slice(leadSpaces.length)
  }

  const tagMatch = rest.match(/^(!opt(?:ional)?)(?=[ \t]|$)/i)
  if (tagMatch) {
    pushToken(tokens, 'tag', tagMatch[1])
    rest = rest.slice(tagMatch[1].length)
    const afterTagSpaces = rest.match(/^[ \t]+/)?.[0] ?? ''
    if (afterTagSpaces.length > 0) {
      pushToken(tokens, 'plain', afterTagSpaces)
      rest = rest.slice(afterTagSpaces.length)
    }
  }

  if (rest.length > 0) {
    const trimmed = rest.trimEnd()
    const trailing = rest.slice(trimmed.length)

    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      tokenizeFlow(trimmed, tokens)
    } else {
      let body = trimmed
      let trailingComma = ''
      if (trimmed.endsWith(',') && trimmed.length > 1) {
        const candidate = trimmed.slice(0, -1)
        const isJsonScalar =
          (candidate.startsWith('"') && candidate.endsWith('"')) ||
          (candidate.startsWith("'") && candidate.endsWith("'")) ||
          BOOLEAN_PATTERN.test(candidate) ||
          NULL_PATTERN.test(candidate) ||
          NUMBER_PATTERN.test(candidate)
        if (isJsonScalar) {
          body = candidate
          trailingComma = ','
        }
      }

      if (body.startsWith('"') || body.startsWith("'")) {
        pushToken(tokens, isRefTarget ? 'refValue' : 'string', body)
      } else if (isRefTarget) {
        pushToken(tokens, 'refValue', body)
      } else if (body === '|' || body === '>' || body === '|-' || body === '>-') {
        pushToken(tokens, 'punctuation', body)
      } else if (BOOLEAN_PATTERN.test(body)) {
        pushToken(tokens, 'boolean', body)
      } else if (NULL_PATTERN.test(body)) {
        pushToken(tokens, 'null', body)
      } else if (NUMBER_PATTERN.test(body)) {
        pushToken(tokens, 'number', body)
      } else {
        pushToken(tokens, 'string', body)
      }

      pushToken(tokens, 'punctuation', trailingComma)
    }

    pushToken(tokens, 'plain', trailing)
  }

  pushToken(tokens, 'comment', commentPart)
}

export function findMappingColonIndex(text: string): number {
  let quote: '"' | "'" | null = null
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if (quote === '"') {
      if (ch === '\\') {
        i += 1
      } else if (ch === '"') {
        quote = null
      }
      continue
    }
    if (quote === "'") {
      if (ch === "'") {
        if (text[i + 1] === "'") {
          i += 1
        } else {
          quote = null
        }
      }
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      continue
    }
    if (ch === '#' && (i === 0 || text[i - 1] === ' ' || text[i - 1] === '\t')) {
      return -1
    }
    if (ch === ':') {
      const next = text[i + 1]
      if (next === undefined || next === ' ' || next === '\t') {
        return i
      }
    }
  }
  return -1
}

export function tokenizeYamlLine(line: string): HighlightToken[] {
  if (line.length === 0) return []
  const tokens: HighlightToken[] = []

  const indent = line.match(/^[ \t]*/)?.[0] ?? ''
  pushToken(tokens, 'plain', indent)
  let rest = line.slice(indent.length)

  if (rest.length === 0) return tokens

  if (rest.startsWith('#')) {
    pushToken(tokens, 'comment', rest)
    return tokens
  }

  if (
    rest.startsWith('{') ||
    rest.startsWith('}') ||
    rest.startsWith('[') ||
    rest.startsWith(']')
  ) {
    tokenizeFlow(rest, tokens)
    return tokens
  }

  const listMatch = rest.match(/^(-)([ \t]+|$)/)
  if (listMatch) {
    pushToken(tokens, 'punctuation', listMatch[1])
    pushToken(tokens, 'plain', listMatch[2])
    rest = rest.slice(listMatch[0].length)
    if (rest.length === 0) return tokens
    if (rest.startsWith('#')) {
      pushToken(tokens, 'comment', rest)
      return tokens
    }
  }

  // Optional tag placed before the key (e.g. "!opt nickname: Ada")
  let keyPart = rest
  const keyTagMatch = rest.match(/^(!opt(?:ional)?)([ \t]+)/i)
  if (keyTagMatch && findMappingColonIndex(rest.slice(keyTagMatch[0].length)) > 0) {
    pushToken(tokens, 'tag', keyTagMatch[1])
    pushToken(tokens, 'plain', keyTagMatch[2])
    keyPart = rest.slice(keyTagMatch[0].length)
  }

  const colonIdx = findMappingColonIndex(keyPart)
  if (colonIdx > 0) {
    const rawKey = keyPart.slice(0, colonIdx)
    const afterColon = keyPart.slice(colonIdx + 1)
    const trimmedKey = rawKey.trim()
    const unquotedKey = trimmedKey.replace(/^["']|["']$/g, '')
    const isRefKey = unquotedKey === '$ref'

    pushToken(tokens, isRefKey ? 'refKey' : 'key', rawKey)
    pushToken(tokens, 'punctuation', ':')
    tokenizeScalarOrFlowValue(afterColon, tokens, isRefKey)
    return tokens
  }

  tokenizeScalarOrFlowValue(rest, tokens, false)
  return tokens
}

export function tokenizeYamlLines(text: string): HighlightToken[][] {
  return text.split('\n').map((line) => tokenizeYamlLine(line))
}
