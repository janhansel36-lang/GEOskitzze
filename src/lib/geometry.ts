import type { Point, Viewport } from '../types'

export function distance(a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  return Math.hypot(dx, dy)
}

export function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

export function worldToScreen(p: Point, vp: Viewport): Point {
  return {
    x: p.x * vp.scale + vp.offsetX,
    y: -p.y * vp.scale + vp.offsetY,
  }
}

export function screenToWorld(p: Point, vp: Viewport): Point {
  return {
    x: (p.x - vp.offsetX) / vp.scale,
    y: -(p.y - vp.offsetY) / vp.scale,
  }
}

export function formatMeters(meters: number): string {
  if (!Number.isFinite(meters)) return '—'
  if (Math.abs(meters) >= 1000) return `${(meters / 1000).toFixed(3)} km`
  if (Math.abs(meters) >= 10) return `${meters.toFixed(2)} m`
  return `${meters.toFixed(3)} m`
}

export function formatScale(pixelsPerMeter: number, dpi = 96): string {
  if (pixelsPerMeter <= 0) return '—'
  const metersPerPixel = 1 / pixelsPerMeter
  const metersPerInch = metersPerPixel * dpi
  const denominator = metersPerInch / 0.0254
  if (!Number.isFinite(denominator) || denominator <= 0) return '—'
  return `1:${Math.round(denominator).toLocaleString('de-DE')}`
}

/** Target pixels-per-meter for a map scale 1:N at given CSS dpi. */
export function scaleToPixelsPerMeter(denominator: number, dpi = 96): number {
  // 1 map meter = (1000 / N) mm on paper; CSS px ≈ dpi/25.4 mm
  const mmOnPaper = 1000 / denominator
  return (mmOnPaper * dpi) / 25.4
}

export function fitBoundsToView(
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  width: number,
  height: number,
  padding = 48,
): Viewport {
  const worldW = Math.max(bounds.maxX - bounds.minX, 1e-6)
  const worldH = Math.max(bounds.maxY - bounds.minY, 1e-6)
  const usableW = Math.max(width - padding * 2, 1)
  const usableH = Math.max(height - padding * 2, 1)
  const scale = Math.min(usableW / worldW, usableH / worldH)
  const centerX = (bounds.minX + bounds.maxX) / 2
  const centerY = (bounds.minY + bounds.maxY) / 2
  return {
    scale,
    offsetX: width / 2 - centerX * scale,
    offsetY: height / 2 + centerY * scale,
  }
}

export function expandBounds(
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  points: Point[],
) {
  for (const p of points) {
    bounds.minX = Math.min(bounds.minX, p.x)
    bounds.minY = Math.min(bounds.minY, p.y)
    bounds.maxX = Math.max(bounds.maxX, p.x)
    bounds.maxY = Math.max(bounds.maxY, p.y)
  }
}

export function emptyBounds() {
  return {
    minX: Number.POSITIVE_INFINITY,
    minY: Number.POSITIVE_INFINITY,
    maxX: Number.NEGATIVE_INFINITY,
    maxY: Number.NEGATIVE_INFINITY,
  }
}

export function isValidBounds(b: {
  minX: number
  minY: number
  maxX: number
  maxY: number
}) {
  return (
    Number.isFinite(b.minX) &&
    Number.isFinite(b.minY) &&
    Number.isFinite(b.maxX) &&
    Number.isFinite(b.maxY) &&
    b.maxX >= b.minX &&
    b.maxY >= b.minY
  )
}

/** Sichtbarer Weltausschnitt der aktuellen Bildschirmansicht */
export function viewportWorldBounds(
  vp: Viewport,
  width: number,
  height: number,
): { minX: number; minY: number; maxX: number; maxY: number } {
  const tl = screenToWorld({ x: 0, y: 0 }, vp)
  const br = screenToWorld({ x: width, y: height }, vp)
  return {
    minX: Math.min(tl.x, br.x),
    minY: Math.min(tl.y, br.y),
    maxX: Math.max(tl.x, br.x),
    maxY: Math.max(tl.y, br.y),
  }
}

export function normalizeBounds(
  a: Point,
  b: Point,
): { minX: number; minY: number; maxX: number; maxY: number } {
  return {
    minX: Math.min(a.x, b.x),
    minY: Math.min(a.y, b.y),
    maxX: Math.max(a.x, b.x),
    maxY: Math.max(a.y, b.y),
  }
}
