import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import YAML from 'yaml'
import type { OpenApiDocument } from '../src/lib/openapi'

test('exports authored OpenAPI 3.1 draft as YAML and JSON via preview, copy, and real file downloads', async ({
  context,
  page,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])

  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  page.on('pageerror', (err) => pageErrors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text())
  })

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')

  // Starter draft export omits empty components.schemas and centers the native modal
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Export OpenAPI' })
  await expect(dialog).toBeVisible()

  const box = await dialog.boundingBox()
  expect(box).not.toBeNull()
  expect(box!.x).toBeGreaterThan(100)
  expect(box!.y).toBeGreaterThan(40)

  const preview = dialog.getByLabel('Exported OpenAPI specification')
  const starterYaml = await preview.inputValue()
  expect(starterYaml).not.toContain('components:')
  await expect(dialog).toContainText('untitled-api.yaml')

  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()

  // Author a rich OpenAPI 3.1 draft including a linked template and a dangling $ref
  await page.getByLabel('API title').fill('Chronicle API')
  await page.getByLabel('API title').blur()
  await page.getByLabel('API version').fill('2.1.0')
  await page.getByLabel('API version').blur()

  await page.getByRole('button', { name: 'Add path', exact: true }).click()
  const pathInput = page.getByLabel('Active path', { exact: true })
  await pathInput.fill('/users/{id}')
  await pathInput.press('Enter')

  const requestCol = page.getByRole('region', { name: 'Request column' })
  await requestCol.getByLabel('Path parameter id type', { exact: true }).selectOption('integer')

  await page.getByRole('button', { name: 'Add POST method' }).click()
  await page.getByLabel('Operation summary').fill('Create user')
  await page.getByLabel('Operation summary').blur()

  await requestCol
    .getByRole('button', { name: 'Request body schema drop zone', exact: true })
    .click()
  await requestCol
    .getByRole('menu', { name: 'Templates for Request body schema drop zone' })
    .getByRole('menuitem', { name: 'Custom YAML / JSON body' })
    .click()
  const reqYaml = requestCol.getByLabel('Request body YAML schema', { exact: true })
  await reqYaml.fill('name: Ada\nage: 28')
  await reqYaml.blur()

  // Create User template
  await page.getByRole('button', { name: 'Add template', exact: true }).click()
  const templateNameInput = page.getByLabel('Template name', { exact: true })
  await templateNameInput.fill('User')
  await templateNameInput.press('Enter')
  const userYaml = page.getByLabel('Template User YAML schema', { exact: true })
  await userYaml.fill('id: 1\nname: Ada')
  await userYaml.blur()

  // Create Ghost template, link both templates on responses, then delete Ghost to leave a dangling $ref
  await page.getByRole('button', { name: 'Add template', exact: true }).click()
  const ghostNameInput = page.getByLabel('Template name', { exact: true })
  await ghostNameInput.fill('Ghost')
  await ghostNameInput.press('Enter')

  await page.getByRole('button', { name: 'Back to /users/{id}' }).click()
  const responsesCol = page.getByRole('region', { name: 'Responses column' })
  await responsesCol
    .getByRole('button', { name: 'Response 200 body schema drop zone', exact: true })
    .click()
  await responsesCol
    .getByRole('menu', { name: 'Templates for Response 200 body schema drop zone' })
    .getByRole('menuitem', { name: /^User\b/ })
    .click()

  await responsesCol.getByRole('button', { name: 'Add response' }).click()
  const status201Input = responsesCol.getByLabel('Status code 201', { exact: true })
  await status201Input.fill('404')
  await status201Input.press('Enter')

  await responsesCol
    .getByRole('button', { name: 'Response 404 body schema drop zone', exact: true })
    .click()
  await responsesCol
    .getByRole('menu', { name: 'Templates for Response 404 body schema drop zone' })
    .getByRole('menuitem', { name: /^Ghost\b/ })
    .click()

  await page.getByRole('button', { name: 'Delete template Ghost' }).click()

  // Open Export modal and inspect YAML preview, Copy, and real YAML download
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('chronicle-api.yaml')

  const yamlText = await preview.inputValue()
  expect(yamlText).toContain('Chronicle API')
  expect(yamlText).toContain('#/components/schemas/User')
  expect(yamlText).toContain('#/components/schemas/Ghost')

  await dialog.getByRole('button', { name: 'Copy', exact: true }).click()
  await expect(dialog.getByRole('button', { name: 'Copied', exact: true })).toBeVisible()
  const clipboardText = await page.evaluate(() => navigator.clipboard.readText())
  expect(clipboardText).toBe(yamlText)

  const [yamlDownload] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: 'Download', exact: true }).click(),
  ])
  expect(yamlDownload.suggestedFilename()).toBe('chronicle-api.yaml')
  const yamlDownloadPath = await yamlDownload.path()
  expect(yamlDownloadPath).not.toBeNull()
  const downloadedYamlRaw = await readFile(yamlDownloadPath!, 'utf8')
  expect(downloadedYamlRaw).toBe(yamlText)

  const parsedYaml = YAML.parse(downloadedYamlRaw) as OpenApiDocument
  expect(parsedYaml.openapi).toBe('3.1.0')
  expect(parsedYaml.info).toMatchObject({ title: 'Chronicle API', version: '2.1.0' })
  expect(parsedYaml.paths['/users/{id}'].parameters?.[0]).toMatchObject({
    name: 'id',
    in: 'path',
    required: true,
    schema: { type: 'integer' },
  })
  expect(
    parsedYaml.paths['/users/{id}'].post?.requestBody?.content?.['application/json']?.example,
  ).toEqual({ name: 'Ada', age: 28 })
  expect(
    parsedYaml.paths['/users/{id}'].post?.responses?.['200']?.content?.['application/json']
      ?.schema,
  ).toEqual({ $ref: '#/components/schemas/User' })
  expect(
    parsedYaml.paths['/users/{id}'].post?.responses?.['404']?.content?.['application/json']
      ?.schema,
  ).toEqual({ $ref: '#/components/schemas/Ghost' })
  expect(parsedYaml.components?.schemas?.User).toMatchObject({
    type: 'object',
    examples: [{ id: 1, name: 'Ada' }],
  })

  // Switch to JSON format, verify preview and real JSON download match YAML 1:1
  const jsonToggle = dialog.getByRole('button', { name: 'json', exact: true })
  await jsonToggle.click()
  await expect(jsonToggle).toHaveAttribute('aria-pressed', 'true')
  await expect(dialog).toContainText('chronicle-api.json')

  const jsonText = await preview.inputValue()
  expect(JSON.parse(jsonText)).toEqual(parsedYaml)

  const [jsonDownload] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: 'Download', exact: true }).click(),
  ])
  expect(jsonDownload.suggestedFilename()).toBe('chronicle-api.json')
  const jsonDownloadPath = await jsonDownload.path()
  expect(jsonDownloadPath).not.toBeNull()
  const downloadedJsonRaw = await readFile(jsonDownloadPath!, 'utf8')
  expect(downloadedJsonRaw).toBe(jsonText)
  expect(JSON.parse(downloadedJsonRaw)).toEqual(parsedYaml)

  // Closing via Close remembers the chosen JSON format on reopen
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(dialog).toBeHidden()

  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'json', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )

  // Clicking the backdrop outside the centered modal closes it and keeps canvas alive
  await page.mouse.click(8, 8)
  await expect(dialog).toBeHidden()
  await expect(page.getByLabel('API title')).toHaveValue('Chronicle API')

  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})

