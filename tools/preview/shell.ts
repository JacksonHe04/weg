const frame = document.querySelector('iframe')!
const size = document.querySelector<HTMLSelectElement>('#size')!
const state = document.querySelector<HTMLSelectElement>('#state')!
const params = new URLSearchParams(location.search)

function restore(select: HTMLSelectElement) {
  const value = params.get(select.id)
  if ([...select.options].some(option => option.value === value)) select.value = value!
}

function show() {
  frame.classList.toggle('narrow', size.value === 'narrow')
  const search = new URLSearchParams({ state: state.value, size: size.value })
  history.replaceState(null, '', '?' + search)
  frame.src = '/frame.html?' + search
}

restore(size)
restore(state)
size.onchange = state.onchange = show
document.querySelector<HTMLButtonElement>('#reset')!.onclick = show
show()
