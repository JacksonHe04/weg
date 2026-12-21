import { OPT_OUT, TELEMETRY_ORIGIN, VISITOR_STORAGE_KEY } from './traffic'

const title = document.querySelector<HTMLElement>('#status')!
const info = document.querySelector<HTMLElement>('#info')!
const button = document.querySelector('button')!
function render() {
  try {
    const state = localStorage.getItem(OPT_OUT)
    const excluded = state === 'yes'
    title.textContent = excluded ? '此浏览器已排除' : state ? '历史记录待同步' : '此浏览器参与统计'
    info.textContent = excluded
      ? '此浏览器的历史访问不再计入报表，后续访问也将停止上报。恢复统计后，已保留的历史访问会重新计入。'
      : state ? '本机已停止上报。请重试，以便同步已保存的历史记录。'
      : '排除后，当前浏览器的访问将不计入统计，包括以前的访问。不会影响同一网络的其他人。'
    button.textContent = excluded ? '恢复统计' : state ? '重试同步' : '排除此浏览器'
    button.disabled = false
  } catch {
    title.textContent = '无法保存偏好'
    info.textContent = '请允许网站使用本地存储后重试。'
    button.hidden = true
  }
}
button.onclick = async () => {
  button.disabled = true
  try {
    const excluded = localStorage.getItem(OPT_OUT) !== 'yes'
    const visitorId = localStorage.getItem(VISITOR_STORAGE_KEY)
    if (excluded) localStorage.setItem(OPT_OUT, 'pending')
    if (visitorId) {
      const response = await fetch(TELEMETRY_ORIGIN + '/api/preference', {
        method: 'POST', credentials: 'omit', redirect: 'error',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitorId, excluded }),
        signal: AbortSignal.timeout(12000),
      })
      if (!response.ok || !(await response.json()).ok) throw Error()
    }
    if (excluded) localStorage.setItem(OPT_OUT, 'yes')
    else localStorage.removeItem(OPT_OUT)
    render()
  } catch {
    render()
    title.textContent = '同步未完成，请重试'
  }
}
render()
