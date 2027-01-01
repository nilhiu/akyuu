import { expect, test, type Locator, type Page } from '@playwright/test'

async function openCustomBody(container: Locator, dropZoneLabel: string) {
  await container.getByRole('button', { name: dropZoneLabel, exact: true }).click()
  await container
    .page()
    .getByRole('menu', { name: `Templates for ${dropZoneLabel}` })
    .getByRole('menuitem', { name: 'Custom YAML / JSON body' })
    .click()
}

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

test('authors nested YAML and pasted JSON schemas, drags templates onto bodies and YAML editors, and persists across reload', async ({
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

  // Add a new path and rename it -> {id} path parameter appears immediately before any method exists
  await page.getByRole('button', { name: 'Add path', exact: true }).click()
  const pathInput = page.getByLabel('Active path', { exact: true })
  await pathInput.fill('/users/{id}')
  await pathInput.press('Enter')

  const requestCol = page.getByRole('region', { name: 'Request column' })
  await expect(requestCol).toContainText('{id}')
  await requestCol.getByLabel('Path parameter id type', { exact: true }).selectOption('integer')
  await requestCol.getByLabel('Path parameter id description', { exact: true }).fill('User identifier')
  await requestCol.getByLabel('Path parameter id description', { exact: true }).blur()

  // Column 1: Add POST method and operation summary
  await page.getByRole('button', { name: 'Add POST method' }).click()
  await page.getByLabel('Operation summary').fill('Create user')
  await page.getByLabel('Operation summary').blur()

  // Column 2: Path parameter stays synced (no manual + path button); empty Query/Headers/Cookies
  // sections stay collapsed until added via the slim Parameters bar
  await expect(requestCol.getByRole('button', { name: 'Add path parameter' })).toHaveCount(0)
  await expect(requestCol).not.toContainText('Operation parameters')

  const pathParamsSection = requestCol.getByRole('region', { name: 'Path parameters' })
  const queryParamsSection = requestCol.getByRole('region', { name: 'Query parameters' })
  const headerParamsSection = requestCol.getByRole('region', { name: 'Header parameters' })
  const cookieParamsSection = requestCol.getByRole('region', { name: 'Cookie parameters' })

  await expect(pathParamsSection).toContainText('Path (1)')
  await expect(queryParamsSection).toHaveCount(0)
  await expect(headerParamsSection).toHaveCount(0)
  await expect(cookieParamsSection).toHaveCount(0)

  await requestCol.getByRole('button', { name: 'Add header parameter' }).click()
  await headerParamsSection.getByLabel('Header parameter 1 name').fill('X-Trace-Id')
  await headerParamsSection.getByLabel('Header parameter 1 name').blur()
  // Only the type <select> exists per parameter card — no location dropdown
  await expect(headerParamsSection.locator('select')).toHaveCount(1)

  await requestCol.getByRole('button', { name: 'Add query parameter' }).click()
  await queryParamsSection.getByLabel('Query parameter 1 name').fill('dryRun')
  await queryParamsSection.getByLabel('Query parameter 1 name').blur()

  await requestCol.getByRole('button', { name: 'Add cookie parameter' }).click()
  await cookieParamsSection.getByLabel('Cookie parameter 1 name').fill('sid')
  await cookieParamsSection.getByLabel('Cookie parameter 1 name').blur()

  await requestCol.getByRole('button', { name: 'Add query parameter' }).click()
  await queryParamsSection.getByLabel('Query parameter 2 name').fill('limit')
  await queryParamsSection.getByLabel('Query parameter 2 name').blur()
  await queryParamsSection.getByLabel('Query parameter 2 type').selectOption('integer')
  await queryParamsSection.getByLabel('Query parameter 2 required').check()

  // Remove the first query parameter while interleaved with header & cookie entries
  await queryParamsSection.getByRole('button', { name: 'Remove query parameter dryRun' }).click()
  await expect(queryParamsSection).toContainText('Query (1)')
  await expect(queryParamsSection.getByLabel('Query parameter 1 name')).toHaveValue('limit')

  // Empty Request Body starts collapsed to the unified drop/click control until opened
  const reqYaml = requestCol.getByLabel('Request body YAML schema', { exact: true })
  await expect(reqYaml).toHaveCount(0)
  await openCustomBody(requestCol, 'Request body schema drop zone')
  await expect(reqYaml).toBeFocused()
  await reqYaml.fill(
    [
      'name: ""',
      'location: unquoted string',
      'age: 12',
      'size: 54.2',
      'nested:',
      '  nest:',
      '    int: 2',
      '    st: st',
    ].join('\n'),
  )
  await reqYaml.blur()

  // Check generated OpenAPI schema preview icon toggle reflects inferred types
  await requestCol.getByRole('button', { name: 'Preview OpenAPI schema' }).click()
  await expect(requestCol).toContainText('"type": "integer"')
  await expect(requestCol).toContainText('"type": "number"')

  // Check YAML shortcuts "?" tooltip opens and dismisses cleanly on Escape
  await requestCol.getByRole('button', { name: 'YAML editor shortcuts' }).click()
  const shortcutsTip = requestCol.getByRole('tooltip')
  await expect(shortcutsTip).toContainText('Tab')
  await expect(shortcutsTip).toContainText('$ref: TemplateName')
  await page.keyboard.press('Escape')
  await expect(shortcutsTip).toBeHidden()

  // Column 3: Add next response (201) via header Add with a header, and paste raw JSON into Response 200
  const responsesCol = page.getByRole('region', { name: 'Responses column' })
  await responsesCol.getByRole('button', { name: 'Add response' }).click()

  const res201 = responsesCol.getByRole('article', { name: 'Response 201' })
  await res201.getByRole('button', { name: 'Add header to response 201' }).click()
  await res201.getByLabel('Header name X-Header').fill('X-Request-Id')
  await res201.getByLabel('Header name X-Header').press('Enter')

  const res200 = responsesCol.getByRole('article', { name: 'Response 200' })
  const res200Yaml = res200.getByLabel('Response 200 YAML schema', { exact: true })
  await expect(res200Yaml).toHaveCount(0)
  await openCustomBody(res200, 'Response 200 body schema drop zone')
  await res200Yaml.fill('{"id": 1, "active": true}')
  await res200Yaml.blur()

  // Create a User schema template in the sidebar and author its YAML
  await page.getByRole('button', { name: 'Add template' }).click()
  const tplNameInput = page.getByLabel('Template name', { exact: true })
  await tplNameInput.fill('User')
  await tplNameInput.press('Enter')

  const tplEditor = page.getByRole('region', { name: 'Template editor for User' })
  const tplYaml = tplEditor.getByLabel('Template User YAML schema', { exact: true })
  await tplYaml.fill('id: 1\nemail: ada@example.com\nscore: 9.5\n')
  await tplYaml.blur()

  // Return to /users/{id} path canvas
  await tplEditor.getByRole('button', { name: 'Back to /users/{id}' }).click()

  // Drag User template onto Request body (root $ref), Response 201 body (root $ref),
  // and Response 200 YAML editor (inserts nested $ref field)
  const userTemplateCard = page.getByRole('listitem', { name: 'Template User', exact: true })
  await pointerDragTo(
    page,
    userTemplateCard,
    page.getByLabel('Request body schema drop zone', { exact: true }),
  )
  await expect(requestCol).toContainText('$ref: #/components/schemas/User')
  await expect(requestCol).toContainText('email: ada@example.com')

  await pointerDragTo(
    page,
    userTemplateCard,
    page.getByLabel('Response 201 body schema drop zone', { exact: true }),
  )
  await expect(res201).toContainText('$ref: #/components/schemas/User')

  await pointerDragTo(
    page,
    userTemplateCard,
    res200.getByLabel('Response 200 YAML drop zone', { exact: true }),
  )
  await expect(res200Yaml).toHaveValue(/user:\s+\$ref: User/)

  // Observe real OpenAPI 3.1 JSON persisted to localStorage
  const persistedRaw = await page.evaluate(() => window.localStorage.getItem('akyuu:draft'))
  expect(persistedRaw).not.toBeNull()
  const doc = JSON.parse(persistedRaw!) as {
    openapi: string
    info: { title: string; version: string }
    paths: Record<
      string,
      {
        parameters?: Array<{
          name: string
          in: string
          required?: boolean
          description?: string
          schema?: { type?: string }
        }>
        post?: {
          summary?: string
          parameters?: Array<{
            name: string
            in: string
            required?: boolean
            schema?: { type?: string }
          }>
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
                    properties?: Record<string, { type?: string; $ref?: string }>
                  }
                  example?: Record<string, unknown>
                }
              >
            }
          >
        }
      }
    >
    components?: {
      schemas?: Record<
        string,
        {
          properties?: Record<string, { type?: string }>
          examples?: unknown[]
        }
      >
    }
  }

  expect(doc.openapi).toBe('3.1.0')
  expect(doc.info.title).toBe('Chronicle API')
  expect(doc.info.version).toBe('2.0.0')
  expect(doc.paths['/users/{id}']?.parameters).toEqual([
    {
      name: 'id',
      in: 'path',
      required: true,
      description: 'User identifier',
      schema: { type: 'integer' },
    },
  ])
  const postOp = doc.paths['/users/{id}']?.post
  expect(postOp?.summary).toBe('Create user')
  expect(postOp?.parameters?.map((p) => `${p.in}:${p.name}`)).toEqual([
    'header:X-Trace-Id',
    'cookie:sid',
    'query:limit',
  ])
  expect(postOp?.parameters?.[2]).toMatchObject({
    name: 'limit',
    in: 'query',
    required: true,
    schema: { type: 'integer' },
  })
  expect(postOp?.requestBody?.content?.['application/json']?.schema?.$ref).toBe(
    '#/components/schemas/User',
  )
  expect(postOp?.responses?.['201']?.headers?.['X-Request-Id']).toBeTruthy()
  expect(postOp?.responses?.['201']?.content?.['application/json']?.schema?.$ref).toBe(
    '#/components/schemas/User',
  )
  expect(
    postOp?.responses?.['200']?.content?.['application/json']?.schema?.properties?.id?.type,
  ).toBe('integer')
  expect(
    postOp?.responses?.['200']?.content?.['application/json']?.schema?.properties?.user?.$ref,
  ).toBe('#/components/schemas/User')
  expect(postOp?.responses?.['200']?.content?.['application/json']?.example).toEqual({
    id: 1,
    active: true,
  })
  expect(doc.components?.schemas?.User?.properties?.id?.type).toBe('integer')
  expect(doc.components?.schemas?.User?.properties?.score?.type).toBe('number')
  expect(doc.components?.schemas?.User?.examples).toEqual([
    { id: 1, email: 'ada@example.com', score: 9.5 },
  ])

  // Reload right after edits and verify state + YAML round-trip survive intact
  await page.reload()
  await expect(page.getByLabel('API title')).toHaveValue('Chronicle API')
  await page
    .getByRole('region', { name: 'Paths' })
    .getByRole('button', { name: /^\/users\/\{id\}/ })
    .click()
  await expect(
    page.getByRole('region', { name: 'Request column' }).getByLabel('Path parameter id type'),
  ).toHaveValue('integer')
  await expect(
    page
      .getByRole('region', { name: 'Request column' })
      .getByLabel('Path parameter id description'),
  ).toHaveValue('User identifier')
  await expect(
    page
      .getByRole('region', { name: 'Request column' })
      .getByRole('region', { name: 'Query parameters' })
      .getByLabel('Query parameter 1 name'),
  ).toHaveValue('limit')
  await expect(
    page
      .getByRole('region', { name: 'Request column' })
      .getByRole('region', { name: 'Header parameters' })
      .getByLabel('Header parameter 1 name'),
  ).toHaveValue('X-Trace-Id')
  await expect(
    page
      .getByRole('region', { name: 'Request column' })
      .getByRole('region', { name: 'Cookie parameters' })
      .getByLabel('Cookie parameter 1 name'),
  ).toHaveValue('sid')
  await expect(page.getByRole('region', { name: 'Request column' })).toContainText(
    '$ref: #/components/schemas/User',
  )
  await expect(
    page
      .getByRole('region', { name: 'Responses column' })
      .getByRole('article', { name: 'Response 200' })
      .getByLabel('Response 200 YAML schema', { exact: true }),
  ).toHaveValue(/id: 1[\s\S]*active: true[\s\S]*user:\s+\$ref: User/)

  // Rename User -> Member and confirm both root $ref and nested YAML update automatically
  await page.getByRole('button', { name: 'Edit template User' }).click()
  const renameInput = page.getByLabel('Template name', { exact: true })
  await renameInput.fill('Member')
  await renameInput.press('Enter')
  await page.getByRole('button', { name: 'Back to /users/{id}' }).click()

  await expect(page.getByRole('region', { name: 'Request column' })).toContainText(
    '$ref: #/components/schemas/Member',
  )
  await expect(
    page
      .getByRole('region', { name: 'Responses column' })
      .getByRole('article', { name: 'Response 200' })
      .getByLabel('Response 200 YAML schema', { exact: true }),
  ).toHaveValue(/user:\s+\$ref: Member/)

  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})

