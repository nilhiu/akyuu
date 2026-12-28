import { expect, test } from '@playwright/test'
import YAML from 'yaml'
import type { OpenApiDocument } from '../src/lib/openapi'

test('imports OpenAPI 3.1 YAML via paste, supports single-step undo/redo, persists across reload, and round-trips through export', async ({
  page,
}) => {
  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  page.on('pageerror', (err) => pageErrors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text())
  })

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')

  // Author a distinct prior draft so we can verify single-step Undo restores it
  const titleInput = page.getByLabel('API title')
  await titleInput.fill('My Working Draft')
  await titleInput.blur()

  await page.getByRole('button', { name: 'Import', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Import OpenAPI' })
  await expect(dialog).toBeVisible()

  const box = await dialog.boundingBox()
  expect(box).not.toBeNull()
  expect(box!.x).toBeGreaterThan(100)
  expect(box!.y).toBeGreaterThan(40)

  const importBtn = dialog.getByRole('button', { name: 'Import', exact: true })
  await expect(importBtn).toBeDisabled()

  const pastedYaml = `openapi: 3.1.0
info:
  title: Archive API
  version: 2.1.0
  x-team: chronicle
servers:
  - url: https://archive.example.com
x-root:
  preserved: true
paths:
  x-paths-ext: keep-me
  /api/v1/users/{id}:
    parameters:
      - name: id
        in: path
        required: true
        schema:
          type: integer
        description: User identifier
    get:
      summary: Get user
      responses:
        200:
          description: OK
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/User'
        404:
          $ref: '#/components/responses/NotFound'
    post:
      summary: Update user
      requestBody:
        $ref: '#/components/requestBodies/UpdateUser'
      responses:
        200:
          description: Updated
  /api/v1/users:
    get:
      summary: List users
      responses:
        200:
          description: OK
  /health:
components:
  schemas:
    User:
      type: object
      properties:
        id:
          type: integer
        name:
          type: string
      examples:
        - id: 42
          name: Ada
    AllowAnything: true
  responses:
    NotFound:
      description: Resource not found
  requestBodies:
    UpdateUser:
      required: true
      content:
        application/json:
          schema:
            $ref: '#/components/schemas/User'
`

  await dialog.getByLabel('OpenAPI specification to import').fill(pastedYaml)
  await expect(dialog).toContainText('Archive API')
  await expect(dialog).toContainText('OpenAPI 3.1.0')
  await expect(dialog).toContainText('3 paths · 3 operations · 1 template')
  await expect(importBtn).toBeEnabled()

  await importBtn.click()
  await expect(dialog).toBeHidden()

  // Verify imported workspace rendered cleanly without crashing on x-*, $ref, null path, or boolean schema
  await expect(titleInput).toHaveValue('Archive API')
  await expect(page.getByLabel('API version')).toHaveValue('2.1.0')
  await expect(page.getByLabel('Active path', { exact: true })).toHaveValue('/api/v1/users/{id}')

  const sidebar = page.getByLabel('Workspace sidebar')
  await expect(sidebar).toContainText('/api/v1')
  await expect(sidebar).toContainText('/health')
  await expect(sidebar).toContainText('User')
  await expect(sidebar).not.toContainText('x-paths-ext')

  const requestCol = page.getByRole('region', { name: 'Request column' })
  await expect(requestCol.getByLabel('Path parameter id type', { exact: true })).toHaveValue(
    'integer',
  )

  const responsesCol = page.getByRole('region', { name: 'Responses column' })
  await expect(responsesCol).toContainText('#/components/schemas/User')
  await expect(responsesCol).toContainText('name: !opt Ada')
  const res404 = responsesCol.getByRole('article', { name: 'Response 404' })
  await expect(res404).toContainText('NotFound')
  await expect(res404).toContainText('Resource not found')
  await expect(res404).toContainText('$ref: #/components/responses/NotFound')

  // Switch to POST and observe referenced requestBody resolved with its linked User template & Edit jump
  const methodCol = page.getByRole('region', { name: 'Method column' })
  await methodCol.getByRole('button', { name: /post\s+Update user/i }).click()
  await expect(requestCol).toContainText('UpdateUser')
  await expect(requestCol).toContainText('$ref: #/components/requestBodies/UpdateUser')
  await expect(requestCol).toContainText('User')
  await expect(requestCol).toContainText('name: !opt Ada')
  await requestCol.getByRole('button', { name: 'Edit' }).click()
  await expect(page.getByRole('region', { name: 'Template editor for User' })).toBeVisible()
  await page.getByRole('button', { name: 'Back to /api/v1/users/{id}' }).click()

  // Single Undo restores previous working draft and /hello; Redo brings back Archive API
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(titleInput).toHaveValue('My Working Draft')
  await expect(page.getByLabel('Active path', { exact: true })).toHaveValue('/hello')

  await page.getByRole('button', { name: 'Redo', exact: true }).click()
  await expect(titleInput).toHaveValue('Archive API')
  await expect(page.getByLabel('Active path', { exact: true })).toHaveValue('/api/v1/users/{id}')

  // Reload page to confirm localStorage persistence
  await page.reload()
  await expect(page.getByLabel('API title')).toHaveValue('Archive API')
  await expect(page.getByLabel('Active path', { exact: true })).toHaveValue('/api/v1/users/{id}')

  // Export and verify unknown fields and x-* extensions survived round-trip verbatim
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const exportDialog = page.getByRole('dialog', { name: 'Export OpenAPI' })
  await expect(exportDialog).toBeVisible()
  const exportedYaml = await exportDialog.getByLabel('Exported OpenAPI specification').inputValue()
  const exportedDoc = YAML.parse(exportedYaml) as OpenApiDocument

  expect(exportedDoc.servers).toEqual([{ url: 'https://archive.example.com' }])
  expect(exportedDoc['x-root']).toEqual({ preserved: true })
  expect(exportedDoc.info['x-team']).toBe('chronicle')
  expect(exportedDoc.paths['x-paths-ext']).toBe('keep-me')
  expect(exportedDoc.paths['/health']).toEqual({})
  expect(exportedDoc.paths['/api/v1/users/{id}']?.get?.responses?.['404']).toEqual({
    $ref: '#/components/responses/NotFound',
  })
  expect(exportedDoc.paths['/api/v1/users/{id}']?.post?.requestBody).toEqual({
    $ref: '#/components/requestBodies/UpdateUser',
  })
  expect(exportedDoc.components?.schemas?.AllowAnything).toBe(true)

  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})

