import type {
  ExportExtentMode,
  NasFeature,
  Point,
  NasDocument,
  NasLayerVisibility,
  ProjectMeta,
  SketchItem,
  Viewport,
  WorldBounds,
} from '../types'
import { summarizeNas } from './nas/parser'
import { styleForTypeName } from './nas/hatchCatalog'
import { labelForType } from './nas/labels'

/** Strukturiertes Projektpaket für Auswertungs-KI / Nachverarbeitung */
export function buildProjectPackage(options: {
  meta: ProjectMeta
  nas: NasDocument | null
  visibility: NasLayerVisibility
  items: SketchItem[]
  viewport: Viewport
  extent: WorldBounds
  extentMode: ExportExtentMode
  extentLabel: string
}) {
  const { meta, nas, visibility, items, viewport, extent, extentMode, extentLabel } = options
  const now = new Date().toISOString()

  return {
    schema: 'geoskizzen.project.v1',
    generatedAt: now,
    project: {
      auftrag: meta.auftrag || null,
      datum: meta.datum || null,
      title: meta.auftrag ? `GEOskizzen – ${meta.auftrag}` : 'GEOskizzen',
    },
    map: {
      crs: nas?.crsHint || null,
      bounds: nas?.bounds || null,
      viewport,
      exportExtent: {
        mode: extentMode,
        label: extentLabel,
        ...extent,
        widthMeters: extent.maxX - extent.minX,
        heightMeters: extent.maxY - extent.minY,
      },
      layerVisibility: visibility,
    },
    nas: nas
      ? {
          fileName: nas.fileName,
          featureCount: nas.features.length,
          people: nas.people,
          layerCounts: summarizeNas(nas),
          stats: nas.stats,
          features: nas.features.map((f) => ({
            id: f.id,
            type: f.typeName,
            typeLabel: labelForType(f.typeName),
            kind: f.kind,
            label: f.label || null,
            owners: f.owners,
            properties: f.properties,
            geometry: {
              rings: f.rings,
              holes: f.holes,
              points: f.points,
              lines: f.lines,
            },
            style: {
              hatch: f.hatch,
              fill: f.fill,
              stroke: f.stroke,
            },
            /** Hilfsflag für KI: Objekt schneidet den Export-Ausschnitt? */
            intersectsExtent: featureIntersectsExtent(f, extent),
          })),
        }
      : null,
    sketch: {
      itemCount: items.length,
      items: items.map((item) => {
        if (item.type === 'line') {
          return {
            id: item.id,
            kind: 'line' as const,
            role: item.role || 'sketch',
            a: item.a,
            b: item.b,
            lengthMeters: Math.hypot(item.b.x - item.a.x, item.b.y - item.a.y),
            style: item.style,
            groupId: item.groupId ?? null,
            inExtent: pointInExtent(item.a, extent) || pointInExtent(item.b, extent),
          }
        }
        return {
          id: item.id,
          kind: 'text' as const,
          role: item.role,
          at: item.at,
          text: item.text,
          fontSize: item.fontSize,
          style: item.style,
          along: item.along ?? null,
          outward: item.outward ?? null,
          groupId: item.groupId ?? null,
          inExtent: pointInExtent(item.at, extent),
        }
      }),
    },
    aiHints: {
      description:
        'Kataster-/Vermessungsskizze auf ALKIS-NAS-Hintergrund. sketch.items mit role=building sind Gebäudeseiten (gleiche groupId = ein Gebäude), role=measure sind Maße; role=note sind Freitexte (Nutzung/Hinweise). nas.features[].owners sind Eigentümer am Flurstück. map.exportExtent ist der exportierte Ausschnitt (Ansicht oder Plotbox).',
      preferredUnits: 'meters',
      coordinateNote: 'Koordinaten in Datei-CRS (meist ETRS89/UTM), Y nach Norden.',
      filterHint:
        'Für die Auswertung primär features mit intersectsExtent=true und sketch.items mit inExtent=true nutzen.',
    },
  }
}

function pointInExtent(
  p: { x: number; y: number },
  e: WorldBounds,
): boolean {
  return p.x >= e.minX && p.x <= e.maxX && p.y >= e.minY && p.y <= e.maxY
}

