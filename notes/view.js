import '../src/main.ts'
import './view.css'

const position = document.querySelector('#position')
const layers = document.querySelectorAll('#window-view [data-depth]')
const focalLength = 240
function project() {
  const metres = position.valueAsNumber / 100
  const direction = metres < 0 ? '向左' : metres > 0 ? '向右' : '原点'
  document.querySelector('#offset').value = direction + ' ' + Math.abs(metres).toFixed(2) + ' m'
  for (const layer of layers) {
    const depth = Number(layer.dataset.depth)
    const shift = -focalLength * metres / depth
    layer.setAttribute('transform', 'translate(' + shift + ' 0)')
    document.getElementById('shift-' + depth).value = Number(shift.toFixed(3)) + ' px'
  }
}
position.addEventListener('input', project)
project()
