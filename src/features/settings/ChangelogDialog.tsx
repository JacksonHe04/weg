import { useLayoutEffect, useRef } from 'react'
import { History, X } from 'lucide-react'
import { APP_VERSION, CHANGELOG_ENTRIES } from '../../platform/changelog'

export function ChangelogDialog({ visible, close }: { visible: boolean; close(): void }) {
  const dismiss = useRef<HTMLButtonElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (visible) dismiss.current?.focus({ preventScroll: true })
  }, [visible])

  return (
    <div id="changelog-modal" className="weg-changelog-modal" role="dialog" aria-modal="true"
      aria-label="更新日志" hidden={!visible}
      onPointerDown={event => { if (event.target === event.currentTarget) close() }}
      onKeyDown={event => {
        if (event.key !== 'Tab') return
        event.preventDefault()
        const target = document.activeElement === dismiss.current ? scroll.current : dismiss.current
        target?.focus({ preventScroll: true })
      }}>
      <div className="weg-changelog-dialog">
        <div className="weg-changelog-topbar">
          <div className="weg-changelog-heading">
            <span className="weg-changelog-heading-icon"><History size={16} strokeWidth={1.9} aria-hidden /></span>
            <strong>更新日志</strong>
            <code className="weg-changelog-badge">v{APP_VERSION}</code>
          </div>
          <button ref={dismiss} type="button" className="sd-icon-btn" data-act="close-changelog"
            title="关闭（Esc）" aria-label="关闭更新日志" onClick={close}>
            <X size={15} aria-hidden />
          </button>
        </div>
        <div ref={scroll} className="weg-changelog-scroll" data-el="changelog-body" tabIndex={0}>
          {visible && (
            <section className="weg-changelog" aria-label="更新日志">
              <ol className="weg-changelog-list">
                {CHANGELOG_ENTRIES.map(entry => (
                  <li key={entry.version} className="weg-changelog-item" data-highlight={entry.highlight || undefined}>
                    <div className="weg-changelog-meta">
                      <span className="weg-changelog-ver">v{entry.version}</span>
                      <time className="weg-changelog-date" dateTime={entry.date}>{entry.date}</time>
                    </div>
                    <h3 className="weg-changelog-title">{entry.title}</h3>
                    <ul className="weg-changelog-notes">
                      {entry.items.map(item => <li key={item}>{item}</li>)}
                    </ul>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
