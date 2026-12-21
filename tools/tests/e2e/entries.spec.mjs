import { test as base, expect } from '@playwright/test'

// Fresh contexts, no real telemetry, no fallback to remote assets or a running dev server.
const test = base.extend({
  builds: async ({ context }, use) => {
    const site = process.env.WEG_TEST_SITE
    const reading = process.env.WEG_TEST_READING
    const rejected = []
    await context.route('**/*', route => {
      const url = new URL(route.request().url())
      if ([site, reading].includes(url.origin) && route.request().method() === 'GET') return route.continue()
      rejected.push(url.origin)
      return route.abort()
    })
    await use({ site, reading })
    expect(rejected).toEqual([])
  },
})

test('About and the reading edition publish the same chapters with distinct controls', async ({ page, builds }) => {
  const chapters = ['definition', 'loop', 'routes', 'sandbox', 'models', 'timeline', 'challenges', 'references']
  await page.goto(builds.site + '/about/?moment=evening-wake')
  await expect(page.locator('[data-return]').first()).toHaveAttribute('href', '/?moment=evening-wake')
  await expect(page.locator('#window-view')).toHaveCount(0)
  const headings = []
  for (const id of chapters) headings.push(await page.locator('#' + id + ' h2').textContent())

  await page.goto(builds.reading)
  await expect(page.locator('[data-return]')).toHaveCount(0)
  for (const [index, id] of chapters.entries()) {
    await expect(page.locator('#' + id + ' h2')).toHaveText(headings[index])
  }
  await page.getByRole('slider', { name: '视点横移距离，单位厘米' }).press('End')
  await expect(page.locator('#shift-2')).toHaveText('-60 px')
  await expect(page.locator('#shift-200')).toHaveText('-0.6 px')
})

test('a fresh browser can opt out locally, reload and opt back in', async ({ page, builds }) => {
  await page.goto(builds.site + '/privacy/')
  await page.getByRole('button', { name: '排除此浏览器' }).click()
  await page.reload()
  await expect(page.getByRole('status')).toHaveText('此浏览器已排除')
  await page.getByRole('button', { name: '恢复统计' }).click()
  await expect(page.getByRole('status')).toHaveText('此浏览器参与统计')
})

const entry = '/?moment=evening-wake&telemetry=0&opening=0&cdn=0&localDebug=0'

test('a failed school iframe can be retried without enabling telemetry', async ({ page, builds }) => {
  let attempts = 0
  await page.route(builds.site + '/school/', route => {
    attempts++
    return route.fulfill({ contentType: 'text/html', body: '<!doctype html><body data-failed="true"></body>' })
  })
  await page.goto(builds.site + entry)
  const retry = page.getByRole('button', { name: '重新加载' })
  await expect(retry).toBeVisible()
  await retry.click()
  await expect.poll(() => attempts).toBe(2)
  await expect(retry).toBeVisible()
  await expect(page).toHaveURL(url => url.searchParams.get('telemetry') === '0')
})

test('real school readiness, audio, keyboard focus and history @scene', async ({ page, builds }) => {
  // Software WebGL in headless browsers can stall actionability checks during the first shader pass.
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 880, height: 540 })
  const issues = []
  page.on('pageerror', err => issues.push(err.message))
  await page.goto(builds.site + entry)
  const loading = page.locator('#loading')
  await expect(loading).toBeHidden({ timeout: 60_000 })
  await expect(page.locator('#hud-retry')).toBeHidden()
  expect(issues).toEqual([])
  const frame = page.frames().find(item => item.url() === builds.site + '/school/')
  expect(frame).toBeDefined()
  await expect(frame.locator('#scene')).toBeVisible()

  const mute = page.getByRole('button', { name: '静音', exact: true })
  await expect(mute).toBeEnabled()
  const initial = await mute.getAttribute('aria-pressed')
  expect(initial).toMatch(/^(true|false)$/)
  await mute.click()
  await expect(mute).toHaveAttribute('aria-pressed', String(initial !== 'true'))
  await page.keyboard.press('m')
  await expect(mute).toHaveAttribute('aria-pressed', initial)

  const settings = page.getByRole('button', { name: '设置', exact: true })
  await settings.click()
  const panel = page.getByRole('dialog', { name: '场景设置' })
  await expect(panel).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
  await settings.press('Enter')
  await expect(panel).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
  await expect(settings).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(page).toHaveURL(url => url.searchParams.get('moment') === 'noon-field')
  await page.goBack()
  await expect(page).toHaveURL(url => url.searchParams.get('moment') === 'evening-wake')
  await expect(page.locator('#caption h1')).toContainText('傍晚醒来')
  expect(frame.isDetached()).toBe(false)
  await expect(page.locator('#stage iframe')).toHaveCount(1)
})
