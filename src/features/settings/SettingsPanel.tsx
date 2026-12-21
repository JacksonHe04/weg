import { useLayoutEffect, useRef, useSyncExternalStore, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { ChevronRight, History, Settings, Shirt, X } from 'lucide-react'
import { APP_VERSION } from '../../platform/changelog'
import type { Snapshot } from '../../platform/session/snapshot'
import { ChangelogDialog } from './ChangelogDialog'
import type { PickerProps } from './model'
import { TimePicker } from './TimePicker'
import { WeatherPicker } from './WeatherPicker'

export type Overlay = 'settings' | 'changelog' | 'closed'

interface Props extends Omit<PickerProps, 'display'> {
  canSelectAvatar(): boolean
  overlay: Snapshot<Overlay>
  display: Snapshot<PickerProps['display']>
  panel: RefObject<HTMLElement | null>
  debugSlot: RefObject<HTMLDivElement | null>
  local: boolean
  change(next: Overlay): void
}

function Pickers({ display, getControls, refresh, notice }: Pick<Props, 'display' | 'getControls' | 'refresh' | 'notice'>) {
  const snapshot = useSyncExternalStore(display.subscribe, display.getSnapshot)
  const props = { display: snapshot, getControls, refresh, notice }
  return (
    <>
      <TimePicker key={snapshot.timeline} {...props} />
      <WeatherPicker {...props} />
    </>
  )
}

export function SettingsPanel({ overlay, local, panel, debugSlot, change, canSelectAvatar, ...pickers }: Props) {
  const visible = useSyncExternalStore(overlay.subscribe, overlay.getSnapshot)
  const dismiss = useRef<HTMLButtonElement>(null)
  const close = () => change('closed')
  useLayoutEffect(() => {
    if (visible === 'settings') dismiss.current?.focus({ preventScroll: true })
  }, [visible])

  return (
    <>
      <Settings size={18} strokeWidth={1.85} aria-hidden />
      {createPortal(
        <aside ref={panel} id="settings-panel" className="settings-panel" hidden={visible !== 'settings'}
          role="dialog" aria-modal="false" aria-label="场景设置" data-local={local || undefined}>
          <div className="sd-head">
            <div className="sd-title">
              <span className="sd-title-icon" role="img" aria-label="设置">
                <Settings size={15} strokeWidth={1.9} aria-hidden />
              </span>
              {local && <span className="sd-badge">LOCAL</span>}
            </div>
            <div className="sd-head-actions">
              <button ref={dismiss} type="button" className="sd-icon-btn" data-act="close" title="关闭（Esc）"
                aria-label="关闭" onClick={close}>
                <X size={15} aria-hidden />
              </button>
            </div>
          </div>
          <div className="sd-body">
            {visible === 'settings' && <Pickers {...pickers} />}
            {local && <div ref={debugSlot} data-el="local-slot" />}
          </div>
          <div className="sd-footer">
            {canSelectAvatar() && <button type="button" className="sd-version-btn" onClick={() => {
              const url = new URL(location.href)
              url.searchParams.set('entry', '1')
              location.assign(url)
            }}>
              <span className="sd-version-left">
                <span className="sd-version-icon"><Shirt size={13} aria-hidden /></span>
                <span className="sd-version-text">重新选择形象</span>
              </span>
              <span className="sd-version-arrow"><ChevronRight size={13} aria-hidden /></span>
            </button>}
            <button type="button" className="sd-version-btn" data-act="open-changelog"
              title="查看版本与更新日志" aria-label="查看版本与更新日志" onClick={() => change('changelog')}>
              <span className="sd-version-left">
                <span className="sd-version-icon"><History size={13} strokeWidth={1.9} aria-hidden /></span>
                <span className="sd-version-text">v{APP_VERSION} · 更新日志</span>
              </span>
              <span className="sd-version-arrow"><ChevronRight size={13} aria-hidden /></span>
            </button>
          </div>
        </aside>,
        document.body,
      )}
      {createPortal(<ChangelogDialog visible={visible === 'changelog'} close={close} />, document.body)}
    </>
  )
}
