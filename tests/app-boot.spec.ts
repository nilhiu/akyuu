import { expect, test } from '@playwright/test'

test('static build boots without errors even when localStorage holds corrupt state, preserves raw payload, and recovers on reset', async ({
  page,
}) => {
  const pageErrors: string[] = []
  const consoleErrors: string[] = []

  page.on('pageerror', (err) => pageErrors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text())
    }
  })

  await page.addInitScript(() => {
    window.localStorage.setItem('akyuu:draft', '{corrupt-unclosed-json')
  })

  await page.goto('/')

  await expect(page.getByRole('heading', { name: 'Akyuu' })).toBeVisible()
  const banner = page.getByRole('status', { name: 'Saved draft recovery' })
  await expect(banner).toBeVisible()

  // User can inspect the raw unparsed payload
  await banner.getByRole('button', { name: 'Inspect raw' }).click()
  await expect(banner).toContainText('{corrupt-unclosed-json')

  // Editing in memory does NOT silently overwrite the raw corrupt payload before reset
  await page.getByLabel('API title').fill('Recovered API')
  await page.getByLabel('API title').blur()
  const rawBeforeReset = await page.evaluate(() => window.localStorage.getItem('akyuu:draft'))
  expect(rawBeforeReset).toBe('{corrupt-unclosed-json')

  // Explicit reset replaces localStorage cleanly with valid JSON and dismisses the banner
  await banner.getByRole('button', { name: 'Reset saved draft' }).click()
  await expect(banner).toBeHidden()

  const savedAfterReset = await page.evaluate(() => window.localStorage.getItem('akyuu:draft'))
  expect(savedAfterReset).not.toBeNull()
  const parsed = JSON.parse(savedAfterReset!) as { info: { title: string }; openapi: string }
  expect(parsed.openapi).toBe('3.1.0')
  expect(parsed.info.title).toBe('Recovered API')

  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})
