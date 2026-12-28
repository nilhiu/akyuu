import { current } from 'immer'
import { temporal, type TemporalState } from 'zundo'
import { useStore } from 'zustand'
import { createStore, type StoreApi } from 'zustand/vanilla'
import { immer } from 'zustand/middleware/immer'
import {
  DEFAULT_MEDIA_TYPE,
  createStarterDocument,
  extractPathParameterNames,
  getPathKeys,
  getPathMethods,
  getSchemaAtOwner,
  getTemplateEntries,
  isPlainRecord,
  nextUniqueKey,
  nextUniquePath,
  parseSchemaRef,
  preserveUnknownSchemaKeys,
  renameObjectKey,
  rewriteSchemaRefs,
  schemaRef,
  syncPathItemParameters,
  type FieldType,
  type HttpMethod,
  type OpenApiDocument,
  type OperationParameterLocation,
  type ParameterLocation,
  type PathItemObject,
  type SchemaObject,
  type SchemaOwner,
} from './openapi'
import {
  getGroupPaths,
  planGroupPrefixRename,
} from './pathGroups'
import {
  parseSchemaYaml,
  preserveSchemaMetadata,
  suggestRefFieldName,
  type ParseSchemaYamlResult,
} from './schemaYaml'
import {
  getBrowserStorage,
  loadDraftFromStorage,
  saveDraftToStorage,
  type StorageLike,
} from './storage'

export type RenameResult =
  | { ok: true }
  | { ok: false; reason: 'empty' | 'duplicate' | 'missing' }

export type ActiveView = 'path' | 'template'

export interface DraftStoreState {
  doc: OpenApiDocument
  activeView: ActiveView
  selectedPath: string | null
  selectedMethod: HttpMethod | null
  selectedTemplate: string | null
  corruptDraftRaw: string | null
  storageError: string | null

  // History & drag batching
  flushTypingBatch: () => void
  pauseHistoryForDrag: () => void
  resumeHistoryAfterDrag: () => void
  undo: () => void
  redo: () => void

  // Selection & recovery
  selectPath: (path: string) => void
  selectMethod: (method: HttpMethod) => void
  selectTemplate: (name: string) => void
  resetCorruptStorage: () => void
  importDocument: (nextDoc: OpenApiDocument) => void

  // API info
  setApiInfo: (patch: { title?: string; version?: string; description?: string }) => void

  // Paths
  addPath: (desiredPath?: string) => string
  renamePath: (oldPath: string, nextPath: string) => RenameResult
  renamePathGroup: (oldPrefix: string, nextPrefix: string) => RenameResult
  updatePathMeta: (path: string, patch: { summary?: string; description?: string }) => void
  updatePathParameter: (
    path: string,
    name: string,
    patch: { description?: string; schemaType?: FieldType },
  ) => void
  deletePath: (path: string) => void
  deletePathGroup: (prefix: string) => void

  // Operations (Methods)
  addMethod: (path: string, method: HttpMethod) => void
  deleteMethod: (path: string, method: HttpMethod) => void
  updateOperationMeta: (
    path: string,
    method: HttpMethod,
    patch: { summary?: string; operationId?: string; description?: string },
  ) => void

  // Request parameters
  addParameter: (path: string, method: HttpMethod, location: OperationParameterLocation) => void
  updateParameter: (
    path: string,
    method: HttpMethod,
    index: number,
    patch: {
      name?: string
      in?: ParameterLocation
      required?: boolean
      description?: string
      schemaType?: FieldType
    },
  ) => void
  removeParameter: (path: string, method: HttpMethod, index: number) => void

  // Request body
  ensureRequestBody: (path: string, method: HttpMethod, mediaType?: string) => void
  updateRequestBodyMeta: (
    path: string,
    method: HttpMethod,
    patch: { required?: boolean; description?: string },
  ) => void
  renameRequestMediaType: (
    path: string,
    method: HttpMethod,
    oldMediaType: string,
    nextMediaType: string,
  ) => RenameResult
  removeRequestBody: (path: string, method: HttpMethod) => void

  // Responses
  addResponse: (path: string, method: HttpMethod, statusCode?: string) => string
  renameResponseStatus: (
    path: string,
    method: HttpMethod,
    oldStatus: string,
    nextStatus: string,
  ) => RenameResult
  updateResponseMeta: (
    path: string,
    method: HttpMethod,
    statusCode: string,
    patch: { description?: string },
  ) => void
  deleteResponse: (path: string, method: HttpMethod, statusCode: string) => void
  renameResponseMediaType: (
    path: string,
    method: HttpMethod,
    statusCode: string,
    oldMediaType: string,
    nextMediaType: string,
  ) => RenameResult
  removeResponseBody: (path: string, method: HttpMethod, statusCode: string) => void

  // Response headers
  addResponseHeader: (
    path: string,
    method: HttpMethod,
    statusCode: string,
    headerName?: string,
  ) => string
  renameResponseHeader: (
    path: string,
    method: HttpMethod,
    statusCode: string,
    oldName: string,
    nextName: string,
  ) => RenameResult
  updateResponseHeader: (
    path: string,
    method: HttpMethod,
    statusCode: string,
    headerName: string,
    patch: { required?: boolean; description?: string; schemaType?: FieldType },
  ) => void
  removeResponseHeader: (
    path: string,
    method: HttpMethod,
    statusCode: string,
    headerName: string,
  ) => void

