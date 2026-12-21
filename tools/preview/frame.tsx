import { useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { Toolbar, WorldClock, type ToolbarProps } from '../../src/features/hud'
import { navigation } from '../../src/platform/input'
import { createChannel, select, type Snapshot } from '../../src/platform/session/snapshot'
import { createWorldSession } from '../../src/platform/session/worldSession'
import type { Moment, World } from '../../src/platform/world'
import { mockWorld } from '../tests/mockWorld.mjs'
import '../../src/shared/ui/worldClock.css'
import '../../src/app/styles/index.css'
import './frame.css'

const root = document.getElementById('preview')!
const query = new URLSearchParams(location.search)
const isTouch = () => query.get('size') === 'narrow'
const session = createWorldSession()
const scene = createChannel('pending')
const moment: Moment = {
  id: 'preview', world: 'mock', title: '视图预览', creator: 'WEG', entry: 'example', behavior: 'idle',
}
let mock: ReturnType<typeof mockWorld>

function setClock(evening = true) {
  mock.host.hud.setClock(evening ? '17:45:00' : '12:30:00', evening ? '黄昏' : '正午', undefined, {
    date: '2022.06.04',
    shortDate: '22.06.04',
  })
}

function changeTimeline(returning: boolean) {
  mock.changeTimeline(returning ? 'returning' : 'present')
  scene.publish(returning ? 'returning' : 'ready')
}

function finishLoading() {
  session.enter(moment, 'moment')
  mock.ready()
  scene.publish('ready')
}

async function open(mode: string) {
  const unsupported = mode === 'unsupported'
  mock = mockWorld({ mute: !unsupported, failInMount: mode === 'failed' })
  const world: World = {
    ...mock.world,
    async load() {
      const adapter = await mock.world.load()
      return {
        mount(host) {
          const stage = adapter.mount(host)
          if (unsupported) return { enter: stage.enter, dispose: stage.dispose }
          return {
            ...stage,
            enterOverview() { mock.move({ airborne: true, fly: true }) },
            landToGround() { mock.move({ airborne: false, fly: false }) },
            setFlyMode(fly) { mock.move({ fly, airborne: fly }) },
            setBoostMode(boost) { mock.move({ boost }) },
            toggleCameraMode() {
              const cameraMode = stage.getMovementModes().cameraMode === 'third' ? 'first' : 'third'
              mock.move({ cameraMode })
              return cameraMode
            },
          }
        },
      }
    },
  }

  await session.start(world, moment, unsupported || mode === 'pending' ? 'present' : 'moment', {
    root,
    opening: false,
    hud: {
      mountMap() { throw Error('No map in the example world') },
      setClock() {}, clearClock() {}, setHasMinimap() {}, setMapModalOpen() {},
    },
    bindInput() {},
    takeOpeningAudio: () => undefined,
    progress() {},
    ready() {},
    fail() { scene.publish('failed') },
    notice() {},
  })

  if (!session.active) return
  if (mode === 'pending') {
    // The page is painted but its controls are still waiting for the engine.
    mock.host.hud.setControlsReady(false)
    mock.host.ready()
    return
  }
  mock.ready()
  if (!unsupported) setClock()
  if (mode === 'returning') changeTimeline(true)
  else scene.publish(unsupported ? 'unsupported' : 'ready')
}

// The button and the keyboard both send one command to the session. The
// displayed value comes back via the same engine notification as the real HUD.
const mute = {
  muted: session.mute,
  availability: select(session.capabilities, caps => caps.mute),
  isTouch,
  toggle: session.mute.toggle,
}

const toolbar: ToolbarProps = {
  timeline: session.timeline,
  capabilities: session.capabilities,
  airborne: select(session.movement, value => value.airborne),
  flying: select(session.movement, value => value.fly),
  boost: select(session.movement, value => value.boost),
  thirdPerson: select(session.movement, value => value.cameraMode === 'third'),
  screenshot: select(session.capabilities, caps => caps.screenshot),
  shutter: createChannel(0).read,
  effects: root,
  mute,
  isTouch,
  reducedMotion: () => true,
  returnToPresent: () => changeTimeline(true),
  toggleElevation() {
    if (toolbar.airborne.getSnapshot()) session.stage?.landToGround?.()
    else session.stage?.enterOverview?.()
  },
  toggleFly: () => session.stage?.setFlyMode?.(!toolbar.flying.getSnapshot()),
  toggleBoost: () => session.stage?.setBoostMode?.(!toolbar.boost.getSnapshot()),
  toggleCameraMode: () => session.stage?.toggleCameraMode?.(),
  triggerScreenshot() {},
}

function useValue<T>(store: Snapshot<T>) {
  return useSyncExternalStore(store.subscribe, store.getSnapshot)
}

function Example() {
  const mode = useValue(scene.read)
  const muted = useValue(mute.muted)
  const availability = useValue(mute.availability)
  const timeline = useValue(session.timeline)
  return (
    <>
      <div id="hud-topbar">
        <div id="hud-toolbar" className="hud-toolbar"><Toolbar {...toolbar} /></div>
        <div className="hud-topbar-primary">
          <WorldClock clock={session.clock} timeline={session.timeline} fallbackDate={() => moment.date ?? ''}
            cycle={() => {
              if (timeline !== 'returning') setClock(session.clock.getSnapshot()?.formatted !== '17:45:00')
            }} />
        </div>
      </div>
      <section data-state={mode} aria-live="polite">
        {mode === 'pending' && <><h1>等待场景就绪</h1>
          <p>按钮已显示，但还不能操作。</p>
          <button type="button" className="hud-pill" onClick={finishLoading}>模拟就绪</button></>}
        {mode === 'failed' && <><h1>场景加载失败</h1>
          <p>本次模拟在挂载时失败。重试将创建新会话。</p>
          <button type="button" className="hud-pill" onClick={() => void open('ready')}>重试</button></>}
        {mode === 'unsupported' && <><h1>世界未提供工具栏操作</h1>
          <p>静音、移动和截图控件均应隐藏。按 M 不会触发命令。</p></>}
        {mode === 'returning' && <><h1>正在回到现在</h1>
          <p>时钟进入快进状态。完成返回后，时钟恢复实时样式。</p>
          <button type="button" className="hud-pill" onClick={() => changeTimeline(false)}>完成返回</button></>}
        {mode === 'ready' && <><h1>{timeline === 'moment' ? '过去此刻' : '现实世界'}</h1>
          <p>试试飞行、切换视角或点按时钟。工具栏只读取模拟世界确认后的值。</p></>}
        {availability === 'ready' && <p className="status">
          {muted ? '已静音' : '声音开启'} · 已收到 {mock.toggles} 次切换命令
        </p>}
      </section>
    </>
  )
}

const input = new AbortController()
const bind = navigation(
  () => {}, document.createElement('nav'), () => false, () => false,
  () => mute.availability.getSnapshot() === 'ready', mute.toggle,
)
bind(window, input.signal)
const view = createRoot(root)
view.render(<Example />)
void open(query.get('state') ?? 'ready')
window.addEventListener('pagehide', () => {
  input.abort()
  session.leave()
  view.unmount()
}, { once: true })
