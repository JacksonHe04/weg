import type { MapOptions } from '../../platform/world/map.ts'
import { createMapView } from '../../platform/world/mapView.ts'

// The scene can load before React. Its SVG nodes survive ref replay and never drive renders.
function slot(child: HTMLElement) {
  return (parent: HTMLDivElement | null) => {
    if (!parent) return
    parent.append(child)
    return () => child.remove()
  }
}

export function createMapHost() {
  const minimapMount = document.createElement('div')
  const modalMount = document.createElement('div')
  return {
    mountMap: (options: MapOptions) => createMapView({ minimapMount, modalMount }, options),
    miniRef: slot(minimapMount),
    modalRef: slot(modalMount),
  }
}

export type MapHost = ReturnType<typeof createMapHost>