test('survives broken YAML mid-edit, drag cancellations (Escape, blur, off-target), and deleting referenced templates with Undo recovery', async ({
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

  // 1. Open collapsed Request body via unified menu, confirm Hide works while empty, then author YAML
  const requestCol = page.getByRole('region', { name: 'Request column' })
  const reqYaml = requestCol.getByLabel('Request body YAML schema', { exact: true })
  await expect(reqYaml).toHaveCount(0)
  await openCustomBody(requestCol, 'Request body schema drop zone')
  await requestCol.getByRole('button', { name: 'Hide empty body editor' }).click()
  await expect(reqYaml).toHaveCount(0)

  await openCustomBody(requestCol, 'Request body schema drop zone')
  await expect(reqYaml).toBeFocused()
  await page.keyboard.type('profile:')
  // Enter auto-indents 2 spaces after a mapping block opener
  await page.keyboard.press('Enter')
  await expect(reqYaml).toBeFocused()
  await page.keyboard.type('role: admin')
  await expect(reqYaml).toHaveValue('profile:\n  role: admin')

  // Alt+O toggles !opt on the active line and live summary reflects required/optional counts
  await page.keyboard.press('Alt+o')
  await expect(reqYaml).toHaveValue('profile:\n  role: !opt admin')
  await expect(requestCol.getByLabel('Schema field summary')).toHaveText('1 req·1 opt')

  // Header !opt toggle button toggles back to required without losing editor focus
  await requestCol.getByRole('button', { name: 'Toggle optional on current line' }).click()
  await expect(reqYaml).toBeFocused()
  await expect(reqYaml).toHaveValue('profile:\n  role: admin')
  await expect(requestCol.getByLabel('Schema field summary')).toHaveText('2 req')

  // Shift+Tab outdents the line while keeping focus; Tab re-indents; Escape blurs cleanly
  await page.keyboard.press('Shift+Tab')
  await expect(reqYaml).toBeFocused()
  await expect(reqYaml).toHaveValue('profile:\nrole: admin')
  await page.keyboard.press('Home')
  await page.keyboard.press('Tab')
  await expect(reqYaml).toHaveValue('profile:\n  role: admin')
  await page.keyboard.press('Escape')
  await expect(reqYaml).not.toBeFocused()

  const savedAfterTab = await page.evaluate(() => window.localStorage.getItem('akyuu:draft'))
  const tabDoc = JSON.parse(savedAfterTab!) as {
    paths: Record<
      string,
      {
        get?: {
          requestBody?: {
            content?: Record<
              string,
              {
                schema?: {
                  required?: string[]
                  properties?: {
                    profile?: {
                      required?: string[]
                      properties?: { role?: { type?: string } }
                    }
                  }
                }
              }
            >
          }
        }
      }
    >
  }
  const reqSchemaAfterTab =
    tabDoc.paths['/hello']?.get?.requestBody?.content?.['application/json']?.schema
  expect(reqSchemaAfterTab?.required).toEqual(['profile'])
  expect(reqSchemaAfterTab?.properties?.profile?.required).toEqual(['role'])
  expect(reqSchemaAfterTab?.properties?.profile?.properties?.role?.type).toBe('string')

  // Break YAML mid-edit and confirm calm error, clickable line/col jump, and last valid schema kept
  await reqYaml.fill('title: hello\ncount: 3\n')
  await reqYaml.blur()

  const compactHeight = await reqYaml.evaluate((el) => el.getBoundingClientRect().height)
  await reqYaml.fill('title: "unclosed\ncount: 3\n')
  await expect(requestCol).toContainText('YAML parse error')
  await expect(reqYaml).toHaveValue('title: "unclosed\ncount: 3\n')

  const jumpBtn = requestCol.getByRole('button', { name: /Jump to YAML error at line/ })
  await expect(jumpBtn).toBeVisible()
  await jumpBtn.click()
  await expect(reqYaml).toBeFocused()

  const savedWhileBroken = await page.evaluate(() => window.localStorage.getItem('akyuu:draft'))
  const brokenDoc = JSON.parse(savedWhileBroken!) as {
    paths: Record<
      string,
      {
        get?: {
          requestBody?: {
            content?: Record<string, { schema?: { properties?: Record<string, { type?: string }> } }>
          }
        }
      }
    >
  }
  expect(
    brokenDoc.paths['/hello']?.get?.requestBody?.content?.['application/json']?.schema?.properties
      ?.count?.type,
  ).toBe('integer')

  // Auto-grow check: taller YAML expands editor height above compact size
  const tallLines = Array.from({ length: 12 }, (_, idx) => `field${idx}: ${idx}`).join('\n')
  await reqYaml.fill(tallLines)
  const tallHeight = await reqYaml.evaluate((el) => el.getBoundingClientRect().height)
  expect(tallHeight).toBeGreaterThan(compactHeight)

  // Fix YAML and confirm error clears
  await reqYaml.fill('title: fixed\n')
  await reqYaml.blur()
  await expect(requestCol).not.toContainText('YAML parse error')

  // 2. Create a tall Account template (> 8 lines) to also verify expandable template preview
  await page.getByRole('button', { name: 'Add template' }).click()
  const tplNameInput = page.getByLabel('Template name', { exact: true })
  await tplNameInput.fill('Account')
  await tplNameInput.press('Enter')
  const accountYaml = page.getByLabel('Template Account YAML schema', { exact: true })
  await accountYaml.fill(
    [
      'id: 1',
      'name: Ada',
      'email: ada@example.com',
      'role: admin',
      'active: true',
      'plan: pro',
      'region: eu',
      'locale: en',
      'timezone: UTC',
      'hiddenBottomField: revealed',
    ].join('\n'),
  )
  await accountYaml.blur()
  await page.getByRole('button', { name: 'Back to /hello' }).click()

  const templateCard = page.getByRole('listitem', { name: 'Template Account', exact: true })
  const reqDropZone = page.getByLabel('Request body schema drop zone', { exact: true })
  const res200 = page
    .getByRole('region', { name: 'Responses column' })
    .getByRole('article', { name: 'Response 200' })
  await openCustomBody(res200, 'Response 200 body schema drop zone')
  const res200YamlDrop = res200.getByLabel('Response 200 YAML drop zone', { exact: true })

  const srcBox = (await templateCard.boundingBox())!
  const dstBox = (await reqDropZone.boundingBox())!
  const startX = srcBox.x + 20
  const startY = srcBox.y + srcBox.height / 2
  const dstX = dstBox.x + dstBox.width / 2
  const dstY = dstBox.y + dstBox.height / 2

  // 3. Cancel drag mid-flight with Escape
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(startX + 12, startY + 2, { steps: 4 })
  await page.mouse.move(dstX, dstY, { steps: 8 })
  await expect(page.getByRole('status', { name: 'Dragging template Account' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.mouse.up()

  await expect(page.getByRole('status', { name: 'Dragging template Account' })).toBeHidden()
  await expect(requestCol).not.toContainText('$ref: #/components/schemas/Account')

  // 4. Cancel drag mid-flight with window blur
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(startX + 12, startY + 2, { steps: 4 })
  await page.mouse.move(dstX, dstY, { steps: 8 })
  await expect(page.getByRole('status', { name: 'Dragging template Account' })).toBeVisible()
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await page.mouse.up()

  await expect(page.getByRole('status', { name: 'Dragging template Account' })).toBeHidden()
  await expect(requestCol).not.toContainText('$ref: #/components/schemas/Account')

  // 5. Drop onto invalid off-target zone (header)
  await pointerDragTo(page, templateCard, page.getByRole('heading', { name: 'Akyuu' }))
  await expect(templateCard).toBeVisible()
  await expect(requestCol).not.toContainText('$ref: #/components/schemas/Account')

  // 6. Complete root drop AND nested YAML drop, verify 8-line expandable preview, then delete referenced template and verify Undo recovery
  await pointerDragTo(page, templateCard, reqDropZone)
  await expect(requestCol).toContainText('$ref: #/components/schemas/Account')
  await expect(requestCol).not.toContainText('hiddenBottomField: revealed')
  await requestCol.getByRole('button', { name: 'Show 2 more lines' }).click()
  await expect(requestCol).toContainText('hiddenBottomField: revealed')
  await requestCol.getByRole('button', { name: 'Show less' }).click()
  await expect(requestCol).not.toContainText('hiddenBottomField: revealed')

  await pointerDragTo(page, templateCard, res200YamlDrop)
  await expect(
    res200.getByLabel('Response 200 YAML schema', { exact: true }),
  ).toHaveValue(/account:\s+\$ref: Account/)

  await page.getByRole('button', { name: 'Delete template Account' }).click()
  await expect(requestCol).toContainText('Missing template: Account')
  await expect(res200).toContainText('Missing template: Account')

  // Undo restores Account and heals both root and nested dangling refs cleanly
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('listitem', { name: 'Template Account' })).toBeVisible()
  await expect(requestCol).not.toContainText('Missing template: Account')
  await expect(res200).not.toContainText('Missing template: Account')

  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})

test('syncs path parameters from path input across methods, renames, undo, and malformed templates', async ({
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

  const requestCol = page.getByRole('region', { name: 'Request column' })
  const methodCol = page.getByRole('region', { name: 'Method column' })

  // Starter /hello path has no {param} segments, so empty parameter sections stay hidden behind the slim bar
  await expect(requestCol.getByRole('region', { name: 'Path parameters' })).toHaveCount(0)
  await expect(requestCol.getByRole('region', { name: 'Query parameters' })).toHaveCount(0)
  await expect(requestCol.getByRole('region', { name: 'Header parameters' })).toHaveCount(0)
  await expect(requestCol.getByRole('region', { name: 'Cookie parameters' })).toHaveCount(0)
  await expect(requestCol.getByRole('button', { name: 'Add query parameter' })).toBeVisible()
  await expect(requestCol.getByRole('button', { name: 'Add header parameter' })).toBeVisible()
  await expect(requestCol.getByRole('button', { name: 'Add cookie parameter' })).toBeVisible()

  // Create a path with two path parameters before adding any method
  await page.getByRole('button', { name: 'Add path', exact: true }).click()
  const pathInput = page.getByLabel('Active path', { exact: true })
  await pathInput.fill('/api/v1/orgs/{orgId}/users/{id}')
  await pathInput.press('Enter')

  await expect(requestCol).toContainText('{orgId}')
  await expect(requestCol).toContainText('{id}')
  await requestCol.getByLabel('Path parameter id type', { exact: true }).selectOption('integer')
  await requestCol.getByLabel('Path parameter id description', { exact: true }).fill('User key')
  await requestCol.getByLabel('Path parameter id description', { exact: true }).blur()

  // Add GET and DELETE and verify path parameters are shared across both methods
  await page.getByRole('button', { name: 'Add GET method' }).click()
  await expect(requestCol.getByLabel('Path parameter id type', { exact: true })).toHaveValue(
    'integer',
  )
  await expect(
    requestCol.getByLabel('Path parameter id description', { exact: true }),
  ).toHaveValue('User key')

  await page.getByRole('button', { name: 'Add DELETE method' }).click()
  await expect(requestCol.getByLabel('Path parameter id type', { exact: true })).toHaveValue(
    'integer',
  )
  await expect(
    requestCol.getByLabel('Path parameter id description', { exact: true }),
  ).toHaveValue('User key')

  // Rename {id} -> {userId} in the path input and observe preserved type + description
  await pathInput.fill('/api/v1/orgs/{orgId}/users/{userId}')
  await pathInput.press('Enter')
  await expect(requestCol).not.toContainText('{id}')
  await expect(requestCol).toContainText('{userId}')
  await expect(requestCol.getByLabel('Path parameter userId type', { exact: true })).toHaveValue(
    'integer',
  )
  await expect(
    requestCol.getByLabel('Path parameter userId description', { exact: true }),
  ).toHaveValue('User key')

  // Switch back to GET to confirm the renamed path parameter updated for all methods
  await methodCol.getByRole('button', { name: /^get\b/i }).click()
  await expect(requestCol.getByLabel('Path parameter userId type', { exact: true })).toHaveValue(
    'integer',
  )

  // Remove all parameters from path, then Undo in a single step to restore path + metadata
  await pathInput.fill('/api/v1/orgs')
  await pathInput.press('Enter')
  await expect(requestCol).not.toContainText('{orgId}')
  await expect(requestCol).not.toContainText('{userId}')

  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(pathInput).toHaveValue('/api/v1/orgs/{orgId}/users/{userId}')
  await expect(requestCol.getByLabel('Path parameter userId type', { exact: true })).toHaveValue(
    'integer',
  )
  await expect(
    requestCol.getByLabel('Path parameter userId description', { exact: true }),
  ).toHaveValue('User key')

  // Chaos inputs: malformed braces and duplicate parameter names never crash the app
  await pathInput.fill('/api/v1/users/{unclosed')
  await pathInput.press('Enter')
  await expect(requestCol).not.toContainText('{unclosed}')

  await pathInput.fill('/api/v1/users/{}')
  await pathInput.press('Enter')
  await expect(requestCol.getByRole('region', { name: 'Path parameters' })).toHaveCount(0)
  await expect(requestCol.getByRole('button', { name: 'Add query parameter' })).toBeVisible()

  await pathInput.fill('/api/v1/users/{id}/friends/{id}')
  await pathInput.press('Enter')
  await expect(requestCol.getByLabel('Path parameter id type', { exact: true })).toHaveCount(1)

  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})

test('surfaces imported $ref and non-standard operation parameters safely without dropping them', async ({
  page,
}) => {
  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  page.on('pageerror', (err) => pageErrors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text())
  })

  await page.addInitScript(() => {
    window.localStorage.setItem(
      'akyuu:draft',
      JSON.stringify({
        openapi: '3.1.0',
        info: { title: 'Imported API', version: '1.0.0' },
        paths: {
          '/search': {
            get: {
              parameters: [
                { name: 'q', in: 'query', schema: { type: 'string' } },
                { $ref: '#/components/parameters/SharedPage' },
                { name: 'raw', in: 'querystring', schema: { type: 'string' } },
              ],
              responses: { '200': { description: 'OK' } },
            },
          },
        },
        components: { schemas: {} },
      }),
    )
  })

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')

  const requestCol = page.getByRole('region', { name: 'Request column' })
  const querySection = requestCol.getByRole('region', { name: 'Query parameters' })
  const otherSection = requestCol.getByRole('region', { name: 'Other parameters' })

  await expect(querySection).toContainText('Query (1)')
  await expect(querySection.getByLabel('Query parameter 1 name')).toHaveValue('q')

  await expect(otherSection).toContainText('Other parameters (2)')
  await expect(otherSection).toContainText('$ref: #/components/parameters/SharedPage')
  await expect(otherSection).toContainText('querystring')

  await otherSection.getByLabel('Other parameter 2 description').fill('Raw query payload')
  await otherSection.getByLabel('Other parameter 2 description').blur()
  await otherSection
    .getByRole('button', { name: 'Remove referenced parameter #/components/parameters/SharedPage' })
    .click()

  await expect(otherSection).toContainText('Other parameters (1)')

  const persisted = await page.evaluate(() => window.localStorage.getItem('akyuu:draft'))
  const doc = JSON.parse(persisted!) as {
    paths: Record<
      string,
      { get?: { parameters?: Array<{ name?: string; in?: string; description?: string }> } }
    >
  }
  expect(doc.paths['/search']?.get?.parameters).toEqual([
    { name: 'q', in: 'query', schema: { type: 'string' } },
    {
      name: 'raw',
      in: 'querystring',
      description: 'Raw query payload',
      schema: { type: 'string' },
    },
  ])

  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})

test('auto-groups nested API paths in the sidebar with collapse, add-in-group, bulk rename, bulk delete, undo, reload, and chaos inputs', async ({
  page,
}) => {
  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  page.on('pageerror', (err) => pageErrors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text())
  })

  await page.addInitScript(() => {
    // Seed only once so page.reload() observes persisted edits instead of resetting
    if (window.localStorage.getItem('akyuu:draft') !== null) return
    window.localStorage.setItem(
      'akyuu:draft',
      JSON.stringify({
        openapi: '3.1.0',
        info: { title: 'Versioned API', version: '1.0.0' },
        paths: {
          '/api/v1/users': {
            get: { responses: { '200': { description: 'OK' } } },
            post: { responses: { '201': { description: 'Created' } } },
          },
          '/api/v1/users/{id}': {
            parameters: [
              { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
            ],
            get: { responses: { '200': { description: 'OK' } } },
            delete: { responses: { '204': { description: 'No Content' } } },
          },
          '/api/v1/posts': {
            get: { responses: { '200': { description: 'OK' } } },
          },
          '/api/v1/posts/{id}': {
            parameters: [
              { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
            ],
            get: { responses: { '200': { description: 'OK' } } },
          },
          '/api/v2/users': {
            get: { responses: { '200': { description: 'OK' } } },
          },
          '/api/v2/posts': {
            get: { responses: { '200': { description: 'OK' } } },
          },
          '/hello': {
            get: { responses: { '200': { description: 'OK' } } },
          },
        },
        components: { schemas: {} },
      }),
    )
  })

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')

  const sidebar = page.getByLabel('Workspace sidebar', { exact: true })
  const pathsSection = page.getByRole('region', { name: 'Paths' })
  const apiGroup = pathsSection.getByRole('group', { name: 'Group /api', exact: true })
  const v1Group = apiGroup.getByRole('group', { name: 'Group /api/v1', exact: true })
  const v1UsersGroup = v1Group.getByRole('group', { name: 'Group /api/v1/users', exact: true })
  const v1PostsGroup = v1Group.getByRole('group', { name: 'Group /api/v1/posts', exact: true })
  const v2Group = apiGroup.getByRole('group', { name: 'Group /api/v2', exact: true })

  // Observe nested groups, merged exact-path headers (no redundant '/' leaf), relative labels, and tooltips
  await expect(pathsSection).toContainText(/Paths\s*\(7\)/)
  await expect(apiGroup).toBeVisible()
  await expect(v1UsersGroup).toBeVisible()
  await expect(v1PostsGroup).toBeVisible()
  await expect(v2Group).toBeVisible()
  await expect(pathsSection.getByRole('button', { name: /^\/hello\b/ })).toBeVisible()
  await expect(v1UsersGroup.getByRole('button', { name: '/', exact: true })).toHaveCount(0)
  await expect(v1PostsGroup.getByRole('button', { name: '/', exact: true })).toHaveCount(0)

  const userByIdRow = v1UsersGroup.getByRole('listitem').first()
  const userByIdBtn = v1UsersGroup.getByRole('button', { name: /^\/\{id\}(\s|$)/ })
  await expect(userByIdBtn).toHaveAttribute('title', '/api/v1/users/{id}')
  await userByIdBtn.click()
  await expect(page.getByLabel('Active path', { exact: true })).toHaveValue('/api/v1/users/{id}')

  // Hovering a path reveals chained half-pill method badges emerging directly from the path pill's right curve
  const sidebarBox = await sidebar.boundingBox()
  const rowBox = await userByIdRow.boundingBox()
  expect(sidebarBox).not.toBeNull()
  expect(rowBox).not.toBeNull()
  await userByIdBtn.hover()
  const userByIdTooltip = page.getByRole('tooltip', { name: 'Methods for /api/v1/users/{id}' })
  await expect(userByIdTooltip).toBeVisible()
  await expect(userByIdTooltip).toContainText(/get/i)
  await expect(userByIdTooltip).toContainText(/delete/i)
  const userByIdTooltipBox = await userByIdTooltip.boundingBox()
  expect(userByIdTooltipBox).not.toBeNull()
  expect(userByIdTooltipBox!.x).toBeGreaterThanOrEqual(rowBox!.x + rowBox!.width - 20)
  expect(userByIdTooltipBox!.x).toBeLessThanOrEqual(rowBox!.x + rowBox!.width)
  expect(userByIdTooltipBox!.x + userByIdTooltipBox!.width).toBeGreaterThan(
    sidebarBox!.x + sidebarBox!.width,
  )

  // Clicking a merged endpoint-group label selects its exact path and hovering floats its methods
  const usersHeaderBtn = v1UsersGroup.getByRole('button', { name: '/users', exact: true })
  await expect(usersHeaderBtn).toHaveAttribute('title', '/api/v1/users')
  await usersHeaderBtn.hover()
  const usersTooltip = page.getByRole('tooltip', { name: 'Methods for /api/v1/users' })
  await expect(usersTooltip).toBeVisible()
  await expect(usersTooltip).toContainText(/get/i)
  await expect(usersTooltip).toContainText(/post/i)
  await usersHeaderBtn.click()
  await expect(page.getByLabel('Active path', { exact: true })).toHaveValue('/api/v1/users')

  // Escape dismisses the floating badge pill cleanly; re-select /{id} for collapse probe
  await page.keyboard.press('Escape')
  await expect(usersTooltip).toHaveCount(0)
  await userByIdBtn.click()
  await expect(page.getByLabel('Active path', { exact: true })).toHaveValue('/api/v1/users/{id}')

  // Pure virtual group (/api/v1) shows no method tooltip on hover
  const toggleV1 = v1Group.getByRole('button', { name: 'Toggle group /api/v1', exact: true })
  await toggleV1.hover()
  await expect(page.getByRole('tooltip', { name: /^Methods for / })).toHaveCount(0)

  // Collapse and expand a group containing the currently active path
  await expect(toggleV1).toHaveAttribute('aria-expanded', 'true')
  await toggleV1.click()
  await expect(toggleV1).toHaveAttribute('aria-expanded', 'false')
  await expect(v1UsersGroup).toBeHidden()
  await expect(page.getByLabel('Active path', { exact: true })).toHaveValue('/api/v1/users/{id}')
  await toggleV1.click()
  await expect(v1UsersGroup).toBeVisible()

  // Collapse /api/v2, hover to reveal group actions, then click Add -> auto-expands and creates /api/v2/new-path
  const toggleV2 = v2Group.getByRole('button', { name: 'Toggle group /api/v2', exact: true })
  await toggleV2.click()
  await expect(toggleV2).toHaveAttribute('aria-expanded', 'false')
  await toggleV2.hover()
  await v2Group.getByRole('button', { name: 'Add path to group /api/v2', exact: true }).click()
  await expect(toggleV2).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByLabel('Active path', { exact: true })).toHaveValue('/api/v2/new-path')
  const newPathBtn = v2Group.getByRole('button', { name: /^\/new-path\b/ })
  await expect(newPathBtn).toBeVisible()

  // Hovering a methodless path renders no floating badge tooltip
  await newPathBtn.hover()
  await expect(page.getByRole('tooltip', { name: /^Methods for / })).toHaveCount(0)

  // Inline rename collision is rejected calmly; cancel exits without corrupting state
  await toggleV2.hover()
  await v2Group.getByRole('button', { name: 'Rename group /api/v2', exact: true }).click()
  const renameInput = v2Group.getByLabel('Rename group /api/v2 prefix', { exact: true })
  await expect(renameInput).toHaveValue('/api/v2')
  await renameInput.fill('/api/v1')
  await renameInput.press('Enter')
  await expect(v2Group.getByRole('alert')).toHaveText('Already exists')
  await v2Group.getByRole('button', { name: 'Cancel renaming group /api/v2', exact: true }).click()
  await expect(renameInput).toHaveCount(0)
  await expect(page.getByLabel('Active path', { exact: true })).toHaveValue('/api/v2/new-path')

  // Valid bulk rename /api/v2 -> /api/v3 updates sidebar, active path, and pure OpenAPI storage
  await toggleV2.hover()
  await v2Group.getByRole('button', { name: 'Rename group /api/v2', exact: true }).click()
  const renameInput2 = v2Group.getByLabel('Rename group /api/v2 prefix', { exact: true })
  await renameInput2.fill('/api/v3')
  await renameInput2.press('Enter')

  const v3Group = apiGroup.getByRole('group', { name: 'Group /api/v3', exact: true })
  await expect(v3Group).toBeVisible()
  await expect(v2Group).toHaveCount(0)
  await expect(page.getByLabel('Active path', { exact: true })).toHaveValue('/api/v3/new-path')

  const persistedRaw = await page.evaluate(() => window.localStorage.getItem('akyuu:draft'))
  const persistedDoc = JSON.parse(persistedRaw!) as Record<string, unknown> & {
    paths: Record<string, unknown>
  }
  expect(Object.keys(persistedDoc).sort()).toEqual(['components', 'info', 'openapi', 'paths'])
  expect(Object.keys(persistedDoc.paths)).toContain('/api/v3/users')
  expect(Object.keys(persistedDoc.paths)).toContain('/api/v3/posts')
  expect(Object.keys(persistedDoc.paths)).toContain('/api/v3/new-path')
  expect(Object.keys(persistedDoc.paths)).not.toContain('/api/v2/users')

  // Reload confirms persistence and clean re-derivation of nested groups
  await page.reload()
  const reloadedV3 = page
    .getByRole('region', { name: 'Paths' })
    .getByRole('group', { name: 'Group /api/v3', exact: true })
  await expect(reloadedV3).toBeVisible()
  await expect(reloadedV3.getByRole('button', { name: /^\/new-path\b/ })).toBeVisible()

  // Delete entire /api/v3 group in one click, then restore it cleanly with Undo
  await reloadedV3.getByRole('button', { name: 'Toggle group /api/v3', exact: true }).hover()
  await reloadedV3.getByRole('button', { name: 'Delete group /api/v3', exact: true }).click()
  await expect(reloadedV3).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Paths' })).toContainText(/Paths\s*\(5\)/)

  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(reloadedV3).toBeVisible()
  await expect(page.getByRole('region', { name: 'Paths' })).toContainText(/Paths\s*\(8\)/)

  // Chaos: add non-canonical slash paths and observe clean grouping without masking raw keys
  await page.getByRole('button', { name: 'Add path', exact: true }).click()
  const activePathInput = page.getByLabel('Active path', { exact: true })
  await activePathInput.fill('/weird//alpha')
  await activePathInput.press('Enter')
  await page.getByRole('button', { name: 'Add path', exact: true }).click()
  await activePathInput.fill('weird/beta')
  await activePathInput.press('Enter')

  const weirdGroup = page
    .getByRole('region', { name: 'Paths' })
    .getByRole('group', { name: 'Group /weird', exact: true })
  await expect(weirdGroup).toBeVisible()
  await expect(weirdGroup.getByRole('button', { name: /^\/weird\/\/alpha\b/ })).toBeVisible()
  await expect(weirdGroup.getByRole('button', { name: /^weird\/beta\b/ })).toBeVisible()

  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})

test('keeps Method, Request, and Responses column headers flush across empty and active method states', async ({
  page,
}) => {
  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  page.on('pageerror', (err) => pageErrors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text())
  })

  const measureHeaders = async () => {
    const methodBox = await page
      .getByRole('region', { name: 'Method column' })
      .locator('header')
      .first()
      .boundingBox()
    const requestBox = await page
      .getByRole('region', { name: 'Request column' })
      .locator('header')
      .first()
      .boundingBox()
    const responsesBox = await page
      .getByRole('region', { name: 'Responses column' })
      .locator('header')
      .first()
      .boundingBox()

    expect(methodBox).not.toBeNull()
    expect(requestBox).not.toBeNull()
    expect(responsesBox).not.toBeNull()
    return { method: methodBox!, request: requestBox!, responses: responsesBox! }
  }

  const expectFlushHeaders = (boxes: {
    method: { y: number; height: number }
    request: { y: number; height: number }
    responses: { y: number; height: number }
  }) => {
    expect(Math.abs(boxes.method.y - boxes.request.y)).toBeLessThanOrEqual(0.5)
    expect(Math.abs(boxes.method.y - boxes.responses.y)).toBeLessThanOrEqual(0.5)
    expect(Math.abs(boxes.method.height - boxes.request.height)).toBeLessThanOrEqual(0.5)
    expect(Math.abs(boxes.method.height - boxes.responses.height)).toBeLessThanOrEqual(0.5)
  }

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')

  // Add a fresh empty path (0 methods) and measure baseline header alignment
  await page.getByRole('button', { name: 'Add path', exact: true }).click()
  const emptyBoxes = await measureHeaders()
  expectFlushHeaders(emptyBoxes)

  // Add GET method (introduces MethodBadge in Request/Responses and + Add button in Responses)
  await page.getByRole('button', { name: 'Add GET method' }).click()
  const getBoxes = await measureHeaders()
  expectFlushHeaders(getBoxes)
  expect(Math.abs(getBoxes.method.height - emptyBoxes.method.height)).toBeLessThanOrEqual(0.5)

  // Add OPTIONS method + another response and check alignment at narrow 3-column lg width (1024px)
  await page.getByRole('button', { name: 'Add OPTIONS method' }).click()
  await page.getByRole('region', { name: 'Responses column' }).getByRole('button', { name: 'Add response' }).click()
  await page.setViewportSize({ width: 1024, height: 768 })
  const narrowBoxes = await measureHeaders()
  expectFlushHeaders(narrowBoxes)
  expect(Math.abs(narrowBoxes.method.height - emptyBoxes.method.height)).toBeLessThanOrEqual(0.5)

  // Remove methods back to empty and confirm headers stay flush with zero height jump
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByRole('button', { name: 'Remove OPTIONS method' }).click()
  await page.getByRole('button', { name: 'Remove GET method' }).click()
  const returnedEmptyBoxes = await measureHeaders()
  expectFlushHeaders(returnedEmptyBoxes)
  expect(Math.abs(returnedEmptyBoxes.method.height - emptyBoxes.method.height)).toBeLessThanOrEqual(0.5)

  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})

