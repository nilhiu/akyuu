import { current } from 'immer'
import { temporal, type TemporalState } from 'zundo'
import { useStore } from 'zustand'
import { createStore, type StoreApi } from 'zustand/vanilla'
import { immer } from 'zustand/middleware/immer'
import {
  DEFAULT_MEDIA_TYPE,
  createStarterDocument,
  getPathMethods,
  getSchemaAtOwner,
  nextUniqueKey,
  nextUniquePath,
  parseSchemaRef,
  preserveUnknownSchemaKeys,
  renameObjectKey,
  rewriteSchemaRefs,
  schemaRef,
  type FieldType,
  type HttpMethod,
  type OpenApiDocument,
  type ParameterLocation,
  type SchemaObject,
  type SchemaOwner,
} from './openapi'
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

  // API info
  setApiInfo: (patch: { title?: string; version?: string; description?: string }) => void

  // Paths
  addPath: (desiredPath?: string) => string
  renamePath: (oldPath: string, nextPath: string) => RenameResult
  updatePathMeta: (path: string, patch: { summary?: string; description?: string }) => void
  deletePath: (path: string) => void

  // Operations (Methods)
  addMethod: (path: string, method: HttpMethod) => void
  deleteMethod: (path: string, method: HttpMethod) => void
  updateOperationMeta: (
    path: string,
    method: HttpMethod,
    patch: { summary?: string; operationId?: string; description?: string },
  ) => void

  // Request parameters
  addParameter: (path: string, method: HttpMethod, location: ParameterLocation) => void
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
  addSchemaProperty: (owner: SchemaOwner, fieldName?: string, type?: FieldType) => string | null
  renameSchemaProperty: (owner: SchemaOwner, oldName: string, nextName: string) => RenameResult
  updateSchemaProperty: (
    owner: SchemaOwner,
    fieldName: string,
    patch: {
      type?: FieldType
      itemType?: FieldType
      description?: string
      format?: string
      clearRef?: boolean
    },
  ) => void
  toggleSchemaPropertyRequired: (owner: SchemaOwner, fieldName: string) => void
  removeSchemaProperty: (owner: SchemaOwner, fieldName: string) => void
  linkSchemaRef: (owner: SchemaOwner, templateName: string) => void
  linkFieldSchemaRef: (owner: SchemaOwner, fieldName: string, templateName: string) => void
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
  const firstPath = Object.keys(doc.paths)[0] ?? null
  const firstMethod = firstPath ? (getPathMethods(doc.paths[firstPath])[0] ?? null) : null
  return { selectedPath: firstPath, selectedMethod: firstMethod }
}

function reconcileSelection(state: DraftStoreState) {
  const pathKeys = Object.keys(state.doc.paths)
  if (!state.selectedPath || !state.doc.paths[state.selectedPath]) {
    state.selectedPath = pathKeys[0] ?? null
  }
  const activePathItem = state.selectedPath ? state.doc.paths[state.selectedPath] : undefined
  if (!activePathItem) {
    state.selectedMethod = null
  } else {
    const methods = getPathMethods(activePathItem)
    if (!state.selectedMethod || !methods.includes(state.selectedMethod)) {
      state.selectedMethod = methods[0] ?? null
    }
  }
  if (state.selectedTemplate && !state.doc.components?.schemas?.[state.selectedTemplate]) {
    state.selectedTemplate = null
    if (state.activeView === 'template') {
      state.activeView = 'path'
    }
  }
}

function ensureInlineObjectSchema(doc: OpenApiDocument, owner: SchemaOwner): SchemaObject | null {
  if (owner.kind === 'template') {
    doc.components ??= {}
    doc.components.schemas ??= {}
    const existing = doc.components.schemas[owner.name]
    if (!existing) return null
    if (!existing.type && !existing.$ref) existing.type = 'object'
    existing.properties ??= {}
    return existing
  }

  const op = doc.paths[owner.path]?.[owner.method]
  if (!op) return null

  if (owner.kind === 'request') {
    op.requestBody ??= {}
    op.requestBody.content ??= {}
    op.requestBody.content[owner.mediaType] ??= {}
    const mediaObj = op.requestBody.content[owner.mediaType]
    if (!mediaObj.schema || mediaObj.schema.$ref) {
      mediaObj.schema = {
        ...preserveUnknownSchemaKeys(mediaObj.schema),
        type: 'object',
        properties: {},
      }
    } else {
      mediaObj.schema.type ??= 'object'
      mediaObj.schema.properties ??= {}
    }
    return mediaObj.schema
  }

  op.responses ??= {}
  op.responses[owner.statusCode] ??= { description: '' }
  const response = op.responses[owner.statusCode]
  response.content ??= {}
  response.content[owner.mediaType] ??= {}
  const mediaObj = response.content[owner.mediaType]
  if (!mediaObj.schema || mediaObj.schema.$ref) {
    mediaObj.schema = {
      ...preserveUnknownSchemaKeys(mediaObj.schema),
      type: 'object',
      properties: {},
    }
  } else {
    mediaObj.schema.type ??= 'object'
    mediaObj.schema.properties ??= {}
  }
  return mediaObj.schema
}