test('imports OpenAPI 3.0.3 via file picker, handles file drag-and-drop and canceled drag cleanup, and opens templates-only specs', async ({
  page,
}) => {
  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  page.on('pageerror', (err) => pageErrors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text())
  })

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')

  // Import OpenAPI 3.0.3 JSON file through the native file picker
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Import OpenAPI' })
  await expect(dialog).toBeVisible()

  const spec30Json = JSON.stringify(
    {
      openapi: '3.0.3',
      info: { title: 'Legacy Petstore', version: '1.0.3' },
      paths: {
        '/pets': {
          get: {
            summary: 'List pets',
            responses: {
              '200': {
                description: 'OK',
                content: {
                  'application/json': {
                    schema: {
                      type: 'object',
                      properties: {
                        nickname: { type: 'string', nullable: true },
                      },
                      example: { nickname: 'Mochi' },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    null,
    2,
  )

  await dialog.getByLabel('Choose OpenAPI file').setInputFiles({
    name: 'legacy-petstore.json',
    mimeType: 'application/json',
    buffer: Buffer.from(spec30Json, 'utf8'),
  })

  await expect(dialog).toContainText('legacy-petstore.json')
  await expect(dialog).toContainText('Legacy Petstore')
  await expect(dialog).toContainText('OpenAPI 3.0.3')
  await expect(dialog).toContainText('imported as-is')

  await dialog.getByRole('button', { name: 'Import', exact: true }).click()
  await expect(dialog).toBeHidden()

  await expect(page.getByRole('banner')).toContainText('OpenAPI 3.0.3')
  await expect(page.getByLabel('API title')).toHaveValue('Legacy Petstore')
  await expect(
    page.getByRole('region', { name: 'Responses column' }).getByLabel('Response 200 YAML schema'),
  ).toHaveValue('nickname: !opt Mochi')

  // Verify 3.0.3 nullable field survives export verbatim
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const exportDialog = page.getByRole('dialog', { name: 'Export OpenAPI' })
  const exportedRaw = await exportDialog.getByLabel('Exported OpenAPI specification').inputValue()
  const exported30 = YAML.parse(exportedRaw) as OpenApiDocument
  expect(exported30.openapi).toBe('3.0.3')
  expect(
    exported30.paths['/pets']?.get?.responses?.['200']?.content?.['application/json']?.schema
      ?.properties?.nickname?.nullable,
  ).toBe(true)
  await exportDialog.getByRole('button', { name: 'Close', exact: true }).click()

  // Reopen Import and test native file drag-and-drop + canceled drag cleanup via window blur
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await expect(dialog).toBeVisible()

  const templatesOnlyYaml = `openapi: 3.1.0
info:
  title: Shared Models
  version: 0.2.0
paths: {}
components:
  schemas:
    Address:
      type: object
      properties:
        city:
          type: string
      examples:
        - city: Kyoto
`

  const dropZone = dialog.getByLabel('Import drop zone')

  // Simulate dragging a file over the dialog, then losing window focus -> highlight must clear cleanly
  const dragOverData = await page.evaluateHandle((content: string) => {
    const dt = new DataTransfer()
    dt.items.add(new File([content], 'schemas-only.yaml', { type: 'application/yaml' }))
    return dt
  }, templatesOnlyYaml)
  await dropZone.dispatchEvent('dragenter', { dataTransfer: dragOverData })
  await expect(dialog).toContainText('Drop file to load OpenAPI specification')

  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await expect(dialog).not.toContainText('Drop file to load OpenAPI specification')

  // Now drop the file for real
  const dropData = await page.evaluateHandle((content: string) => {
    const dt = new DataTransfer()
    dt.items.add(new File([content], 'schemas-only.yaml', { type: 'application/yaml' }))
    return dt
  }, templatesOnlyYaml)
  await dropZone.dispatchEvent('dragenter', { dataTransfer: dropData })
  await dropZone.dispatchEvent('drop', { dataTransfer: dropData })

  await expect(dialog).not.toContainText('Drop file to load OpenAPI specification')
  await expect(dialog).toContainText('schemas-only.yaml')
  await expect(dialog).toContainText('0 paths · 0 operations · 1 template')

  await dialog.getByRole('button', { name: 'Import', exact: true }).click()
  await expect(dialog).toBeHidden()

  // Templates-only spec opens directly in Template Editor (optional imported fields render with !opt)
  await expect(page.getByLabel('Template editor for Address')).toBeVisible()
  await expect(page.getByLabel('Template Address YAML schema')).toHaveValue('city: !opt Kyoto')

  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})

test('rejects Swagger 2.0, unrelated files, and broken syntax, supports inline fix, guards modal Ctrl+Z, and preserves corrupt localStorage', async ({
  page,
}) => {
  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  page.on('pageerror', (err) => pageErrors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text())
  })

  await page.addInitScript(() => {
    window.localStorage.setItem('akyuu:draft', '{broken-draft')
  })

  await page.goto('/')

  const banner = page.getByRole('status', { name: 'Saved draft recovery' })
  await expect(banner).toBeVisible()

  const titleInput = page.getByLabel('API title')
  await titleInput.fill('Before Chaos')
  await titleInput.blur()

  await page.getByRole('button', { name: 'Import', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Import OpenAPI' })
  const textarea = dialog.getByLabel('OpenAPI specification to import')
  const importBtn = dialog.getByRole('button', { name: 'Import', exact: true })

  // Swagger 2.0 rejected with clear notice
  await textarea.fill('swagger: "2.0"\ninfo:\n  title: Old\n  version: "1.0"\npaths: {}\n')
  await expect(dialog.getByRole('alert')).toContainText('Swagger 2.0')
  await expect(importBtn).toBeDisabled()

  // Unrelated package.json rejected
  await textarea.fill('{"name": "akyuu", "version": "0.1.0", "scripts": {}}')
  await expect(dialog.getByRole('alert')).toContainText('does not look like an OpenAPI')
  await expect(importBtn).toBeDisabled()

  // Broken YAML rejected
  await textarea.fill('openapi: 3.1.0\ninfo:\n  title: "unclosed')
  await expect(dialog.getByRole('alert')).toBeVisible()
  await expect(importBtn).toBeDisabled()

  // Pressing Ctrl+Z while focused on a non-input control inside modal must NOT undo behind modal
  await dialog.getByRole('button', { name: 'Choose file', exact: true }).focus()
  await page.keyboard.press('Control+z')

  // Fix YAML inline in the textarea and import
  await textarea.fill(
    'openapi: 3.1.0\ninfo:\n  title: Recovered\n  version: 1.0.0\npaths:\n  /fixed:\n    get:\n      responses:\n        200:\n          description: OK\n',
  )
  await expect(dialog.getByRole('alert')).toBeHidden()
  await expect(importBtn).toBeEnabled()
  await importBtn.click()
  await expect(dialog).toBeHidden()

  await expect(titleInput).toHaveValue('Recovered')
  await expect(page.getByLabel('Active path', { exact: true })).toHaveValue('/fixed')

  // Corrupt localStorage payload stays untouched until explicit reset
  await expect(banner).toBeVisible()
  const rawStorage = await page.evaluate(() => window.localStorage.getItem('akyuu:draft'))
  expect(rawStorage).toBe('{broken-draft')

  // Undo restores Before Chaos (proving open-modal Ctrl+Z didn't consume history)
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(titleInput).toHaveValue('Before Chaos')

  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})
