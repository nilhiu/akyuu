import { expect, test } from '@playwright/test'

test('toggles between Akyuu Light and Dark themes, persists across reload, keeps draft history clean, and survives corrupt theme storage', async ({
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

  // Defaults to Akyuu Light on first load
  await expect(page.locator('html')).not.toHaveClass(/\bdark\b/)
  const lightBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)

  const toDarkBtn = page.getByRole('button', { name: 'Switch to dark theme' })
  await expect(toDarkBtn).toHaveAttribute('aria-pressed', 'false')

  // Toggling to Dark shifts real colors, persists to akyuu:theme, and does not push an Undo step
  await toDarkBtn.click()
  await expect(page.locator('html')).toHaveClass(/\bdark\b/)
  const toLightBtn = page.getByRole('button', { name: 'Switch to light theme' })
  await expect(toLightBtn).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled()

  const darkBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  expect(darkBg).not.toBe(lightBg)

  const storedDark = await page.evaluate(() => window.localStorage.getItem('akyuu:theme'))
  expect(storedDark).toBe('dark')

  // Reloading keeps Akyuu Dark active
  await page.reload()
  await expect(page.locator('html')).toHaveClass(/\bdark\b/)
  await expect(page.getByRole('button', { name: 'Switch to light theme' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )

  // Toggling back to Light persists across reload
  await page.getByRole('button', { name: 'Switch to light theme' }).click()
  await expect(page.locator('html')).not.toHaveClass(/\bdark\b/)
  await page.reload()
  await expect(page.locator('html')).not.toHaveClass(/\bdark\b/)

  // Corrupt localStorage theme value falls back safely to Light without crashing
  await page.evaluate(() => {
    window.localStorage.setItem('akyuu:theme', 'corrupt-chaos-theme')
  })
  await page.reload()
  await expect(page.locator('html')).not.toHaveClass(/\bdark\b/)
  await expect(page.getByRole('heading', { name: 'Akyuu' })).toBeVisible()

  // Toggle still works cleanly after corrupt storage recovery
  await page.getByRole('button', { name: 'Switch to dark theme' }).click()
  await expect(page.locator('html')).toHaveClass(/\bdark\b/)

  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})
