import {
  Bird,
  ChevronUp,
  CornerUpRight,
  Ellipsis,
  Volume2,
  VolumeX,
  Zap,
  createElement,
  type IconNode,
} from 'lucide'

export { Bird, ChevronUp, CornerUpRight, Ellipsis, Volume2, VolumeX, Zap }

export function renderIcon(
  target: HTMLElement,
  icon: IconNode,
  size = 18,
  strokeWidth = 1.85,
): SVGElement {
  const svg = createElement(icon, {
    width: size,
    height: size,
    'stroke-width': strokeWidth,
    'aria-hidden': 'true',
  })
  target.replaceChildren(svg)
  return svg
}
