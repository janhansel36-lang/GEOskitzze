import {
  isSurveyPointKind,
  type NasDocument,
  type Point,
  type SketchItem,
  type SnapSettings,
  type Viewport,
} from '../types'
import { distance } from './geometry'

export type SnapCandidates = {
  /** Grenz-, Gebäude-, Vermessungspunkte – haben Vorrang */
  survey: Point[]
  /** Eckpunkte von Flurstücken/Gebäuden, eigene Linienenden */
  other: Point[]
}

export function collectSnapPoints(nas: NasDocument | null, items: SketchItem[]): SnapCandidates {
  const seen = new Set<string>()
  const survey: Point[] = []
  const other: Point[] = []
  // Schlüssel auf 0,1 mm gerundet → Duplikate in O(1) statt O(n) (große NAS-Dateien)
  const push = (list: Point[], p: Point) => {
    const key = `${Math.round(p.x * 1e4)}:${Math.round(p.y * 1e4)}`
    if (seen.has(key)) return
    seen.add(key)
    list.push(p)
  }

  if (nas) {
    // Vermessungspunkte zuerst, damit ein gleich liegender Eckpunkt nicht als „other“ eingeht
    for (const f of nas.features) {
      if (isSurveyPointKind(f.kind)) for (const p of f.points) push(survey, p)
    }
    for (const f of nas.features) {
      if (isSurveyPointKind(f.kind)) continue
      for (const p of f.points) push(other, p)
      for (const ring of f.rings) for (const p of ring) push(other, p)
      for (const line of f.lines) for (const p of line) push(other, p)
    }
  }

  for (const item of items) {
    if (item.type === 'line') {
      push(other, item.a)
      push(other, item.b)
    } else if (item.type === 'text') {
      push(other, item.at)
    }
  }

  return { survey, other }
}

function nearest(world: Point, list: Point[], maxDist: number): Point | null {
  let best: Point | null = null
  let bestDist = maxDist
  for (const c of list) {
    const d = distance(world, c)
    if (d < bestDist) {
      bestDist = d
      best = c
    }
  }
  return best
}

export function snapPoint(
  world: Point,
  settings: SnapSettings,
  candidates: SnapCandidates,
  vp: Viewport,
  screenRadiusPx = 16,
): { point: Point; snapped: 'grid' | 'point' | null } {
  const radiusWorld = screenRadiusPx / Math.max(vp.scale, 1e-6)

  if (settings.toPoints) {
    // Vermessungspunkt im Fangradius gewinnt, auch wenn ein anderer Eckpunkt näher liegt
    const best = nearest(world, candidates.survey, radiusWorld) ?? nearest(world, candidates.other, radiusWorld)
    if (best) return { point: best, snapped: 'point' }
  }

  if (settings.toGrid && settings.gridMeters > 0) {
    const g = settings.gridMeters
    const gridPt = { x: Math.round(world.x / g) * g, y: Math.round(world.y / g) * g }
    if (distance(world, gridPt) <= radiusWorld) {
      return { point: gridPt, snapped: 'grid' }
    }
  }

  return { point: world, snapped: null }
}
