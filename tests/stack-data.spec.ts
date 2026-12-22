import { expect, test } from '@playwright/test'
import { validate } from '@scalar/openapi-parser'
import YAML from 'yaml'
import { temporal } from 'zundo'
import { createStore } from 'zustand/vanilla'
import { immer } from 'zustand/middleware/immer'

interface DraftState {
  doc: Record<string, unknown>
  setTitle: (title: string) => void
}

test('zustand + immer + zundo, yaml, and scalar observer handle partial OpenAPI 3.1 drafts', async () => {
  const store = createStore<DraftState>()(
    temporal(
      immer((set) => ({
        doc: {
          openapi: '3.1.0',
          info: { title: 'Untitled API', version: '0.1.0' },
          'x-akyuu-custom': { keepMe: true },
          paths: {
            '/users': {
              // Intentionally incomplete operation (no responses yet) to observe draft tolerance
              get: {},
            },
          },
        },
        setTitle: (title: string) =>
          set((state) => {
            const info = state.doc.info as Record<string, unknown>
            info.title = title
          }),
      })),
      {
        partialize: (state) => ({ doc: state.doc }),
      },
    ),
  )

  store.getState().setTitle('Chronicle API')
  expect((store.getState().doc.info as Record<string, unknown>).title).toBe('Chronicle API')

  store.temporal.getState().undo()
  expect((store.getState().doc.info as Record<string, unknown>).title).toBe('Untitled API')

  const yamlText = YAML.stringify(store.getState().doc)
  const roundTripped = YAML.parse(yamlText) as Record<string, unknown>
  expect(roundTripped['x-akyuu-custom']).toEqual({ keepMe: true })

  const observation = await validate(yamlText)
  expect(typeof observation.valid).toBe('boolean')
  expect(Array.isArray(observation.errors)).toBe(true)
})
