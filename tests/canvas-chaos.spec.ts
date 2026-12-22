import { expect, test, type Locator, type Page } from '@playwright/test'

async function pointerDragTo(page: Page, source: Locator, target: Locator) {
  await source.scrollIntoViewIfNeeded()
  await target.scrollIntoViewIfNeeded()
  const srcBox = await source.boundingBox()
  const dstBox = await target.boundingBox()
  expect(srcBox).not.toBeNull()
  expect(dstBox).not.toBeNull()

  const startX = srcBox!.x + Math.min(24, srcBox!.width / 3)
  const startY = srcBox!.y + srcBox!.height / 2
  const endX = dstBox!.x + dstBox!.width / 2
  const endY = dstBox!.y + dstBox!.height / 2

  await page.mouse.move(startX, startY)
  await page.mouse.down()
  // Cross PointerSensor's 5px distance threshold smoothly
  await page.mouse.move(startX + 12, startY + 2, { steps: 4 })
  await page.mouse.move(endX, endY, { steps: 12 })
  await page.mouse.up()
}

test('builds an endpoint across the 3-column path canvas, drags schema templates to link $ref, and persists across reload', async ({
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

  // Edit API info
  await page.getByLabel('API title').fill('Chronicle API')
  await page.getByLabel('API title').blur()
  await page.getByLabel('API version').fill('2.0.0')
  await page.getByLabel('API version').blur()

  // Add a new path and rename it
  await page.getByRole('button', { name: 'Add path', exact: true }).click()
  const pathInput = page.getByLabel('Active path', { exact: true })
  await pathInput.fill('/users/{id}')
  await pathInput.press('Enter')

  // Column 1: Add POST method and operation summary
  await page.getByRole('button', { name: 'Add POST method' }).click()
  await page.getByLabel('Operation summary').fill('Create user')
  await page.getByLabel('Operation summary').blur()

  // Column 2: Add path and header parameters + inline request field
  await page.getByRole('button', { name: 'Add path parameter' }).click()
  await page.getByRole('button', { name: 'Add header parameter' }).click()
  await page.getByLabel('Parameter 2 name').fill('X-Trace-Id')
  await page.getByLabel('Parameter 2 name').blur()

  const requestCol = page.getByRole('region', { name: 'Request column' })
  await requestCol.getByRole('button', { name: 'Add field' }).click()
  await requestCol.getByLabel('Field name field').fill('email')
  await requestCol.getByLabel('Field name field').press('Enter')
  await requestCol.getByLabel('Required email').check()

  // Column 3: Add 201 response with a header, plus a field on 200 for nested field $ref drop
  const responsesCol = page.getByRole('region', { name: 'Responses column' })
  await responsesCol.getByRole('button', { name: 'Add 201 response' }).click()

  const res201 = responsesCol.getByRole('article', { name: 'Response 201' })
  await res201.getByRole('button', { name: 'Add header to response 201' }).click()
  await res201.getByLabel('Header name X-Header').fill('X-Request-Id')
  await res201.getByLabel('Header name X-Header').press('Enter')

  const res200 = responsesCol.getByRole('article', { name: 'Response 200' })
  await res200.getByRole('button', { name: 'Add field' }).click()
  await res200.getByLabel('Field name field').fill('owner')
  await res200.getByLabel('Field name field').press('Enter')

  // Create a User schema template in the sidebar and edit its fields
  await page.getByRole('button', { name: 'Add template' }).click()
  const tplNameInput = page.getByLabel('Template name', { exact: true })
  await tplNameInput.fill('User')
  await tplNameInput.press('Enter')

  const tplEditor = page.getByRole('region', { name: 'Template editor for User' })
  await tplEditor.getByRole('button', { name: 'Add field' }).click()
  await tplEditor.getByLabel('Field name field').fill('id')
  await tplEditor.getByLabel('Field name field').press('Enter')
  await tplEditor.getByLabel('Required id').check()

  await tplEditor.getByRole('button', { name: 'Add field' }).click()
  await tplEditor.getByLabel('Field name field').fill('age')
  await tplEditor.getByLabel('Field name field').press('Enter')
  await tplEditor.getByLabel('Field type for age').selectOption('integer')

  // Return to /users/{id} path canvas
  await tplEditor.getByRole('button', { name: 'Back to /users/{id}' }).click()

  // Drag User template onto Request body, Response 201 body, and Response 200's owner field
  const userTemplateCard = page.getByRole('listitem', { name: 'Template User', exact: true })
  await pointerDragTo(
    page,
    userTemplateCard,
    page.getByLabel('Request body schema drop zone', { exact: true }),
  )
  await expect(requestCol).toContainText('$ref: #/components/schemas/User')

  await pointerDragTo(
    page,
    userTemplateCard,
    page.getByLabel('Response 201 body schema drop zone', { exact: true }),
  )
  await expect(res201).toContainText('$ref: #/components/schemas/User')

  await pointerDragTo(page, userTemplateCard, res200.getByLabel('Field owner', { exact: true }))
  await expect(res200.getByLabel('Field owner', { exact: true })).toContainText('User')

  // Observe real OpenAPI 3.1 JSON persisted to localStorage
  const persistedRaw = await page.evaluate(() => window.localStorage.getItem('akyuu:draft'))
  expect(persistedRaw).not.toBeNull()
  const doc = JSON.parse(persistedRaw!) as {
    openapi: string
    info: { title: string; version: string }
    paths: Record<
      string,
      {
        post?: {
          summary?: string
          parameters?: Array<{ name: string; in: string }>
          requestBody?: { content?: Record<string, { schema?: { $ref?: string } }> }
          responses?: Record<
            string,
            {
              headers?: Record<string, unknown>
              content?: Record<
                string,
                {
                  schema?: {
                    $ref?: string
                    properties?: Record<string, { $ref?: string }>
                  }
                }
              >
            }
          >
        }
      }
    >
    components?: { schemas?: Record<string, { properties?: Record<string, { type?: string }> }> }
  }

  expect(doc.openapi).toBe('3.1.0')
  expect(doc.info.title).toBe('Chronicle API')
  expect(doc.info.version).toBe('2.0.0')
  const postOp = doc.paths['/users/{id}']?.post
  expect(postOp?.summary).toBe('Create user')
  expect(postOp?.parameters?.map((p) => `${p.in}:${p.name}`)).toEqual([
    'path:id',
    'header:X-Trace-Id',
  ])
  expect(postOp?.requestBody?.content?.['application/json']?.schema?.$ref).toBe(
    '#/components/schemas/User',
  )
  expect(postOp?.responses?.['201']?.headers?.['X-Request-Id']).toBeTruthy()
  expect(postOp?.responses?.['201']?.content?.['application/json']?.schema?.$ref).toBe(
    '#/components/schemas/User',
  )
  expect(
    postOp?.responses?.['200']?.content?.['application/json']?.schema?.properties?.owner?.$ref,
  ).toBe('#/components/schemas/User')
  expect(doc.components?.schemas?.User?.properties?.age?.type).toBe('integer')

  // Reload right after edits and verify state survives intact
  await page.reload()
  await expect(page.getByLabel('API title')).toHaveValue('Chronicle API')
  await page
    .getByRole('region', { name: 'Paths' })
    .getByRole('button', { name: /^\/users\/\{id\}/ })
    .click()
  await expect(page.getByRole('region', { name: 'Request column' })).toContainText(
    '$ref: #/components/schemas/User',
  )

  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})

test('survives drag cancellations (Escape, window blur, off-target drop) and deleting a referenced template with Undo recovery', async ({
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

  // Create Account template, then return to starter /hello path canvas
  await page.getByRole('button', { name: 'Add template' }).click()
  const tplNameInput = page.getByLabel('Template name', { exact: true })
  await tplNameInput.fill('Account')
  await tplNameInput.press('Enter')
  await page.getByRole('button', { name: 'Back to /hello' }).click()

  const templateCard = page.getByRole('listitem', { name: 'Template Account', exact: true })
  const reqDropZone = page.getByLabel('Request body schema drop zone', { exact: true })
  const requestCol = page.getByRole('region', { name: 'Request column' })

  const srcBox = (await templateCard.boundingBox())!
  const dstBox = (await reqDropZone.boundingBox())!
  const startX = srcBox.x + 20
  const startY = srcBox.y + srcBox.height / 2
  const dstX = dstBox.x + dstBox.width / 2
  const dstY = dstBox.y + dstBox.height / 2

  // 1. Cancel drag mid-flight with Escape
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(startX + 12, startY + 2, { steps: 4 })
  await page.mouse.move(dstX, dstY, { steps: 8 })
  await expect(page.getByRole('status', { name: 'Dragging template Account' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.mouse.up()

  await expect(page.getByRole('status', { name: 'Dragging template Account' })).toBeHidden()
  await expect(requestCol).not.toContainText('$ref: #/components/schemas/Account')

  // 2. Cancel drag mid-flight with window blur
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(startX + 12, startY + 2, { steps: 4 })
  await page.mouse.move(dstX, dstY, { steps: 8 })
  await expect(page.getByRole('status', { name: 'Dragging template Account' })).toBeVisible()
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await page.mouse.up()

  await expect(page.getByRole('status', { name: 'Dragging template Account' })).toBeHidden()
  await expect(requestCol).not.toContainText('$ref: #/components/schemas/Account')

  // 3. Drop onto invalid off-target zone (header)
  await pointerDragTo(page, templateCard, page.getByRole('heading', { name: 'Akyuu' }))
  await expect(templateCard).toBeVisible()
  await expect(requestCol).not.toContainText('$ref: #/components/schemas/Account')

  // 4. Complete real drop, then delete referenced template and verify calm dangling-$ref UI + Undo
  await pointerDragTo(page, templateCard, reqDropZone)
  await expect(requestCol).toContainText('$ref: #/components/schemas/Account')

  await page.getByRole('button', { name: 'Delete template Account' }).click()
  await expect(requestCol).toContainText('Missing template: Account')

  // Undo restores Account and heals the dangling ref cleanly
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('listitem', { name: 'Template Account' })).toBeVisible()
  await expect(requestCol).not.toContainText('Missing template: Account')
  await expect(requestCol).toContainText('$ref: #/components/schemas/Account')

  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})