  // Unified schemas & $ref operations (Request body, Response body, Templates)
  applySchemaYaml: (owner: SchemaOwner, yamlText: string) => ParseSchemaYamlResult
  insertSchemaRefField: (owner: SchemaOwner, templateName: string) => string | null
  linkSchemaRef: (owner: SchemaOwner, templateName: string) => void
  detachSchemaRef: (owner: SchemaOwner) => void
  clearSchemaRef: (owner: SchemaOwner) => void

  // Schema templates (components.schemas)
  addTemplate: (desiredName?: string) => string
  renameTemplate: (oldName: string, nextName: string) => RenameResult
  updateTemplateDescription: (name: string, description: string) => void
  deleteTemplate: (name: string) => void
  recreateMissingTemplate: (name: string) => void
}

type TrackedSlice = { doc: OpenApiDocument }

export type DraftStoreApi = StoreApi<DraftStoreState> & {
  temporal: StoreApi<TemporalState<TrackedSlice>>
}

export interface CreateDraftStoreOptions {
  initialDoc?: OpenApiDocument
  storage?: StorageLike
}

function initialSelection(doc: OpenApiDocument): {
  selectedPath: string | null
  selectedMethod: HttpMethod | null
} {
  const firstPath = getPathKeys(doc.paths)[0] ?? null
  const firstMethod = firstPath ? (getPathMethods(doc.paths[firstPath])[0] ?? null) : null
  return { selectedPath: firstPath, selectedMethod: firstMethod }
}

function findRestoredKey(
  prevKeys: string[],
  nextKeys: string[],
  prevSelected: string | null,
): string | null {
  if (!prevSelected) return null
  const prevSet = new Set(prevKeys)
  const prevIndex = prevKeys.indexOf(prevSelected)
  if (prevIndex >= 0 && prevIndex < nextKeys.length && !prevSet.has(nextKeys[prevIndex])) {
    return nextKeys[prevIndex]
  }
  return nextKeys.find((key) => !prevSet.has(key)) ?? null
}

function reconcileSelection(
  state: DraftStoreState,
  history?: { prevPaths: string[]; prevTemplates: string[] },
) {
  const pathKeys = getPathKeys(state.doc.paths)
  if (!state.selectedPath || !pathKeys.includes(state.selectedPath)) {
    state.selectedPath =
      (history && findRestoredKey(history.prevPaths, pathKeys, state.selectedPath)) ??
      pathKeys[0] ??
      null
  }
  const activePathItem = state.selectedPath ? state.doc.paths[state.selectedPath] : undefined
  if (!isPlainRecord(activePathItem)) {
    state.selectedMethod = null
  } else {
    const methods = getPathMethods(activePathItem)
    if (!state.selectedMethod || !methods.includes(state.selectedMethod)) {
      state.selectedMethod = methods[0] ?? null
    }
  }
  const templateKeys = getTemplateEntries(state.doc).map(([name]) => name)
  if (state.selectedTemplate && !templateKeys.includes(state.selectedTemplate)) {
    const returnedToPaths = Boolean(history && history.prevPaths.length === 0 && pathKeys.length > 0)
    const restored =
      !returnedToPaths && history
        ? findRestoredKey(history.prevTemplates, templateKeys, state.selectedTemplate)
        : null
    if (restored) {
      state.selectedTemplate = restored
    } else {
      state.selectedTemplate = null
      if (state.activeView === 'template') {
        state.activeView = 'path'
      }
    }
  }
}

type ExampleUpdate = { hasExample: true; example: unknown } | { hasExample: false }

function setSchemaAndExampleAtOwner(
  doc: OpenApiDocument,
  owner: SchemaOwner,
  nextSchema: SchemaObject,
  exampleUpdate?: ExampleUpdate,
) {
  if (owner.kind === 'template') {
    doc.components ??= {}
    doc.components.schemas ??= {}
    const copy: SchemaObject = { ...nextSchema }
    if (exampleUpdate) {
      if (exampleUpdate.hasExample) {
        copy.examples = [exampleUpdate.example]
      } else {
        delete copy.examples
      }
    }
    doc.components.schemas[owner.name] = copy
    return
  }

  const op = doc.paths[owner.path]?.[owner.method]
  if (!op) return

  if (owner.kind === 'request') {
    op.requestBody ??= {}
    op.requestBody.content ??= {}
    op.requestBody.content[owner.mediaType] ??= {}
    const mediaObj = op.requestBody.content[owner.mediaType]
    mediaObj.schema = nextSchema
    if (exampleUpdate) {
      if (exampleUpdate.hasExample) {
        mediaObj.example = exampleUpdate.example
      } else {
        delete mediaObj.example
      }
    }
    return
  }

  op.responses ??= {}
  op.responses[owner.statusCode] ??= { description: '' }
  const response = op.responses[owner.statusCode]
  response.content ??= {}
  response.content[owner.mediaType] ??= {}
  const mediaObj = response.content[owner.mediaType]
  mediaObj.schema = nextSchema
  if (exampleUpdate) {
    if (exampleUpdate.hasExample) {
      mediaObj.example = exampleUpdate.example
    } else {
      delete mediaObj.example
    }
  }
}

