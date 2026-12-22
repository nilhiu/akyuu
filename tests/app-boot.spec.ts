import { expect, test } from '@playwright/test'

test('static build boots without errors even when localStorage holds corrupt state', async ({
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
  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})
