// Map coordinates are metres east and south. Heading is clockwise from north, in radians.
export interface MapLandmark {
  id: string
  name: string
  shortName: string
  description: string
  mapPos: readonly [number, number]
  color: string
  categoryLabel: string
}

export interface MapModel {
  width: number
  height: number
  span: number
  title: string
  dialogLabel: string
  openLabel: string
  closeLabel: string
  hint: string
  listTitle: string
  landmarks: readonly MapLandmark[]
  nearestLabel(e: number, v: number): string
  paint(svg: SVGSVGElement, variant: 'mini' | 'full'): void
}

export interface MapOptions {
  model: MapModel
  onTeleport(landmark: MapLandmark): void
  onToggleModal?(open: boolean): void
}

export interface MapView {
  updatePlayer(e: number, v: number, headingRad: number): void
  updateClockText(formatted: string, phase: string): void
  openModal(): void
  closeModal(): void
  isModalOpen(): boolean
  setVisible(visible: boolean): void
  dispose(): void
}
