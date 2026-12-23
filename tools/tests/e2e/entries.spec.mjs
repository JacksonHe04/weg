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
  const afterComposition = await frame.evaluate(() => {
    for (const [code, key] of [['KeyM', 'm'], ['ArrowRight', 'ArrowRight']]) {
      globalThis.dispatchEvent(new globalThis.KeyboardEvent('keydown', { code, key, isComposing: true, cancelable: true }))
    }
    return globalThis.school.getMovementModes().muted
  })
  expect(String(afterComposition)).toBe(initial)
  await expect(page).toHaveURL(url => url.searchParams.get('moment') === 'evening-wake')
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

test('registration holds the opening, preserves the graduation edit and supports re-entry @scene', async ({ page, builds }) => {
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 1100, height: 780 })
  await page.goto(builds.site + '/?entry=1&moment=evening-wake&telemetry=0&cdn=0&prod=1')
  const form = page.locator('.weg-entry-form')
  const start = form.locator('[name=entryYear]')
  const graduation = form.locator('[name=graduationYear]')
  await expect(form).toBeVisible({ timeout: 30_000 })
  await form.locator('[name=name]').fill('测试同学')
  await start.fill('2019')
  await expect(graduation).toHaveValue('2022')
  await graduation.fill('2023')
  await start.fill('2018')
  await start.fill('2019')
  await expect(graduation).toHaveValue('2023')
  await form.getByText('同学朋友', { exact: true }).click()
  await expect(page.locator('#loading')).toHaveAttribute('data-painted', 'true', { timeout: 60_000 })
  const frame = page.frames().find(item => item.url() === builds.site + '/school/')
  expect(frame).toBeDefined()
  const clock = await frame.evaluate(() => globalThis.school.getWorldTime().formatted)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.locator('.weg-entry-swatch')).toHaveCount(6)
  await expect(page.locator('.weg-entry-acc')).toHaveCount(4)
  expect(await frame.evaluate(() => globalThis.school.getWorldTime().formatted)).toBe(clock)
  expect(await frame.evaluate(() => globalThis.school.getMomentProgress().elapsedMinutes)).toBe(0)
  await form.locator('[type=submit]').click()
  await expect(page.locator('#loading')).toBeHidden({ timeout: 30_000 })
  await expect(page).toHaveURL(url => !url.searchParams.has('entry'))
  await expect(page.locator('#stage iframe')).toHaveCount(1)
  expect(frame.isDetached()).toBe(false)
  await page.reload()
  await expect(page.locator('#loading')).toBeHidden({ timeout: 60_000 })
  await expect(form).toHaveCount(0)
  await page.locator('#btn-settings').click()
  await page.getByText('重新选择形象', { exact: true }).click()
  await expect(form).toBeVisible({ timeout: 30_000 })
  await expect(start).toHaveValue('2019')
  await expect(graduation).toHaveValue('2023')
})

async function openTouchScene(page, site) {
  await page.setViewportSize({ width: 844, height: 390 })
  await page.goto(site + '/?world=school&opening=0&touch=1&telemetry=0&cdn=0&prod=1')
  await expect(page.locator('#loading')).toBeHidden({ timeout: 60_000 })
  const frame = page.frames().find(item => item.url() === site + '/school/')
  expect(frame).toBeDefined()
  const stick = frame.locator('.weg-joy-ring')
  await expect(frame.locator('#scene')).toBeVisible()
  await expect(stick).toBeVisible()
  await expect(page.locator('.weg-joy-ring')).toHaveCount(0)
  return { frame, stick }
}