test('resets CommitInput errors across method switches, cancels cleanly on Escape, blocks x-* renames, and flushes typing on reload', async ({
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

  // Escape on CommitInput cancels without committing the draft
  const pathInput = page.getByLabel('Active path', { exact: true })
  await pathInput.fill('/cancelled-path')
  await pathInput.press('Escape')
  await expect(pathInput).toHaveValue('/hello')

  // Renaming a path to x-* shows calm inline error and keeps the path visible
  await pathInput.fill('x-hidden')
  await pathInput.press('Enter')
  await expect(page.getByRole('alert')).toContainText('Cannot start with x-')
  await expect(page.getByLabel('Workspace sidebar')).toContainText('/hello')
  await pathInput.press('Escape')
  await expect(pathInput).toHaveValue('/hello')

  // Add POST alongside GET (both have a 200 response) and trigger a duplicate error on GET's 200
  await page.getByRole('button', { name: 'Add POST method' }).click()
  await page.getByRole('region', { name: 'Method column' }).getByRole('button', { name: /^get\s/i }).click()

  const responsesCol = page.getByRole('region', { name: 'Responses column' })
  await responsesCol.getByRole('button', { name: 'Add response' }).click() // adds 201

  // Renaming status to x-* is rejected cleanly
  const status200 = responsesCol.getByLabel('Status code 200', { exact: true })
  await status200.fill('x-200')
  await status200.press('Enter')
  await expect(responsesCol.getByRole('alert')).toContainText('Cannot start with x-')

  // Duplicate status error on GET 200 does NOT leak when switching to POST (which also has 200)
  await status200.fill('201')
  await status200.press('Enter')
  await expect(responsesCol.getByRole('alert')).toContainText('Already exists')

  await page.getByRole('region', { name: 'Method column' }).getByRole('button', { name: /^post\s/i }).click()
  await expect(responsesCol.getByRole('alert')).toHaveCount(0)
  await expect(responsesCol.getByLabel('Status code 200', { exact: true })).toHaveValue('200')

  // Typing rapidly without blurring and reloading flushes deferred keystrokes via pagehide/visibilitychange
  const titleInput = page.getByLabel('API title')
  await titleInput.click()
  await titleInput.fill('')
  await titleInput.pressSequentially('Unsaved Burst Title')
  await page.reload()
  await expect(page.getByLabel('API title')).toHaveValue('Unsaved Burst Title')

  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})