function featureIntersectsExtent(
  f: {
    rings: { x: number; y: number }[][]
    points: { x: number; y: number }[]
    lines: { x: number; y: number }[][]
  },
  e: WorldBounds,
): boolean {
  for (const p of f.points) if (pointInExtent(p, e)) return true
  for (const ring of f.rings) {
    for (const p of ring) if (pointInExtent(p, e)) return true
  }
  for (const line of f.lines) {
    for (const p of line) if (pointInExtent(p, e)) return true
  }
  // grober AABB-Check: Objektbbox vs. Extent
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  const bump = (p: { x: number; y: number }) => {
    minX = Math.min(minX, p.x)
    minY = Math.min(minY, p.y)
    maxX = Math.max(maxX, p.x)
    maxY = Math.max(maxY, p.y)
  }
  for (const ring of f.rings) for (const p of ring) bump(p)
  for (const line of f.lines) for (const p of line) bump(p)
  for (const p of f.points) bump(p)
  if (!Number.isFinite(minX)) return false
  return !(maxX < e.minX || minX > e.maxX || maxY < e.minY || minY > e.maxY)
}

export function downloadProjectJson(pkg: ReturnType<typeof buildProjectPackage>, fileName: string) {
  const blob = new Blob([JSON.stringify(pkg, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  URL.revokeObjectURL(url)
}

const isPt = (p: unknown): p is Point =>
  !!p && Number.isFinite((p as Point).x) && Number.isFinite((p as Point).y)

/** Rückweg zum Export: JSON-Projekt wieder öffnen (Skizze + Karte) */
export function parseProjectPackage(text: string): {
  meta: ProjectMeta
  items: SketchItem[]
  plotBox: WorldBounds | null
  nas: NasDocument | null
} {
  // fremde Datei: als any lesen, unten feldweise prüfen
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let pkg: any
  try {
    pkg = JSON.parse(text)
  } catch {
    throw new Error('Datei ist kein gültiges JSON.')
  }
  if (pkg?.schema !== 'geoskizzen.project.v1' || !Array.isArray(pkg.sketch?.items)) {
    throw new Error('Keine GEOskizzen-Projektdatei.')
  }

  const items: SketchItem[] = []
  for (const it of pkg.sketch.items) {
    const style = { color: String(it.style?.color ?? '#dc2626'), width: Number(it.style?.width) || 2.5 }
    const groupId = typeof it.groupId === 'string' ? it.groupId : undefined
    if (it.kind === 'line' && isPt(it.a) && isPt(it.b)) {
      const role = it.role === 'measure' || it.role === 'building' ? it.role : 'sketch'
      items.push({ id: String(it.id), type: 'line', a: it.a, b: it.b, style, role, groupId })
    } else if (it.kind === 'text' && isPt(it.at) && typeof it.text === 'string') {
      items.push({
        id: String(it.id),
        type: 'text',
        at: it.at,
        text: it.text,
        fontSize: Number(it.fontSize) || 13,
        style,
        role: it.role === 'measure' ? 'measure' : 'note',
        along: isPt(it.along?.a) && isPt(it.along?.b) ? it.along : undefined,
        outward: isPt(it.outward) ? it.outward : undefined,
        groupId,
      })
    }
  }

  const ext = pkg.map?.exportExtent
  const plotBox =
    ext?.mode === 'plotbox' && [ext.minX, ext.minY, ext.maxX, ext.maxY].every(Number.isFinite)
      ? { minX: ext.minX, minY: ext.minY, maxX: ext.maxX, maxY: ext.maxY }
      : null

  let nas: NasDocument | null = null
  if (Array.isArray(pkg.nas?.features) && pkg.map?.bounds) {
    const features: NasFeature[] = pkg.nas.features.map((f: Record<string, any>) => {
      const st = styleForTypeName(String(f.type))
      return {
        id: String(f.id),
        typeName: String(f.type),
        kind: f.kind,
        label: f.label ?? undefined,
        owners: Array.isArray(f.owners) ? f.owners : [],
        isMarker: ['boundary', 'buildingPoint', 'surveyPoint'].includes(f.kind),
        rings: f.geometry?.rings ?? [],
        holes: f.geometry?.holes ?? [],
        points: f.geometry?.points ?? [],
        lines: f.geometry?.lines ?? [],
        properties: f.properties ?? {},
        fill: st.fill,
        stroke: st.stroke,
        hatch: st.hatch,
        hatchColor: st.hatchColor,
        hatchSpacing: st.hatchSpacing,
        lineWidth: st.lineWidth,
      }
    })
    nas = {
      fileName: String(pkg.nas.fileName ?? 'projekt.json'),
      features,
      people: Array.isArray(pkg.nas.people) ? pkg.nas.people : [],
      bounds: pkg.map.bounds,
      crsHint: pkg.map.crs ?? undefined,
      stats: pkg.nas.stats ?? {},
    }
  }

  return {
    meta: { auftrag: String(pkg.project?.auftrag ?? ''), datum: String(pkg.project?.datum ?? '') },
    items,
    plotBox,
    nas,
  }
}