test('interrupted movement stops and a reused scene releases its joystick @scene', async ({ page, builds }) => {
  test.setTimeout(120_000)
  const { frame, stick } = await openTouchScene(page, builds.site)
  await expect(page.locator('#btn-settings')).toBeVisible()
  // Insets stand in for the camera cutout and system gesture area.
  await page.addStyleTag({ content: ':root { --weg-safe-left: 47px; --weg-safe-right: 47px; --weg-safe-bottom: 21px }' })
  await page.evaluate(() => globalThis.dispatchEvent(new globalThis.Event('resize')))
  expect((await stick.boundingBox()).x).toBeGreaterThanOrEqual(47)
  const jump = await frame.locator('[data-touch-action="jump"]').boundingBox()
  expect(jump.x + jump.width).toBeLessThanOrEqual(844 - 47)
  expect(jump.y + jump.height).toBeLessThanOrEqual(390 - 21)
  const above = page.locator('nav [data-axis="world"][data-step="-1"]')
  const receivesTap = node => {
    const rect = node.getBoundingClientRect()
    return node.contains(node.ownerDocument.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
  }
  expect(await above.evaluate(receivesTap)).toBe(true)

  // An interrupted flight may never receive keyup or blur. Above the field
  // there are no collisions or gravity to mask an unwanted movement.
  const travel = await frame.evaluate(async () => {
    const scene = globalThis.school
    const tick = () => new Promise(resolve => globalThis.requestAnimationFrame(resolve))
    const position = () => scene.getCameraState().worldPos
    const distance = (p, q) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z)
    scene.setPose(-255, -20, 0, 0, false, 11, true)
    await tick()
    const start = position()
    for (const code of ['KeyW', 'Space']) {
      globalThis.dispatchEvent(new globalThis.KeyboardEvent('keydown', { code }))
    }
    for (let n = 0; n < 10; n++) await tick()
    const moving = position()
    globalThis.dispatchEvent(new globalThis.Event('orientationchange'))
    for (let n = 0; n < 10; n++) await tick()
    return { moved: distance(start, moving), drift: distance(moving, position()) }
  })
  expect(travel.moved).toBeGreaterThan(0.1)
  expect(travel.drift).toBeLessThan(0.01)

  const box = await stick.boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + 6)
  await page.mouse.down()
  try {
    await expect(stick).toHaveClass(/is-sprinting/)
    await page.keyboard.press('ArrowLeft')
    await expect(page).toHaveURL(url => url.searchParams.get('moment') === 'gaokao-eve')
    await expect(page.locator('#btn-return-present')).toBeVisible()
    expect(await above.evaluate(receivesTap)).toBe(true)
    await expect(stick).not.toHaveClass(/is-active|is-sprinting/)
    expect(frame.isDetached()).toBe(false)
  } finally {
    await page.mouse.up()
  }
})

async function touchInput(page) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 })
  return (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
}

function expectStop(frame) {
  // Allow normal deceleration before checking for a stuck forward key.
  return expect.poll(() => frame.evaluate(async () => {
    const z = () => globalThis.school.getCameraState().worldPos.z
    const start = z()
    for (let i = 0; i < 5; i++) await new Promise(resolve => globalThis.requestAnimationFrame(resolve))
    return Math.abs(z() - start)
  })).toBeLessThan(0.02)
}

test('a late control download releases the fallback joystick without losing the next gesture @scene', async ({ page, builds, browserName }) => {
  test.skip(browserName !== 'chromium', 'Touch injection uses the Chromium DevTools protocol')
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 390, height: 844 })
  const touch = await touchInput(page)
  const download = Promise.withResolvers()
  await page.route(builds.site + '/assets/MobileControls-*.js', async route => {
    await download.promise
    await route.continue()
  })
  try {
    await page.goto(builds.site + '/?world=school&opening=0&touch=1&telemetry=0&cdn=0&prod=1', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('#loading')).toBeHidden({ timeout: 60_000 })
    const frame = page.frames().find(item => item.url() === builds.site + '/school/')
    const pad = frame.locator('#touch-pad')
    await expect(pad).toBeVisible()
    await frame.evaluate(() => globalThis.school.setPose(-255, 45, 0, 0, false, 16, true))
    const z = () => frame.evaluate(() => globalThis.school.getCameraState().worldPos.z)
    const push = async control => {
      const box = await control.boundingBox()
      const finger = { id: 1, x: box.x + box.width / 2, y: box.y + box.height / 2 }
      const start = await z()
      await touch('touchStart', finger)
      await touch('touchMove', { ...finger, y: box.y + 5 })
      await expect.poll(z).toBeLessThan(start - 0.1)
      return finger
    }
    const old = await push(pad)
    download.resolve()
    const stick = frame.locator('.weg-joy-ring')
    await expect(stick).toBeVisible()
    await expect(pad).toBeHidden()
    await expectStop(frame)
    // A hidden touch target can still receive the rest of this contact.
    await touch('touchMove', { ...old, x: old.x + 18, y: old.y - 38 })
    await touch('touchEnd')
    await expectStop(frame)
    await push(stick)
    await touch('touchEnd')
  } finally {
    download.resolve()
  }
})

