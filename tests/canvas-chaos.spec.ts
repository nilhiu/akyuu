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

  // Column 2: Path parameter stays synced (no manual + path button); add interleaved header, query,
  // and cookie parameters across separate peer sections (no location dropdown)
  await expect(requestCol.getByRole('button', { name: 'Add path parameter' })).toHaveCount(0)
  await expect(requestCol).not.toContainText('Operation parameters')

  const pathParamsSection = requestCol.getByRole('region', { name: 'Path parameters' })
  const queryParamsSection = requestCol.getByRole('region', { name: 'Query parameters' })
  const headerParamsSection = requestCol.getByRole('region', { name: 'Header parameters' })
  const cookieParamsSection = requestCol.getByRole('region', { name: 'Cookie parameters' })

  await expect(pathParamsSection).toContainText('Path (1)')
  await expect(queryParamsSection).toContainText('Query (0)')
  await expect(headerParamsSection).toContainText('Headers (0)')
  await expect(cookieParamsSection).toContainText('Cookies (0)')

  await headerParamsSection.getByRole('button', { name: 'Add header parameter' }).click()
  await headerParamsSection.getByLabel('Header parameter 1 name').fill('X-Trace-Id')
  await headerParamsSection.getByLabel('Header parameter 1 name').blur()
  // Only the type <select> exists per parameter card — no location dropdown
  await expect(headerParamsSection.locator('select')).toHaveCount(1)

  await queryParamsSection.getByRole('button', { name: 'Add query parameter' }).click()
  await queryParamsSection.getByLabel('Query parameter 1 name').fill('dryRun')
  await queryParamsSection.getByLabel('Query parameter 1 name').blur()

  await cookieParamsSection.getByRole('button', { name: 'Add cookie parameter' }).click()
  await cookieParamsSection.getByLabel('Cookie parameter 1 name').fill('sid')
  await cookieParamsSection.getByLabel('Cookie parameter 1 name').blur()

  await queryParamsSection.getByRole('button', { name: 'Add query parameter' }).click()
  await queryParamsSection.getByLabel('Query parameter 2 name').fill('limit')
  await queryParamsSection.getByLabel('Query parameter 2 name').blur()
  await queryParamsSection.getByLabel('Query parameter 2 type').selectOption('integer')
  await queryParamsSection.getByLabel('Query parameter 2 required').check()

  // Remove the first query parameter while interleaved with header & cookie entries
  await queryParamsSection.getByRole('button', { name: 'Remove query parameter dryRun' }).click()
  await expect(queryParamsSection).toContainText('Query (1)')
  await expect(queryParamsSection.getByLabel('Query parameter 1 name')).toHaveValue('limit')

  const reqYaml = requestCol.getByLabel('Request body YAML schema', { exact: true })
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

  // Check generated OpenAPI schema preview reflects inferred types
  await requestCol.getByText('Preview OpenAPI schema').click()
  await expect(requestCol).toContainText('"type": "integer"')
  await expect(requestCol).toContainText('"type": "number"')

  // Column 3: Add 201 response with a header, and paste raw JSON into Response 200
  const responsesCol = page.getByRole('region', { name: 'Responses column' })
  await responsesCol.getByRole('button', { name: 'Add 201 response' }).click()

  const res201 = responsesCol.getByRole('article', { name: 'Response 201' })
  await res201.getByRole('button', { name: 'Add header to response 201' }).click()
  await res201.getByLabel('Header name X-Header').fill('X-Request-Id')
  await res201.getByLabel('Header name X-Header').press('Enter')

  const res200 = responsesCol.getByRole('article', { name: 'Response 200' })
  const res200Yaml = res200.getByLabel('Response 200 YAML schema', { exact: true })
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

  // 1. Author YAML using Tab / Shift+Tab / Escape directly inside the textarea
  const requestCol = page.getByRole('region', { name: 'Request column' })
  const reqYaml = requestCol.getByLabel('Request body YAML schema', { exact: true })
  await reqYaml.click()
  await page.keyboard.type('profile:')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await expect(reqYaml).toBeFocused()
  await page.keyboard.type('role: admin')
  await expect(reqYaml).toHaveValue('profile:\n  role: admin')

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
                  properties?: {
                    profile?: { properties?: { role?: { type?: string } } }
                  }
                }
              }
            >
          }
        }
      }
    >
  }
  expect(
    tabDoc.paths['/hello']?.get?.requestBody?.content?.['application/json']?.schema?.properties
      ?.profile?.properties?.role?.type,
  ).toBe('string')

  // Break YAML mid-edit and confirm calm error + last valid schema kept
  await reqYaml.fill('title: hello\ncount: 3\n')
  await reqYaml.blur()

  await reqYaml.fill('title: "unclosed')
  await expect(requestCol).toContainText('YAML parse error')
  await expect(reqYaml).toHaveValue('title: "unclosed')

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

  // Fix YAML and confirm error clears
  await reqYaml.fill('title: fixed\n')
  await reqYaml.blur()
  await expect(requestCol).not.toContainText('YAML parse error')

  // 2. Create Account template, then return to starter /hello path canvas
  await page.getByRole('button', { name: 'Add template' }).click()
  const tplNameInput = page.getByLabel('Template name', { exact: true })
  await tplNameInput.fill('Account')
  await tplNameInput.press('Enter')
  await page.getByRole('button', { name: 'Back to /hello' }).click()

  const templateCard = page.getByRole('listitem', { name: 'Template Account', exact: true })
  const reqDropZone = page.getByLabel('Request body schema drop zone', { exact: true })
  const res200 = page
    .getByRole('region', { name: 'Responses column' })
    .getByRole('article', { name: 'Response 200' })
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

  // 6. Complete root drop AND nested YAML drop, then delete referenced template and verify Undo recovery
  await pointerDragTo(page, templateCard, reqDropZone)
  await expect(requestCol).toContainText('$ref: #/components/schemas/Account')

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

  // Starter /hello path has no {param} segments, so Path section stays hidden while Query/Headers/Cookies show
  await expect(requestCol.getByRole('region', { name: 'Path parameters' })).toHaveCount(0)
  await expect(requestCol.getByRole('region', { name: 'Query parameters' })).toContainText(
    'Query (0)',
  )
  await expect(requestCol.getByRole('region', { name: 'Header parameters' })).toContainText(
    'Headers (0)',
  )
  await expect(requestCol.getByRole('region', { name: 'Cookie parameters' })).toContainText(
    'Cookies (0)',
  )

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
  await expect(requestCol.getByRole('region', { name: 'Query parameters' })).toContainText(
    'Query (0)',
  )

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
