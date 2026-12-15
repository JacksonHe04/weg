import {
  ArrowDownToLine,
  Bird,
  Camera,
  ChevronDown,
  ChevronUp,
  Copy,
  CornerUpRight,
  Eye,
  RotateCcw,
  ScanEye,
  SlidersHorizontal,
  Video,
  Volume2,
  VolumeX,
  X,
  Zap,
  createElement,
  type IconNode,
} from 'lucide'

export {
  ArrowDownToLine,
  Bird,
  Camera,
  ChevronDown,
  ChevronUp,
  Copy,
  CornerUpRight,
  Eye,
  RotateCcw,
  ScanEye,
  SlidersHorizontal,
  Video,
  Volume2,
  VolumeX,
  X,
  Zap,
}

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