test('two fingers move and turn together in either order after cancellation @scene', async ({ page, builds, browserName }) => {
  test.skip(browserName !== 'chromium', 'Multi-touch input uses the Chromium DevTools protocol')
  test.setTimeout(120_000)
  const { frame, stick } = await openTouchScene(page, builds.site)
  const touch = await touchInput(page)
  // Start on the open field, facing -Z. Keep the same scene between gestures.
  await frame.evaluate(() => globalThis.school.setPose(-255, -20, 0, 0, false))
  const box = await stick.boundingBox()
  const left = { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 }
  const run = { ...left, y: box.y + 5 }
  const right = { x: 581, y: 184, id: 2 }
  const sample = () => stick.evaluate(node => {
    const { worldPos, yaw } = globalThis.school.getCameraState()
    return { z: worldPos.z, yaw, active: node.matches('.is-active.is-sprinting') }
  })
  for (const lookFirst of [false, true]) {
    if (lookFirst) {
      await touch('touchStart', right)
      await touch('touchStart', right, left)
      await touch('touchMove', right, run)
    } else {
      await touch('touchStart', left)
      await touch('touchMove', run)
      await touch('touchStart', run, right)
    }
    await expect(stick).toHaveClass(/is-sprinting/)
    const before = await sample()
    const turn = { ...right, x: right.x - 70 }
    await touch('touchMove', ...(lookFirst ? [turn, run] : [run, turn]))
    await expect.poll(async () => {
      const { z, yaw, active } = await sample()
      return { forward: z < before.z - 0.1, turned: yaw > before.yaw + 0.05, active }
    }).toEqual({ forward: true, turned: true, active: true })
    await touch('touchCancel')
    await expect(stick).not.toHaveClass(/is-active|is-sprinting/)
    await expectStop(frame)
  }
})

test.describe('QQ embedded browser', () => {
  test.use({
    userAgent: 'Mozilla/5.0 (Linux; Android 10) AppleWebKit/537.36 Chrome/121.0.0.0 Mobile Safari/537.36 TBS/1 MQQBrowser/12 QQ/9.1',
    viewport: {width:390,height:844}, hasTouch:true, reducedMotion:'no-preference',
  })

  test('registration releases the preview before campus WebGL and tolerates missing roundRect @scene', async ({ page, builds }) => {
    test.setTimeout(120_000)
    await page.addInitScript(() => {
      delete globalThis.CanvasRenderingContext2D.prototype.roundRect
      if (globalThis === globalThis.top) return
      const get = globalThis.HTMLCanvasElement.prototype.getContext
      globalThis.HTMLCanvasElement.prototype.getContext = function(type, ...options) {
        if (type === 'webgl2' && globalThis.parent.document.querySelector('.weg-entry-canvas')) return null
        return get.call(this, type, ...options)
      }
    })
    await page.goto(builds.site + '/?entry=1&telemetry=0&cdn=0&moment=evening-wake')
    await expect(page.locator('.weg-entry-canvas')).toBeVisible({ timeout: 20_000 })
    await expect(page.locator('#stage iframe')).toHaveCount(0)
    await page.locator('[name=name]').fill('测试')
    await page.locator('[name=entryYear]').fill('2019')
    await page.getByText('QQ空间', { exact:true }).click()
    await page.getByRole('button', {name:'进入世界'}).click()
    await expect(page.locator('.weg-entry-canvas')).toHaveCount(0)
    await expect(page.locator('#loading')).toBeHidden({timeout:70_000})
    await expect(page.frameLocator('#stage iframe').locator('#scene')).toHaveAttribute('data-compact','')
    const events=await page.evaluate(()=>globalThis.__wegTelemetry.getDispatchedEvents().map(e=>e.type))
    expect(events.indexOf('entry_submit')).toBeGreaterThan(-1)
    expect(events.indexOf('scene_ready')).toBeGreaterThan(events.indexOf('entry_submit'))
    expect(events.filter(t=>t==='first_frame_ready')).toHaveLength(1)
    expect(events).not.toContain('runtime_error')
  })

  test('missing WebGL 2 offers a usable link and retry',async ({page,builds})=>{
    await page.addInitScript(()=>{
      const get = globalThis.HTMLCanvasElement.prototype.getContext
      globalThis.HTMLCanvasElement.prototype.getContext=function(type,...options){
        return type==='webgl2'?null:get.call(this,type,...options)
      }
    })
    await page.goto(builds.site+entry)
    await expect(page.locator('#loading-label')).toContainText('WebGL 2')
    await expect(page.getByRole('button',{name:'重新加载'})).toBeVisible()
    await expect(page.getByLabel('校园链接')).toHaveValue(builds.site+'/')
    await expect(page.getByLabel('校园链接')).toBeVisible()
  })
})
