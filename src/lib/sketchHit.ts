import type { Point, SketchItem } from '../types'
import { distance, midpoint } from './geometry'
import { formatMeasureLabel } from './building'

/** Abstand Punkt–Segment */
export function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  if (len2 < 1e-12) return distance(p, a)
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2
  t = Math.max(0, Math.min(1, t))
  return distance(p, { x: a.x + t * dx, y: a.y + t * dy })
}

/** Trifft Skizzenobjekt (von oben nach unten) */
export function hitTestSketch(
  items: SketchItem[],
  world: Point,
  threshold: number,
): SketchItem | null {
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i]
    if (item.type === 'text') {
      // ungefähr Textbreite in Weltmetern
      const halfW = Math.max(threshold * 3, (item.text.length * item.fontSize * 0.35) / 40)
      const halfH = Math.max(threshold, item.fontSize / 40)
      if (
        Math.abs(item.at.x - world.x) <= halfW &&
        Math.abs(item.at.y - world.y) <= halfH
      ) {
        return item
      }
      if (distance(item.at, world) < threshold * 1.5) return item
    } else if (item.type === 'line') {
      if (distToSegment(world, item.a, item.b) < threshold) return item
    }
  }
  return null
}

export function groupIdsFor(item: SketchItem, items: SketchItem[]): string[] {
  if (!item.groupId) return [item.id]
  return items.filter((i) => i.groupId === item.groupId).map((i) => i.id)
}

export function moveItemsByIds(
  items: SketchItem[],
  ids: Set<string>,
  dx: number,
  dy: number,
): SketchItem[] {
  return items.map((item) => {
    if (!ids.has(item.id)) return item
    if (item.type === 'line') {
      return {
        ...item,
        a: { x: item.a.x + dx, y: item.a.y + dy },
        b: { x: item.b.x + dx, y: item.b.y + dy },
      }
    }
    const next = {
      ...item,
      at: { x: item.at.x + dx, y: item.at.y + dy },
    }
    if (item.along) {
      next.along = {
        a: { x: item.along.a.x + dx, y: item.along.a.y + dy },
        b: { x: item.along.b.x + dx, y: item.along.b.y + dy },
      }
    }
    return next
  })
}

/** Nächster Linien-Endpunkt im Radius (Eckpunkt zum Verschieben) */
export function hitTestVertex(
  items: SketchItem[],
  world: Point,
  threshold: number,
): { item: SketchItem; vertex: Point } | null {
  let best: { item: SketchItem; vertex: Point } | null = null
  let bestDist = threshold
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i]
    if (item.type !== 'line') continue
    for (const v of [item.a, item.b]) {
      const d = distance(world, v)
      if (d < bestDist) {
        bestDist = d
        best = { item, vertex: v }
      }
    }
  }
  return best
}

const same = (p: Point, q: Point) => distance(p, q) < 1e-6

/**
 * Eckpunkt `from` nach `to` verschieben – für alle Objekte in `ids`, die dort einen Punkt haben.
 * Gebäude: beide anliegenden Seiten gehen mit; automatische Maße werden neu berechnet,
 * von Hand eingetragene Messwerte bleiben stehen.
 */
export function moveVertex(items: SketchItem[], ids: Set<string>, from: Point, to: Point): SketchItem[] {
  return items.map((item) => {
    if (!ids.has(item.id)) return item
    if (item.type === 'line') {
      if (!same(item.a, from) && !same(item.b, from)) return item
      return { ...item, a: same(item.a, from) ? to : item.a, b: same(item.b, from) ? to : item.b }
    }
    if (!item.along || (!same(item.along.a, from) && !same(item.along.b, from))) return item
    const a = same(item.along.a, from) ? to : item.along.a
    const b = same(item.along.b, from) ? to : item.along.b
    const wasAuto = item.role === 'measure' && item.text === formatMeasureLabel(distance(item.along.a, item.along.b))
    const next = { ...item, along: { a, b }, at: midpoint(a, b) }
    if (wasAuto) next.text = formatMeasureLabel(distance(a, b))
    if (item.outward) {
      // Neue Kantennormale, auf derselben Seite wie vorher (außen bleibt außen)
      const len = distance(a, b) || 1
      const n = { x: (b.y - a.y) / len, y: -(b.x - a.x) / len }
      const flip = n.x * item.outward.x + n.y * item.outward.y < 0
      next.outward = flip ? { x: -n.x, y: -n.y } : n
    }
    return next
  })
}