function clearExampleAtOwner(doc: OpenApiDocument, owner: SchemaOwner) {
  if (owner.kind === 'template') {
    const schema = doc.components?.schemas?.[owner.name]
    if (schema) delete schema.examples
    return
  }
  const op = doc.paths[owner.path]?.[owner.method]
  if (!op) return
  if (owner.kind === 'request') {
    const mediaObj = op.requestBody?.content?.[owner.mediaType]
    if (mediaObj) delete mediaObj.example
    return
  }
  const mediaObj = op.responses?.[owner.statusCode]?.content?.[owner.mediaType]
  if (mediaObj) delete mediaObj.example
}

function clearSchemaAndExampleAtOwner(doc: OpenApiDocument, owner: SchemaOwner) {
  if (owner.kind === 'template') {
    const existing = doc.components?.schemas?.[owner.name]
    if (!existing) return
    doc.components!.schemas![owner.name] = {
      ...preserveSchemaMetadata(existing),
      type: 'object',
      properties: {},
    }
    return
  }

  const op = doc.paths[owner.path]?.[owner.method]
  if (!op) return

  if (owner.kind === 'request') {
    const mediaObj = op.requestBody?.content?.[owner.mediaType]
    if (!mediaObj) return
    delete mediaObj.schema
    delete mediaObj.example
    if (owner.mediaType === DEFAULT_MEDIA_TYPE && Object.keys(mediaObj).length === 0) {
      delete op.requestBody!.content![owner.mediaType]
      if (Object.keys(op.requestBody!.content!).length === 0) {
        delete op.requestBody!.content
      }
      if (Object.keys(op.requestBody!).length === 0) {
        delete op.requestBody
      }
    }
    return
  }

  const response = op.responses?.[owner.statusCode]
  const mediaObj = response?.content?.[owner.mediaType]
  if (!mediaObj) return
  delete mediaObj.schema
  delete mediaObj.example
  if (owner.mediaType === DEFAULT_MEDIA_TYPE && Object.keys(mediaObj).length === 0) {
    delete response!.content![owner.mediaType]
    if (Object.keys(response!.content!).length === 0) {
      delete response!.content
    }
  }
}

function setOptionalString(
  target: Record<string, unknown>,
  key: string,
  value: string | undefined,
) {
  if (value === undefined) return
  if (value === '') {
    delete target[key]
  } else {
    target[key] = value
  }
}

