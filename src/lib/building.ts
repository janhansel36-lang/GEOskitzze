import type { Point, SketchItem, StrokeStyle } from '../types'
import { distance, midpoint } from './geometry'

export function formatMeasureLabel(meters: number): string {
  return `${meters.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m`
}

/** „12,34 m“ → 12.34; null wenn kein Zahlenwert */
export function measureValue(text: string): number | null {
  let t = text.replace(/\s*m\s*$/i, '').trim()
  // „1.234,56“ (deutsch) vs. „12.34“ (Punkt als Komma getippt)
  t = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t
  const n = Number(t)
  return Number.isFinite(n) && /\d/.test(text) ? n : null
}

/** Geschlossenes Gebäude: je Seite eine Linie + Frontmaß, alles in einer Gruppe */
export function buildingItems(corners: Point[], style: StrokeStyle, uid: () => string): SketchItem[] {
  const groupId = uid()
  // Umlaufsinn: Fläche > 0 = gegen den Uhrzeigersinn → außen liegt rechts der Kante
  const area = corners.reduce((s, a, i) => {
    const b = corners[(i + 1) % corners.length]
    return s + a.x * b.y - b.x * a.y
  }, 0)
  const ccw = area > 0
  const items: SketchItem[] = []
  const texts: SketchItem[] = []
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length]
    const len = distance(a, b) || 1
    const right = { x: (b.y - a.y) / len, y: -(b.x - a.x) / len }
    const outward = ccw ? right : { x: -right.x, y: -right.y }
    items.push({ id: uid(), type: 'line', a, b, style: { ...style }, role: 'building', groupId })
    texts.push({
      id: uid(),
      type: 'text',
      at: midpoint(a, b),
      text: formatMeasureLabel(distance(a, b)),
      fontSize: 13,
      style: { ...style },
      role: 'measure',
      along: { a, b },
      outward,
      groupId,
    })
  })
  // Texte nach den Linien, damit sie obenauf liegen
  return [...items, ...texts]
}

/**
 * Probe für rechteckige Gebäude: gegenüberliegende Frontmaße müssen gleich sein.
 * Liefert die Differenzen (m) oder null, wenn kein Viereck mit vier Zahlenwerten.
 */
export function oppositeSideCheck(items: SketchItem[], groupId: string): [number, number] | null {
  const isBuilding = items.some((i) => i.groupId === groupId && i.type === 'line' && i.role === 'building')
  if (!isBuilding) return null
  const values = items
    .filter((i) => i.groupId === groupId && i.type === 'text' && i.role === 'measure')
    .map((i) => (i.type === 'text' ? measureValue(i.text) : null))
  if (values.length !== 4 || values.some((v) => v === null)) return null
  const [a, b, c, d] = values as number[]
  return [Math.abs(a - c), Math.abs(b - d)]
}