function setSchemaAtOwner(doc: OpenApiDocument, owner: SchemaOwner, nextSchema: SchemaObject) {
  if (owner.kind === 'template') {
    doc.components ??= {}
    doc.components.schemas ??= {}
    doc.components.schemas[owner.name] = nextSchema
    return
  }

  const op = doc.paths[owner.path]?.[owner.method]
  if (!op) return

  if (owner.kind === 'request') {
    op.requestBody ??= {}
    op.requestBody.content ??= {}
    op.requestBody.content[owner.mediaType] ??= {}
    op.requestBody.content[owner.mediaType].schema = nextSchema
    return
  }

  op.responses ??= {}
  op.responses[owner.statusCode] ??= { description: '' }
  const response = op.responses[owner.statusCode]
  response.content ??= {}
  response.content[owner.mediaType] ??= {}
  response.content[owner.mediaType].schema = nextSchema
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
            storeRef?.temporal.getState().undo()
            set((state) => {
              reconcileSelection(state)
            })
          },

          redo: () => {
            flushTypingBatch()
            storeRef?.temporal.getState().redo()
            set((state) => {
              reconcileSelection(state)
            })
          },

          selectPath: (path) => {
            set((state) => {
              if (!state.doc.paths[path]) return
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
              if (!state.doc.paths[state.selectedPath]?.[method]) return
              state.activeView = 'path'
              state.selectedMethod = method
            })
          },

          selectTemplate: (name) => {
            set((state) => {
              if (!state.doc.components?.schemas?.[name]) return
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
              state.doc.paths[created] = {}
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
              if (state.selectedPath === oldPath) {
                state.selectedPath = trimmed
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

          deletePath: (path) => {
            mutateDoc((state) => {
              if (!state.doc.paths[path]) return
              delete state.doc.paths[path]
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
                location === 'header'
                  ? 'X-Header'
                  : location === 'path'
                    ? 'id'
                    : location === 'cookie'
                      ? 'session'
                      : 'param'
              let candidate = base
              let index = 2
              while (existingNames.has(candidate)) {
                candidate = `${base}${index}`
                index += 1
              }
              op.parameters.push({
                name: candidate,
                in: location,
                required: location === 'path',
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

          addSchemaProperty: (owner, fieldName, type = 'string') => {
            let created: string | null = null
            mutateDoc((state) => {
              const schema = ensureInlineObjectSchema(state.doc, owner)
              if (!schema) return
              schema.properties ??= {}
              created = nextUniqueKey(schema.properties, fieldName?.trim() || 'field')
              const nextProp: SchemaObject = { type }
              if (type === 'array') {
                nextProp.items = { type: 'string' }
              }
              schema.properties[created] = nextProp
            })
            return created
          },

          renameSchemaProperty: (owner, oldName, nextName) => {
            const trimmed = nextName.trim()
            if (!trimmed) return { ok: false, reason: 'empty' }
            const schema = getSchemaAtOwner(get().doc, owner)
            if (!schema?.properties || !schema.properties[oldName]) {
              return { ok: false, reason: 'missing' }
            }
            if (trimmed === oldName) return { ok: true }
            if (Object.prototype.hasOwnProperty.call(schema.properties, trimmed)) {
              return { ok: false, reason: 'duplicate' }
            }
            mutateDoc((state) => {
              const target = getSchemaAtOwner(state.doc, owner)
              if (!target?.properties) return
              target.properties = renameObjectKey(target.properties, oldName, trimmed)
              if (Array.isArray(target.required)) {
                target.required = target.required.map((name) => (name === oldName ? trimmed : name))
              }
            })
            return { ok: true }
          },

          updateSchemaProperty: (owner, fieldName, patch) => {
            const isTextOnly =
              patch.type === undefined && patch.itemType === undefined && !patch.clearRef
            const run = isTextOnly ? mutateDocBatched : mutateDoc
            run((state) => {
              const schema = getSchemaAtOwner(state.doc, owner)
              const prop = schema?.properties?.[fieldName]
              if (!prop) return

              if (patch.clearRef) {
                delete prop.$ref
                prop.type ??= 'string'
              }

              if (patch.type !== undefined) {
                delete prop.$ref
                prop.type = patch.type
                if (patch.type === 'array') {
                  prop.items ??= { type: 'string' }
                } else {
                  delete prop.items
                }
              }

              if (patch.itemType !== undefined) {
                prop.type = 'array'
                prop.items = {
                  ...preserveUnknownSchemaKeys(prop.items),
                  type: patch.itemType,
                }
              }

              setOptionalString(prop, 'description', patch.description)
              setOptionalString(prop, 'format', patch.format)
            })
          },

          toggleSchemaPropertyRequired: (owner, fieldName) => {
            mutateDoc((state) => {
              const schema = getSchemaAtOwner(state.doc, owner)
              if (!schema?.properties?.[fieldName]) return
              const list = schema.required ? [...schema.required] : []
              const idx = list.indexOf(fieldName)
              if (idx >= 0) {
                list.splice(idx, 1)
              } else {
                list.push(fieldName)
              }
              if (list.length === 0) {
                delete schema.required
              } else {
                schema.required = list
              }
            })
          },

          removeSchemaProperty: (owner, fieldName) => {
            mutateDoc((state) => {
              const schema = getSchemaAtOwner(state.doc, owner)
              if (!schema?.properties?.[fieldName]) return
              delete schema.properties[fieldName]
              if (Array.isArray(schema.required)) {
                const filtered = schema.required.filter((item) => item !== fieldName)
                if (filtered.length === 0) {
                  delete schema.required
                } else {
                  schema.required = filtered
                }
              }
            })
          },

          linkSchemaRef: (owner, templateName) => {
            if (owner.kind === 'template' && owner.name === templateName) {
              // Avoid trivial root self-reference on the same template
              return
            }
            mutateDoc((state) => {
              const existing = getSchemaAtOwner(state.doc, owner)
              const nextSchema: SchemaObject = {
                ...preserveUnknownSchemaKeys(existing),
                $ref: schemaRef(templateName),
              }
              setSchemaAtOwner(state.doc, owner, nextSchema)
            })
          },

          linkFieldSchemaRef: (owner, fieldName, templateName) => {
            mutateDoc((state) => {
              const schema = getSchemaAtOwner(state.doc, owner)
              const prop = schema?.properties?.[fieldName]
              if (!prop) return

              if (prop.type === 'array') {
                prop.items = {
                  ...preserveUnknownSchemaKeys(prop.items),
                  $ref: schemaRef(templateName),
                }
              } else {
                schema.properties![fieldName] = {
                  ...preserveUnknownSchemaKeys(prop),
                  $ref: schemaRef(templateName),
                }
              }
            })
          },

          detachSchemaRef: (owner) => {
            mutateDoc((state) => {
              const existing = getSchemaAtOwner(state.doc, owner)
              const refName = parseSchemaRef(existing?.$ref)
              const targetTemplate = refName ? state.doc.components?.schemas?.[refName] : undefined
              const cloned = targetTemplate
                ? structuredClone(current(targetTemplate))
                : { type: 'object', properties: {} }
              const nextSchema: SchemaObject = {
                ...preserveUnknownSchemaKeys(existing),
                ...cloned,
              }
              delete nextSchema.$ref
              setSchemaAtOwner(state.doc, owner, nextSchema)
            })
          },

          clearSchemaRef: (owner) => {
            mutateDoc((state) => {
              const current = getSchemaAtOwner(state.doc, owner)
              if (!current) return
              const nextSchema: SchemaObject = {
                ...preserveUnknownSchemaKeys(current),
                type: 'object',
                properties: {},
              }
              setSchemaAtOwner(state.doc, owner, nextSchema)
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