export function createDraftStore(options: CreateDraftStoreOptions = {}): DraftStoreApi {
  const storage = options.storage
  let bootDoc = options.initialDoc
  let corruptDraftRaw: string | null = null
  let storageError: string | null = null

  if (!bootDoc) {
    if (storage) {
      const loaded = loadDraftFromStorage(storage)
      if (loaded.status === 'loaded') {
        bootDoc = loaded.doc
      } else if (loaded.status === 'corrupt') {
        bootDoc = createStarterDocument()
        corruptDraftRaw = loaded.raw
        storageError = loaded.error
      } else if (loaded.status === 'unavailable') {
        bootDoc = createStarterDocument()
        storageError = loaded.error
      } else {
        bootDoc = createStarterDocument()
      }
    } else {
      bootDoc = createStarterDocument()
    }
  }

  const initial = initialSelection(bootDoc)
  let storeRef: DraftStoreApi | null = null
  let inTypingBatch = false
  let dragPaused = false
  let typingTimer: ReturnType<typeof setTimeout> | null = null

  const clearTypingTimer = () => {
    if (typingTimer !== null) {
      clearTimeout(typingTimer)
      typingTimer = null
    }
  }

  const flushTypingBatch = () => {
    clearTypingTimer()
    if (inTypingBatch) {
      inTypingBatch = false
      if (!dragPaused) {
        storeRef?.temporal.getState().resume()
      }
    }
  }

  const store = createStore<DraftStoreState>()(
    temporal(
      immer((set, get) => {
        const mutateDoc = (recipe: (state: DraftStoreState) => void) => {
          flushTypingBatch()
          set(recipe)
        }

        const mutateDocBatched = (recipe: (state: DraftStoreState) => void) => {
          if (!inTypingBatch) {
            const prevDoc = get().doc
            set(recipe)
            if (get().doc !== prevDoc) {
              inTypingBatch = true
              storeRef?.temporal.getState().pause()
            }
          } else {
            set(recipe)
          }

          if (inTypingBatch) {
            clearTypingTimer()
            typingTimer = setTimeout(() => {
              flushTypingBatch()
            }, 600)
          }
        }

        return {
          doc: bootDoc,
          activeView: 'path',
          selectedPath: initial.selectedPath,
          selectedMethod: initial.selectedMethod,
          selectedTemplate: null,
          corruptDraftRaw,
          storageError,

          flushTypingBatch,

          pauseHistoryForDrag: () => {
            flushTypingBatch()
            if (!dragPaused) {
              dragPaused = true
              storeRef?.temporal.getState().pause()
            }
          },

          resumeHistoryAfterDrag: () => {
            if (dragPaused) {
              dragPaused = false
              if (!inTypingBatch) {
                storeRef?.temporal.getState().resume()
              }
            }
          },

          undo: () => {
            flushTypingBatch()
            const prevDoc = get().doc
            const history = {
              prevPaths: getPathKeys(prevDoc.paths),
              prevTemplates: getTemplateEntries(prevDoc).map(([name]) => name),
            }
            storeRef?.temporal.getState().undo()
            set((state) => {
              reconcileSelection(state, history)
            })
          },

          redo: () => {
            flushTypingBatch()
            const prevDoc = get().doc
            const history = {
              prevPaths: getPathKeys(prevDoc.paths),
              prevTemplates: getTemplateEntries(prevDoc).map(([name]) => name),
            }
            storeRef?.temporal.getState().redo()
            set((state) => {
              reconcileSelection(state, history)
            })
          },

          selectPath: (path) => {
            set((state) => {
              if (!isPlainRecord(state.doc.paths[path])) return
              state.activeView = 'path'
              state.selectedPath = path
              const methods = getPathMethods(state.doc.paths[path])
              if (!state.selectedMethod || !methods.includes(state.selectedMethod)) {
                state.selectedMethod = methods[0] ?? null
              }
            })
          },

          selectMethod: (method) => {
            set((state) => {
              if (!state.selectedPath) return
              const pathItem = state.doc.paths[state.selectedPath]
              if (!isPlainRecord(pathItem) || !isPlainRecord(pathItem[method])) return
              state.activeView = 'path'
              state.selectedMethod = method
            })
          },

          selectTemplate: (name) => {
            set((state) => {
              if (!isPlainRecord(state.doc.components?.schemas?.[name])) return
              state.activeView = 'template'
              state.selectedTemplate = name
            })
          },

          resetCorruptStorage: () => {
            const currentDoc = get().doc
            if (storage) {
              const saved = saveDraftToStorage(currentDoc, storage)
              set((state) => {
                state.corruptDraftRaw = null
                state.storageError = saved.ok ? null : saved.error
              })
            } else {
              set((state) => {
                state.corruptDraftRaw = null
                state.storageError = null
              })
            }
          },

          importDocument: (nextDoc) => {
            mutateDoc((state) => {
              state.doc = nextDoc
              const firstPath = getPathKeys(nextDoc.paths)[0] ?? null
              if (firstPath) {
                state.activeView = 'path'
                state.selectedPath = firstPath
                state.selectedMethod = getPathMethods(nextDoc.paths[firstPath])[0] ?? null
                state.selectedTemplate = null
                return
              }
              const firstTemplate = getTemplateEntries(nextDoc)[0]?.[0] ?? null
              if (firstTemplate) {
                state.activeView = 'template'
                state.selectedPath = null
                state.selectedMethod = null
                state.selectedTemplate = firstTemplate
                return
              }
              state.activeView = 'path'
              state.selectedPath = null
              state.selectedMethod = null
              state.selectedTemplate = null
            })
          },

          setApiInfo: (patch) => {
            mutateDocBatched((state) => {
              if (patch.title !== undefined) state.doc.info.title = patch.title
              if (patch.version !== undefined) state.doc.info.version = patch.version
              setOptionalString(state.doc.info, 'description', patch.description)
            })
          },

          addPath: (desiredPath) => {
            let created = ''
            mutateDoc((state) => {
              const trimmed = desiredPath?.trim()
              created =
                trimmed && trimmed.length > 0
                  ? nextUniquePath(state.doc.paths, trimmed)
                  : nextUniquePath(state.doc.paths)
              const pathItem: PathItemObject = {}
              syncPathItemParameters(pathItem, created)
              state.doc.paths[created] = pathItem
              state.activeView = 'path'
              state.selectedPath = created
              state.selectedMethod = null
            })
            return created
          },

          renamePath: (oldPath, nextPath) => {
            const trimmed = nextPath.trim()
            if (!trimmed) return { ok: false, reason: 'empty' }
            const current = get().doc.paths
            if (!current[oldPath]) return { ok: false, reason: 'missing' }
            if (trimmed === oldPath) return { ok: true }
            if (Object.prototype.hasOwnProperty.call(current, trimmed)) {
              return { ok: false, reason: 'duplicate' }
            }
            mutateDoc((state) => {
              state.doc.paths = renameObjectKey(state.doc.paths, oldPath, trimmed)
              const pathItem = state.doc.paths[trimmed]
              if (pathItem) {
                syncPathItemParameters(pathItem, trimmed)
              }
              if (state.selectedPath === oldPath) {
                state.selectedPath = trimmed
              }
            })
            return { ok: true }
          },

          renamePathGroup: (oldPrefix, nextPrefix) => {
            const plan = planGroupPrefixRename(get().doc.paths, oldPrefix, nextPrefix)
            if (!plan.ok) return { ok: false, reason: plan.reason }
            if (!plan.changed) return { ok: true }
            mutateDoc((state) => {
              const nextPaths: Record<string, PathItemObject> = {}
              for (const [key, value] of Object.entries(state.doc.paths)) {
                const targetKey = plan.renames.get(key) ?? key
                nextPaths[targetKey] = value
              }
              state.doc.paths = nextPaths
              for (const targetKey of plan.renames.values()) {
                const pathItem = state.doc.paths[targetKey]
                if (pathItem) {
                  syncPathItemParameters(pathItem, targetKey)
                }
              }
              if (state.selectedPath && plan.renames.has(state.selectedPath)) {
                state.selectedPath = plan.renames.get(state.selectedPath)!
              }
            })
            return { ok: true }
          },

          updatePathMeta: (path, patch) => {
            mutateDocBatched((state) => {
              const pathItem = state.doc.paths[path]
              if (!pathItem) return
              setOptionalString(pathItem, 'summary', patch.summary)
              setOptionalString(pathItem, 'description', patch.description)
            })
          },

          updatePathParameter: (path, name, patch) => {
            const isTextOnly = patch.schemaType === undefined
            const run = isTextOnly ? mutateDocBatched : mutateDoc
            run((state) => {
              const pathItem = state.doc.paths[path]
              if (!pathItem) return
              if (!extractPathParameterNames(path).includes(name)) return

              const findParam = () =>
                pathItem.parameters?.find(
                  (entry) =>
                    isPlainRecord(entry) &&
                    !entry.$ref &&
                    entry.in === 'path' &&
                    entry.name === name,
                )

              let param = findParam()
              if (!param) {
                syncPathItemParameters(pathItem, path)
                param = findParam()
              }
              if (!param) return

              param.required = true
              setOptionalString(param, 'description', patch.description)
              if (patch.schemaType !== undefined) {
                param.schema ??= {}
                delete param.schema.$ref
                param.schema.type = patch.schemaType
              }
            })
          },

          deletePath: (path) => {
            mutateDoc((state) => {
              if (!state.doc.paths[path]) return
              delete state.doc.paths[path]
              reconcileSelection(state)
            })
          },

          deletePathGroup: (prefix) => {
            const targets = getGroupPaths(Object.keys(get().doc.paths), prefix)
            if (targets.length === 0) return
            mutateDoc((state) => {
              for (const path of targets) {
                delete state.doc.paths[path]
              }
              reconcileSelection(state)
            })
          },

          addMethod: (path, method) => {
            mutateDoc((state) => {
              const pathItem = state.doc.paths[path]
              if (!pathItem) return
              if (!pathItem[method]) {
                pathItem[method] = {
                  responses: {
                    '200': { description: 'OK' },
                  },
                }
              }
              state.activeView = 'path'
              state.selectedPath = path
              state.selectedMethod = method
            })
          },

          deleteMethod: (path, method) => {
            mutateDoc((state) => {
              const pathItem = state.doc.paths[path]
              if (!pathItem || !pathItem[method]) return
              delete pathItem[method]
              reconcileSelection(state)
            })
          },

          updateOperationMeta: (path, method, patch) => {
            mutateDocBatched((state) => {
              const op = state.doc.paths[path]?.[method]
              if (!op) return
              setOptionalString(op, 'summary', patch.summary)
              setOptionalString(op, 'operationId', patch.operationId)
              setOptionalString(op, 'description', patch.description)
            })
          },

          addParameter: (path, method, location) => {
            mutateDoc((state) => {
              const op = state.doc.paths[path]?.[method]
              if (!op) return
              op.parameters ??= []
              const existingNames = new Set(op.parameters.map((param) => param.name))
              const base =
                location === 'header' ? 'X-Header' : location === 'cookie' ? 'session' : 'param'
              let candidate = base
              let index = 2
              while (existingNames.has(candidate)) {
                candidate = `${base}${index}`
                index += 1
              }
              op.parameters.push({
                name: candidate,
                in: location,
                required: false,
                schema: { type: 'string' },
              })
            })
          },

          updateParameter: (path, method, index, patch) => {
            const isTextOnly =
              patch.in === undefined && patch.required === undefined && patch.schemaType === undefined
            const run = isTextOnly ? mutateDocBatched : mutateDoc
            run((state) => {
              const param = state.doc.paths[path]?.[method]?.parameters?.[index]
              if (!param) return
              if (patch.name !== undefined) param.name = patch.name
              if (patch.in !== undefined) {
                param.in = patch.in
                if (patch.in === 'path') {
                  param.required = true
                }
              }
              if (patch.required !== undefined) param.required = patch.required
              setOptionalString(param, 'description', patch.description)
              if (patch.schemaType !== undefined) {
                param.schema ??= {}
                param.schema.type = patch.schemaType
              }
            })
          },

          removeParameter: (path, method, index) => {
            mutateDoc((state) => {
              const op = state.doc.paths[path]?.[method]
              if (!op?.parameters || index < 0 || index >= op.parameters.length) return
              op.parameters.splice(index, 1)
              if (op.parameters.length === 0) {
                delete op.parameters
              }
            })
          },

          ensureRequestBody: (path, method, mediaType = DEFAULT_MEDIA_TYPE) => {
            mutateDoc((state) => {
              const op = state.doc.paths[path]?.[method]
              if (!op) return
              op.requestBody ??= {}
              op.requestBody.content ??= {}
              op.requestBody.content[mediaType] ??= {
                schema: { type: 'object', properties: {} },
              }
            })
          },

          updateRequestBodyMeta: (path, method, patch) => {
            const isTextOnly = patch.required === undefined
            const run = isTextOnly ? mutateDocBatched : mutateDoc
            run((state) => {
              const op = state.doc.paths[path]?.[method]
              if (!op) return
              op.requestBody ??= {}
              if (patch.required !== undefined) {
                if (patch.required) {
                  op.requestBody.required = true
                } else {
                  delete op.requestBody.required
                }
              }
              setOptionalString(op.requestBody, 'description', patch.description)
            })
          },

          renameRequestMediaType: (path, method, oldMediaType, nextMediaType) => {
            const trimmed = nextMediaType.trim()
            if (!trimmed) return { ok: false, reason: 'empty' }
            const content = get().doc.paths[path]?.[method]?.requestBody?.content
            if (!content || !content[oldMediaType]) return { ok: false, reason: 'missing' }
            if (trimmed === oldMediaType) return { ok: true }
            if (Object.prototype.hasOwnProperty.call(content, trimmed)) {
              return { ok: false, reason: 'duplicate' }
            }
            mutateDoc((state) => {
              const body = state.doc.paths[path]?.[method]?.requestBody
              if (!body?.content) return
              body.content = renameObjectKey(body.content, oldMediaType, trimmed)
            })
            return { ok: true }
          },

          removeRequestBody: (path, method) => {
            mutateDoc((state) => {
              const op = state.doc.paths[path]?.[method]
              if (!op?.requestBody) return
              delete op.requestBody
            })
          },

          addResponse: (path, method, statusCode) => {
            let created = ''
            mutateDoc((state) => {
              const op = state.doc.paths[path]?.[method]
              if (!op) return
              op.responses ??= {}
              const explicit = statusCode?.trim()
              if (explicit) {
                created = explicit
                if (Object.prototype.hasOwnProperty.call(op.responses, explicit)) {
                  return
                }
              } else {
                const candidates = [
                  '200',
                  '201',
                  '204',
                  '400',
                  '401',
                  '403',
                  '404',
                  '422',
                  '500',
                  'default',
                ]
                created =
                  candidates.find((code) => !Object.prototype.hasOwnProperty.call(op.responses, code)) ??
                  nextUniqueKey(op.responses, '200')
              }
              op.responses[created] = {
                description:
                  created === '200'
                    ? 'OK'
                    : created === '201'
                      ? 'Created'
                      : created === '204'
                        ? 'No Content'
                        : created === '400'
                          ? 'Bad Request'
                          : created === '401'
                            ? 'Unauthorized'
                            : created === '403'
                              ? 'Forbidden'
                              : created === '404'
                                ? 'Not Found'
                                : created === '422'
                                  ? 'Unprocessable Entity'
                                  : created === '500'
                                    ? 'Internal Server Error'
                                    : 'Response',
              }
            })
            return created
          },

          renameResponseStatus: (path, method, oldStatus, nextStatus) => {
            const trimmed = nextStatus.trim()
            if (!trimmed) return { ok: false, reason: 'empty' }
            const responses = get().doc.paths[path]?.[method]?.responses
            if (!responses || !responses[oldStatus]) return { ok: false, reason: 'missing' }
            if (trimmed === oldStatus) return { ok: true }
            if (Object.prototype.hasOwnProperty.call(responses, trimmed)) {
              return { ok: false, reason: 'duplicate' }
            }
            mutateDoc((state) => {
              const op = state.doc.paths[path]?.[method]
              if (!op?.responses) return
              op.responses = renameObjectKey(op.responses, oldStatus, trimmed)
            })
            return { ok: true }
          },

          updateResponseMeta: (path, method, statusCode, patch) => {
            mutateDocBatched((state) => {
              const res = state.doc.paths[path]?.[method]?.responses?.[statusCode]
              if (!res) return
              if (patch.description !== undefined) {
                res.description = patch.description
              }
            })
          },

          deleteResponse: (path, method, statusCode) => {
            mutateDoc((state) => {
              const responses = state.doc.paths[path]?.[method]?.responses
              if (!responses || !responses[statusCode]) return
              delete responses[statusCode]
            })
          },

          renameResponseMediaType: (path, method, statusCode, oldMediaType, nextMediaType) => {
            const trimmed = nextMediaType.trim()
            if (!trimmed) return { ok: false, reason: 'empty' }
            const content = get().doc.paths[path]?.[method]?.responses?.[statusCode]?.content
            if (!content || !content[oldMediaType]) return { ok: false, reason: 'missing' }
            if (trimmed === oldMediaType) return { ok: true }
            if (Object.prototype.hasOwnProperty.call(content, trimmed)) {
              return { ok: false, reason: 'duplicate' }
            }
            mutateDoc((state) => {
              const res = state.doc.paths[path]?.[method]?.responses?.[statusCode]
              if (!res?.content) return
              res.content = renameObjectKey(res.content, oldMediaType, trimmed)
            })
            return { ok: true }
          },

          removeResponseBody: (path, method, statusCode) => {
            mutateDoc((state) => {
              const res = state.doc.paths[path]?.[method]?.responses?.[statusCode]
              if (!res?.content) return
              delete res.content
            })
          },

          addResponseHeader: (path, method, statusCode, headerName) => {
            let created = ''
            mutateDoc((state) => {
              const res = state.doc.paths[path]?.[method]?.responses?.[statusCode]
              if (!res) return
              res.headers ??= {}
              created = nextUniqueKey(res.headers, headerName?.trim() || 'X-Header')
              res.headers[created] = {
                schema: { type: 'string' },
              }
            })
            return created
          },

          renameResponseHeader: (path, method, statusCode, oldName, nextName) => {
            const trimmed = nextName.trim()
            if (!trimmed) return { ok: false, reason: 'empty' }
            const headers = get().doc.paths[path]?.[method]?.responses?.[statusCode]?.headers
            if (!headers || !headers[oldName]) return { ok: false, reason: 'missing' }
            if (trimmed === oldName) return { ok: true }
            if (Object.prototype.hasOwnProperty.call(headers, trimmed)) {
              return { ok: false, reason: 'duplicate' }
            }
            mutateDoc((state) => {
              const res = state.doc.paths[path]?.[method]?.responses?.[statusCode]
              if (!res?.headers) return
              res.headers = renameObjectKey(res.headers, oldName, trimmed)
            })
            return { ok: true }
          },

          updateResponseHeader: (path, method, statusCode, headerName, patch) => {
            const isTextOnly = patch.required === undefined && patch.schemaType === undefined
            const run = isTextOnly ? mutateDocBatched : mutateDoc
            run((state) => {
              const header =
                state.doc.paths[path]?.[method]?.responses?.[statusCode]?.headers?.[headerName]
              if (!header) return
              if (patch.required !== undefined) {
                if (patch.required) {
                  header.required = true
                } else {
                  delete header.required
                }
              }
              setOptionalString(header, 'description', patch.description)
              if (patch.schemaType !== undefined) {
                header.schema ??= {}
                header.schema.type = patch.schemaType
              }
            })
          },

          removeResponseHeader: (path, method, statusCode, headerName) => {
            mutateDoc((state) => {
              const res = state.doc.paths[path]?.[method]?.responses?.[statusCode]
              if (!res?.headers || !res.headers[headerName]) return
              delete res.headers[headerName]
              if (Object.keys(res.headers).length === 0) {
                delete res.headers
              }
            })
          },

          applySchemaYaml: (owner, yamlText) => {
            const existing = getSchemaAtOwner(get().doc, owner)
            const parsed = parseSchemaYaml(yamlText, existing)
            if (!parsed.ok) {
              return parsed
            }

            if (parsed.empty) {
              mutateDocBatched((state) => {
                clearSchemaAndExampleAtOwner(state.doc, owner)
              })
              return parsed
            }

            if (owner.kind === 'template' && parsed.schema.$ref === schemaRef(owner.name)) {
              return {
                ok: false,
                error: 'A template cannot reference itself at the root.',
              }
            }

            mutateDocBatched((state) => {
              setSchemaAndExampleAtOwner(
                state.doc,
                owner,
                parsed.schema,
                parsed.hasExample
                  ? { hasExample: true, example: parsed.example }
                  : { hasExample: false },
              )
            })
            return parsed
          },

          insertSchemaRefField: (owner, templateName) => {
            let inserted: string | null = null
            mutateDoc((state) => {
              if (owner.kind === 'template') {
                if (!state.doc.components?.schemas?.[owner.name]) return
              } else if (!state.doc.paths[owner.path]?.[owner.method]) {
                return
              }

              const existing = getSchemaAtOwner(state.doc, owner)
              const refTarget = schemaRef(templateName)

              if (existing && !existing.$ref && existing.type === 'array') {
                existing.items = {
                  ...preserveUnknownSchemaKeys(existing.items),
                  $ref: refTarget,
                }
                clearExampleAtOwner(state.doc, owner)
                inserted = 'items'
                return
              }

              if (
                existing &&
                !existing.$ref &&
                (existing.type === 'object' || isPlainRecord(existing.properties))
              ) {
                existing.type = 'object'
                existing.properties ??= {}
                inserted = nextUniqueKey(
                  existing.properties,
                  suggestRefFieldName(templateName),
                )
                existing.properties[inserted] = { $ref: refTarget }
                existing.required ??= []
                if (!existing.required.includes(inserted)) {
                  existing.required.push(inserted)
                }
                return
              }

              inserted = suggestRefFieldName(templateName)
              setSchemaAndExampleAtOwner(
                state.doc,
                owner,
                {
                  ...preserveSchemaMetadata(existing),
                  type: 'object',
                  properties: {
                    [inserted]: { $ref: refTarget },
                  },
                  required: [inserted],
                },
                { hasExample: false },
              )
            })
            return inserted
          },

          linkSchemaRef: (owner, templateName) => {
            if (owner.kind === 'template' && owner.name === templateName) {
              // Avoid trivial root self-reference on the same template
              return
            }
            mutateDoc((state) => {
              const existing = getSchemaAtOwner(state.doc, owner)
              const nextSchema: SchemaObject = {
                ...preserveSchemaMetadata(existing),
                $ref: schemaRef(templateName),
              }
              setSchemaAndExampleAtOwner(state.doc, owner, nextSchema, { hasExample: false })
            })
          },

          detachSchemaRef: (owner) => {
            mutateDoc((state) => {
              const existing = getSchemaAtOwner(state.doc, owner)
              const refName = parseSchemaRef(existing?.$ref)
              const targetTemplate = refName ? state.doc.components?.schemas?.[refName] : undefined
              const cloned: SchemaObject = targetTemplate
                ? structuredClone(current(targetTemplate))
                : { type: 'object', properties: {} }
              const exampleUpdate: ExampleUpdate =
                Array.isArray(cloned.examples) && cloned.examples.length > 0
                  ? { hasExample: true, example: cloned.examples[0] }
                  : { hasExample: false }
              delete cloned.examples
              const nextSchema: SchemaObject = {
                ...preserveSchemaMetadata(existing),
                ...cloned,
              }
              delete nextSchema.$ref
              setSchemaAndExampleAtOwner(state.doc, owner, nextSchema, exampleUpdate)
            })
          },

          clearSchemaRef: (owner) => {
            mutateDoc((state) => {
              const existing = getSchemaAtOwner(state.doc, owner)
              if (!existing) return
              const nextSchema: SchemaObject = {
                ...preserveSchemaMetadata(existing),
                type: 'object',
                properties: {},
              }
              setSchemaAndExampleAtOwner(state.doc, owner, nextSchema, { hasExample: false })
            })
          },

          addTemplate: (desiredName) => {
            let created = ''
            mutateDoc((state) => {
              state.doc.components ??= {}
              state.doc.components.schemas ??= {}
              created = nextUniqueKey(
                state.doc.components.schemas,
                desiredName?.trim() || 'NewTemplate',
              )
              state.doc.components.schemas[created] = {
                type: 'object',
                properties: {},
              }
              state.activeView = 'template'
              state.selectedTemplate = created
            })
            return created
          },

          renameTemplate: (oldName, nextName) => {
            const trimmed = nextName.trim()
            if (!trimmed) return { ok: false, reason: 'empty' }
            const schemas = get().doc.components?.schemas
            if (!schemas || !schemas[oldName]) return { ok: false, reason: 'missing' }
            if (trimmed === oldName) return { ok: true }
            if (Object.prototype.hasOwnProperty.call(schemas, trimmed)) {
              return { ok: false, reason: 'duplicate' }
            }
            mutateDoc((state) => {
              if (!state.doc.components?.schemas) return
              state.doc.components.schemas = renameObjectKey(
                state.doc.components.schemas,
                oldName,
                trimmed,
              )
              rewriteSchemaRefs(state.doc, oldName, trimmed)
              if (state.selectedTemplate === oldName) {
                state.selectedTemplate = trimmed
              }
            })
            return { ok: true }
          },

          updateTemplateDescription: (name, description) => {
            mutateDocBatched((state) => {
              const schema = state.doc.components?.schemas?.[name]
              if (!schema) return
              setOptionalString(schema, 'description', description)
            })
          },

          deleteTemplate: (name) => {
            mutateDoc((state) => {
              const schemas = state.doc.components?.schemas
              if (!schemas || !schemas[name]) return
              delete schemas[name]
              reconcileSelection(state)
            })
          },

          recreateMissingTemplate: (name) => {
            const trimmed = name.trim()
            if (!trimmed) return
            mutateDoc((state) => {
              state.doc.components ??= {}
              state.doc.components.schemas ??= {}
              if (!state.doc.components.schemas[trimmed]) {
                state.doc.components.schemas[trimmed] = {
                  type: 'object',
                  properties: {},
                }
              }
            })
          },
        }
      }),
      {
        partialize: (state): TrackedSlice => ({ doc: state.doc }),
        equality: (pastState, currentState) => pastState.doc === currentState.doc,
        limit: 100,
      },
    ),
  )

  storeRef = store

  if (storage) {
    let lastSavedDoc = store.getState().doc
    store.subscribe((state) => {
      if (state.corruptDraftRaw !== null) {
        // Keep raw corrupt payload untouched until user explicitly resets it
        return
      }
      if (state.doc === lastSavedDoc) return
      lastSavedDoc = state.doc
      const saved = saveDraftToStorage(state.doc, storage)
      if (!saved.ok && state.storageError !== saved.error) {
        store.setState({ storageError: saved.error })
      } else if (saved.ok && state.storageError !== null) {
        store.setState({ storageError: null })
      }
    })
  }

  return store
}

export const draftStore = createDraftStore({ storage: getBrowserStorage() })

export function useDraftStore<T>(selector: (state: DraftStoreState) => T): T {
  return useStore(draftStore, selector)
}

export function useDraftTemporal<T>(selector: (state: TemporalState<TrackedSlice>) => T): T {
  return useStore(draftStore.temporal, selector)
}
