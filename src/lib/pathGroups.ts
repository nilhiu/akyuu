import { getPathKeys } from './openapi'

export interface PathTreeLeaf {
  kind: 'path'
  path: string
  label: string
}

export interface PathTreeGroup {
  kind: 'group'
  prefix: string
  segments: string[]
  label: string
  exactPath?: string
  pathCount: number
  paths: string[]
  children: PathTreeNode[]
}

export type PathTreeNode = PathTreeGroup | PathTreeLeaf

export type GroupRenamePlan =
  | { ok: true; changed: false }
  | { ok: true; changed: true; nextPrefix: string; renames: Map<string, string> }
  | { ok: false; reason: 'empty' | 'duplicate' | 'missing' }

interface TrieNode {
  segment: string
  exactPaths: string[]
  children: Map<string, TrieNode>
  totalPaths: number
}

export function splitPathSegments(path: string): string[] {
  return path.split('/').filter((segment) => segment.length > 0)
}

export function normalizeGroupPrefix(input: string): string | null {
  const trimmed = input.trim()
  if (!trimmed) return null
  const segments = splitPathSegments(trimmed)
  return segments.length === 0 ? '/' : `/${segments.join('/')}`
}

export function startsWithSegments(
  pathSegments: string[],
  prefixSegments: string[],
): boolean {
  if (prefixSegments.length === 0 || pathSegments.length < prefixSegments.length) {
    return false
  }
  for (let i = 0; i < prefixSegments.length; i += 1) {
    if (pathSegments[i] !== prefixSegments[i]) {
      return false
    }
  }
  return true
}

export function getGroupPaths(paths: string[], prefix: string): string[] {
  const prefixSegments = splitPathSegments(prefix)
  if (prefixSegments.length === 0) return []
  return paths.filter((path) => startsWithSegments(splitPathSegments(path), prefixSegments))
}

function formatRelativePathLabel(path: string, parentSegments: string[]): string {
  if (parentSegments.length === 0) return path
  const pathSegments = splitPathSegments(path)
  const canonical = pathSegments.length === 0 ? '/' : `/${pathSegments.join('/')}`
  // Keep non-canonical keys (trailing/double slashes, missing leading slash) visible verbatim
  if (path !== canonical) {
    return path
  }
  const rest = pathSegments.slice(parentSegments.length)
  return rest.length === 0 ? '/' : `/${rest.join('/')}`
}

function collectSubtreePaths(node: TrieNode, out: string[] = []): string[] {
  out.push(...node.exactPaths)
  for (const child of node.children.values()) {
    collectSubtreePaths(child, out)
  }
  return out
}

function convertChildNode(node: TrieNode, parentSegments: string[]): PathTreeNode {
  // Single-path subtrees render directly as leaves instead of 1-item wrapper groups
  if (node.totalPaths === 1) {
    const singlePath = collectSubtreePaths(node)[0]
    return {
      kind: 'path',
      path: singlePath,
      label: formatRelativePathLabel(singlePath, parentSegments),
    }
  }

  // Compact single-child chains that hold no exact paths at intermediate segments
  const localSegments = [node.segment]
  let current = node
  while (current.exactPaths.length === 0 && current.children.size === 1) {
    const onlyChild = current.children.values().next().value!
    localSegments.push(onlyChild.segment)
    current = onlyChild
  }

  const fullSegments = [...parentSegments, ...localSegments]
  const prefix = `/${fullSegments.join('/')}`
  const label = `/${localSegments.join('/')}`

  let exactPath: string | undefined
  const children: PathTreeNode[] = []
  for (const candidate of current.exactPaths) {
    if (candidate === prefix && exactPath === undefined) {
      exactPath = candidate
    } else {
      children.push({
        kind: 'path',
        path: candidate,
        label: formatRelativePathLabel(candidate, fullSegments),
      })
    }
  }
  for (const child of current.children.values()) {
    children.push(convertChildNode(child, fullSegments))
  }

  return {
    kind: 'group',
    prefix,
    segments: fullSegments,
    label,
    ...(exactPath !== undefined ? { exactPath } : {}),
    pathCount: current.totalPaths,
    paths: collectSubtreePaths(current),
    children,
  }
}

export function buildPathTree(paths: string[]): PathTreeNode[] {
  const root: TrieNode = {
    segment: '',
    exactPaths: [],
    children: new Map(),
    totalPaths: 0,
  }

  for (const path of paths) {
    const segments = splitPathSegments(path)
    let node = root
    node.totalPaths += 1
    for (const seg of segments) {
      let child = node.children.get(seg)
      if (!child) {
        child = {
          segment: seg,
          exactPaths: [],
          children: new Map(),
          totalPaths: 0,
        }
        node.children.set(seg, child)
      }
      node = child
      node.totalPaths += 1
    }
    node.exactPaths.push(path)
  }

  const result: PathTreeNode[] = []
  for (const exactPath of root.exactPaths) {
    result.push({
      kind: 'path',
      path: exactPath,
      label: exactPath,
    })
  }
  for (const child of root.children.values()) {
    result.push(convertChildNode(child, []))
  }
  return result
}

export function planGroupPrefixRename(
  paths: Record<string, unknown>,
  oldPrefix: string,
  nextPrefixInput: string,
): GroupRenamePlan {
  const normalizedNext = normalizeGroupPrefix(nextPrefixInput)
  if (normalizedNext === null) {
    return { ok: false, reason: 'empty' }
  }

  const oldSegments = splitPathSegments(oldPrefix)
  if (oldSegments.length === 0) {
    return { ok: false, reason: 'missing' }
  }

  const allKeys = Object.keys(paths)
  const matchingKeys = getPathKeys(paths).filter((key) =>
    startsWithSegments(splitPathSegments(key), oldSegments),
  )
  if (matchingKeys.length === 0) {
    return { ok: false, reason: 'missing' }
  }

  const normalizedOld = `/${oldSegments.join('/')}`
  if (normalizedNext === normalizedOld) {
    return { ok: true, changed: false }
  }

  const nextSegments = splitPathSegments(normalizedNext)
  const matchingSet = new Set(matchingKeys)
  const seenTargets = new Set<string>()
  for (const key of allKeys) {
    if (!matchingSet.has(key)) {
      seenTargets.add(key)
    }
  }

  const renames = new Map<string, string>()
  for (const key of matchingKeys) {
    const tail = splitPathSegments(key).slice(oldSegments.length)
    const combined = [...nextSegments, ...tail]
    const target = combined.length === 0 ? '/' : `/${combined.join('/')}`
    if (seenTargets.has(target)) {
      return { ok: false, reason: 'duplicate' }
    }
    seenTargets.add(target)
    renames.set(key, target)
  }

  return { ok: true, changed: true, nextPrefix: normalizedNext, renames }
}