test('survives empty titles, open-modal undo shortcut, and corrupt localStorage recovery while exporting', async ({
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

  // Clear API title to trigger fallback filename and populate undo history
  const titleInput = page.getByLabel('API title')
  await titleInput.fill('')
  await titleInput.blur()

  await page.getByRole('button', { name: 'Export', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Export OpenAPI' })
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText('openapi.yaml')

  // Focus a non-input control inside the modal and press Ctrl+Z -> must NOT silently undo behind modal
  await dialog.getByRole('button', { name: 'yaml', exact: true }).focus()
  await page.keyboard.press('Control+z')
  await expect(dialog).toContainText('openapi.yaml')

  const previewText = await dialog.getByLabel('Exported OpenAPI specification').inputValue()
  const parsed = YAML.parse(previewText) as OpenApiDocument
  expect(parsed.info.title).toBe('')
  expect(parsed).not.toHaveProperty('components')

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    dialog.getByRole('button', { name: 'Download', exact: true }).click(),
  ])
  expect(download.suggestedFilename()).toBe('openapi.yaml')

  await dialog.getByRole('button', { name: 'Close export dialog' }).click()
  await expect(dialog).toBeHidden()

  // Underlying draft stayed at '' (not undone) and corrupt localStorage payload was preserved
  await expect(titleInput).toHaveValue('')
  await expect(banner).toBeVisible()
  const rawStorage = await page.evaluate(() => window.localStorage.getItem('akyuu:draft'))
  expect(rawStorage).toBe('{broken-draft')

  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})
