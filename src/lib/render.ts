import type {
  HatchPattern,
  NasFeature,
  NasFeatureKind,
  NasLayerVisibility,
  Point,
  SketchItem,
  Viewport,
} from '../types'
import { formatMeters, formatScale, worldToScreen } from './geometry'

const DRAW_ORDER: NasFeatureKind[] = [
  'road',
  'water',
  'landuse',
  'parcel',
  'building',
  'other',
  'surveyPoint',
  'buildingPoint',
  'boundary',
  'label',
]

export function drawNasFeatures(
  ctx: CanvasRenderingContext2D,
  features: NasFeature[],
  visibility: NasLayerVisibility,
  vp: Viewport,
  opts?: { paper?: boolean; viewW?: number; viewH?: number },
) {
  const paper = opts?.paper !== false
  const viewW = opts?.viewW ?? ctx.canvas.width
  const viewH = opts?.viewH ?? ctx.canvas.height
  for (const kind of DRAW_ORDER) {
    if (!visibility[kind]) continue
    for (const feature of features) {
      if (feature.kind !== kind) continue
      drawFeature(ctx, feature, vp, paper, viewW, viewH)
    }
  }
}

function drawFeature(
  ctx: CanvasRenderingContext2D,
  feature: NasFeature,
  vp: Viewport,
  paper: boolean,
  viewW: number,
  viewH: number,
) {
  ctx.save()
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'

  for (let ri = 0; ri < feature.rings.length; ri++) {
    const ring = feature.rings[ri]
    if (ring.length < 2) continue

    // path with optional holes (all holes applied to first/exterior rings)
    beginComplexPath(ctx, ring, feature.holes, vp)

    if (feature.hatch === 'solid' || feature.hatch === 'none') {
      if (feature.hatch === 'solid' || feature.kind === 'parcel') {
        ctx.fillStyle = feature.fill
        ctx.fill('evenodd')
      } else if (feature.fill && feature.fill !== 'rgba(255,255,255,0.01)') {
        ctx.fillStyle = feature.fill
        ctx.fill('evenodd')
      }
    } else {
      ctx.fillStyle = feature.fill
      ctx.fill('evenodd')
      beginComplexPath(ctx, ring, feature.holes, vp)
      ctx.save()
      ctx.clip('evenodd')
      drawHatch(ctx, feature.hatch, feature.hatchColor, feature.hatchSpacing, vp, viewW, viewH)
      ctx.restore()
    }

    beginComplexPath(ctx, ring, feature.holes, vp)
    ctx.strokeStyle = feature.stroke
    ctx.lineWidth = feature.lineWidth
    ctx.stroke()
  }

  for (const line of feature.lines) {
    if (line.length < 2) continue
    pathPoints(ctx, line, vp, false)
    ctx.strokeStyle = feature.stroke
    ctx.lineWidth = feature.lineWidth
    ctx.stroke()
  }

  for (const p of feature.points) {
    const s = worldToScreen(p, vp)
    if (feature.isMarker) {
      const size = Math.max(6, Math.min(11, 5 + vp.scale * 0.18))
      const color =
        feature.kind === 'buildingPoint'
          ? paper
            ? '#7a3410'
            : '#fdba74'
          : feature.kind === 'surveyPoint'
            ? paper
              ? '#1d4ed8'
              : '#93c5fd'
            : paper
              ? '#111111'
              : '#f8fafc'
      if (feature.kind === 'buildingPoint') drawBuildingPointMarker(ctx, s, size, color)
      else if (feature.kind === 'surveyPoint') drawSurveyPointMarker(ctx, s, size, color)
      else drawBoltMarker(ctx, s, size, color)

      // Punktkennung immer lesbar halten
      if (feature.label) {
        ctx.fillStyle = paper ? '#111111' : '#e2e8f0'
        ctx.font = '700 11px "Segoe UI", Helvetica, Arial, sans-serif'
        ctx.textAlign = 'left'
        ctx.textBaseline = 'middle'
        const pad = 3
        const tw = ctx.measureText(feature.label).width
        ctx.fillStyle = paper ? 'rgba(244,241,234,0.9)' : 'rgba(15,20,28,0.75)'
        ctx.fillRect(s.x + size + 3, s.y - 7, tw + pad * 2, 14)
        ctx.fillStyle = paper ? '#111111' : '#f8fafc'
        ctx.fillText(feature.label, s.x + size + 3 + pad, s.y)
      }
    } else if (feature.kind === 'label') {
      // Hausnummern / Adresspunkte – immer sichtbar
      const isHouseNo = /^\d+[a-zA-ZäöüÄÖÜß]?$/i.test(feature.label || '')
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      if (isHouseNo) {
        const r = Math.max(10, Math.min(14, 8 + vp.scale * 0.2))
        ctx.fillStyle = paper ? '#ffffff' : '#0f141c'
        ctx.beginPath()
        ctx.arc(s.x, s.y, r, 0, Math.PI * 2)
        ctx.fill()
        ctx.strokeStyle = paper ? '#111111' : '#f8fafc'
        ctx.lineWidth = 1.5
        ctx.stroke()
        ctx.fillStyle = paper ? '#111111' : '#f8fafc'
        ctx.font = `700 ${Math.round(r + 3)}px "Segoe UI", Helvetica, Arial, sans-serif`
      } else {
        ctx.fillStyle = paper ? '#111111' : '#e2e8f0'
        ctx.font = '600 11px "Segoe UI", Helvetica, Arial, sans-serif'
      }
      ctx.fillText(feature.label || '', s.x, s.y)
    }
  }

  if (
    feature.label &&
    feature.rings[0]?.length &&
    !feature.isMarker
  ) {
    const c = ringCentroid(feature.rings[0])
    const s = worldToScreen(c, vp)
    const showOwner = feature.owners.length > 0 && feature.kind === 'parcel' && vp.scale > 3
    const isHouseNo =
      feature.kind === 'building' && /^\d+[a-zA-ZäöüÄÖÜß]?$/i.test(feature.label)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    if (isHouseNo) {
      // Hausnummer im Gebäude – Badge auf der Fläche
      const r = Math.max(11, Math.min(15, 9 + vp.scale * 0.18))
      ctx.fillStyle = paper ? '#ffffff' : '#0f141c'
      ctx.beginPath()
      ctx.arc(s.x, s.y - (showOwner ? 8 : 0), r, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = paper ? '#111111' : '#f8fafc'
      ctx.lineWidth = 1.5
      ctx.stroke()
      ctx.fillStyle = paper ? '#111111' : '#f8fafc'
      ctx.font = `700 ${Math.round(r + 3)}px "Segoe UI", Helvetica, Arial, sans-serif`
      ctx.fillText(feature.label, s.x, s.y - (showOwner ? 8 : 0))
    } else {
      ctx.fillStyle = paper ? '#111111' : '#e2e8f0'
      ctx.font = '600 11px "Segoe UI", Helvetica, Arial, sans-serif'
      ctx.fillText(feature.label, s.x, s.y - (showOwner ? 7 : 0))
    }
    if (showOwner) {
      ctx.fillStyle = paper ? '#7a4e00' : '#fbbf24'
      ctx.font = '500 10px "Segoe UI", Helvetica, Arial, sans-serif'
      ctx.fillText(feature.owners.join(', '), s.x, s.y + 10)
    }
  }

  ctx.restore()
}

function beginComplexPath(
  ctx: CanvasRenderingContext2D,
  exterior: Point[],
  holes: Point[][],
  vp: Viewport,
) {
  pathPoints(ctx, exterior, vp, true)
  for (const hole of holes) {
    if (hole.length >= 3) pathPoints(ctx, hole, vp, true)
  }
}

/** Schraffur in Weltmetern – an Weltursprung ausgerichtet, wandert nicht beim Zoomen/Schwenken */
function drawHatch(
  ctx: CanvasRenderingContext2D,
  pattern: HatchPattern,
  color: string,
  spacingMeters: number,
  vp: Viewport,
  width: number,
  height: number,
) {
  const worldSp = Math.max(0.5, spacingMeters)
  const sp = Math.max(3, worldSp * vp.scale)
  const origin = worldToScreen({ x: 0, y: 0 }, vp)
  // Phase relativ zum Weltursprung – Linien bleiben am Objekt haften
  const ox = ((origin.x % sp) + sp) % sp
  const oy = ((origin.y % sp) + sp) % sp
  const phaseFwd = (((ox + oy) % sp) + sp) % sp
  const phaseBack = (((ox - oy) % sp) + sp) % sp

  ctx.strokeStyle = color
  ctx.lineWidth = 1
  ctx.beginPath()

  const diag = (back: boolean) => {
    const span = width + height + sp * 2
    const phase = back ? phaseBack : phaseFwd
    for (let i = -span + phase; i < span; i += sp) {
      if (back) {
        ctx.moveTo(i, 0)
        ctx.lineTo(i + height, height)
      } else {
        ctx.moveTo(i, height)
        ctx.lineTo(i + height, 0)
      }
    }
  }

  if (pattern === 'diag') diag(false)
  else if (pattern === 'diag-back') diag(true)
  else if (pattern === 'cross') {
    diag(false)
    diag(true)
  } else if (pattern === 'horiz') {
    for (let y = oy - sp; y < height + sp; y += sp) {
      ctx.moveTo(0, y)
      ctx.lineTo(width, y)
    }
  } else if (pattern === 'vert') {
    for (let x = ox - sp; x < width + sp; x += sp) {
      ctx.moveTo(x, 0)
      ctx.lineTo(x, height)
    }
  } else if (pattern === 'dots') {
    ctx.fillStyle = color
    for (let y = oy; y < height; y += sp) {
      for (let x = ox; x < width; x += sp) {
        ctx.fillRect(x, y, 1.4, 1.4)
      }
    }
    return
  }

  ctx.stroke()
}

/** Grenzpunkt: Kreis mit Kreuz */
export function drawBoltMarker(
  ctx: CanvasRenderingContext2D,
  s: Point,
  size: number,
  color: string,
) {
  ctx.save()
  ctx.strokeStyle = color
  ctx.fillStyle = '#ffffff'
  ctx.lineWidth = Math.max(1.3, size * 0.18)
  ctx.beginPath()
  ctx.arc(s.x, s.y, size, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(s.x - size * 0.7, s.y)
  ctx.lineTo(s.x + size * 0.7, s.y)
  ctx.moveTo(s.x, s.y - size * 0.7)
  ctx.lineTo(s.x, s.y + size * 0.7)
  ctx.stroke()
  ctx.restore()
}

/** Gebäudepunkt: gefülltes Quadrat */
export function drawBuildingPointMarker(
  ctx: CanvasRenderingContext2D,
  s: Point,
  size: number,
  color: string,
) {
  ctx.save()
  const half = size * 0.85
  ctx.fillStyle = '#ffffff'
  ctx.strokeStyle = color
  ctx.lineWidth = Math.max(1.4, size * 0.2)
  ctx.beginPath()
  ctx.rect(s.x - half, s.y - half, half * 2, half * 2)
  ctx.fill()
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(s.x - half * 0.55, s.y)
  ctx.lineTo(s.x + half * 0.55, s.y)
  ctx.moveTo(s.x, s.y - half * 0.55)
  ctx.lineTo(s.x, s.y + half * 0.55)
  ctx.stroke()
  ctx.restore()
}

/** Aufnahme-/Vermessungspunkt: Dreieck */
export function drawSurveyPointMarker(
  ctx: CanvasRenderingContext2D,
  s: Point,
  size: number,
  color: string,
) {
  ctx.save()
  const h = size * 1.15
  ctx.fillStyle = '#ffffff'
  ctx.strokeStyle = color
  ctx.lineWidth = Math.max(1.4, size * 0.2)
  ctx.beginPath()
  ctx.moveTo(s.x, s.y - h)
  ctx.lineTo(s.x + h * 0.95, s.y + h * 0.7)
  ctx.lineTo(s.x - h * 0.95, s.y + h * 0.7)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.restore()
}

function pathPoints(
  ctx: CanvasRenderingContext2D,
  points: Point[],
  vp: Viewport,
  close: boolean,
) {
  const first = worldToScreen(points[0], vp)
  if (close) ctx.beginPath()
  else ctx.beginPath()
  ctx.moveTo(first.x, first.y)
  for (let i = 1; i < points.length; i++) {
    const p = worldToScreen(points[i], vp)
    ctx.lineTo(p.x, p.y)
  }
  if (close) ctx.closePath()
}

function ringCentroid(ring: Point[]): Point {
  let x = 0
  let y = 0
  const closed =
    ring.length > 1 && Math.hypot(ring[0].x - ring[ring.length - 1].x, ring[0].y - ring[ring.length - 1].y) < 1e-6
  const count = Math.max(closed ? ring.length - 1 : ring.length, 1)
  for (let i = 0; i < count; i++) {
    x += ring[i].x
    y += ring[i].y
  }
  return { x: x / count, y: y / count }
}

export function drawSketchItems(ctx: CanvasRenderingContext2D, items: SketchItem[], vp: Viewport) {
  for (const item of items) {
    ctx.save()
    if (item.type === 'line') {
      ctx.strokeStyle = item.style.color
      ctx.lineWidth = item.style.width
      ctx.lineJoin = 'round'
      ctx.lineCap = 'round'
      if (item.role === 'measure') ctx.setLineDash([7, 5])
      pathPoints(ctx, [item.a, item.b], vp, false)
      ctx.stroke()
      ctx.setLineDash([])
    } else if (item.type === 'text') {
      const s = worldToScreen(item.at, vp)
      ctx.fillStyle = item.style.color
      const weight = item.role === 'measure' ? '700' : '600'
      ctx.font = `${weight} ${item.fontSize}px "Segoe UI", Helvetica, Arial, sans-serif`
      ctx.textAlign = item.role === 'measure' ? 'center' : 'left'
      ctx.textBaseline = 'middle'

      if (item.role === 'measure' && item.along) {
        // Text immer entlang der Messlinie, lesbar (nicht auf dem Kopf)
        const sa = worldToScreen(item.along.a, vp)
        const sb = worldToScreen(item.along.b, vp)
        let angle = Math.atan2(sb.y - sa.y, sb.x - sa.x)
        if (angle > Math.PI / 2 || angle < -Math.PI / 2) angle += Math.PI
        const tw = ctx.measureText(item.text).width
        const th = item.fontSize * 1.15
        ctx.translate(s.x, s.y)
        ctx.rotate(angle)
        // Text steht neben der Linie (lokal −y = oben); bei Gebäuden auf der Außenseite
        let side = -1
        if (item.outward) {
          const upX = Math.sin(angle)
          const upY = -Math.cos(angle)
          if (item.outward.x * upX - item.outward.y * upY < 0) side = 1
        }
        const cy = side * (th / 2 + 3 + item.style.width)
        ctx.fillStyle = 'rgba(244,241,234,0.92)'
        ctx.fillRect(-tw / 2 - 3, cy - th / 2, tw + 6, th)
        ctx.fillStyle = item.style.color
        ctx.fillText(item.text, 0, cy)
      } else if (item.role === 'note') {
        const w = ctx.measureText(item.text).width
        ctx.fillStyle = 'rgba(244,241,234,0.85)'
        ctx.fillRect(s.x - 3, s.y - item.fontSize * 0.65, w + 6, item.fontSize * 1.25)
        ctx.fillStyle = item.style.color
        ctx.fillText(item.text, s.x, s.y)
      } else {
        ctx.fillText(item.text, s.x, s.y)
      }
    }
    ctx.restore()
  }
}

export function drawSketchSelection(
  ctx: CanvasRenderingContext2D,
  item: SketchItem,
  vp: Viewport,
) {
  ctx.save()
  ctx.strokeStyle = '#e8a317'
  ctx.lineWidth = 2
  ctx.setLineDash([5, 3])
  if (item.type === 'line') {
    pathPoints(ctx, [item.a, item.b], vp, false)
    ctx.stroke()
    // Eckpunkte als greifbare Griffe (ziehen = nur diesen Punkt verschieben)
    ctx.setLineDash([])
    ctx.fillStyle = '#ffffff'
    for (const p of [item.a, item.b]) {
      const s = worldToScreen(p, vp)
      ctx.beginPath()
      ctx.arc(s.x, s.y, 7, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }
  } else if (!item.along) {
    // Maßtexte nicht umrahmen: ihre Linie ist schon hervorgehoben, ein waagrechter Rahmen läge schief
    const s = worldToScreen(item.at, vp)
    const w = Math.max(40, item.text.length * item.fontSize * 0.55)
    ctx.strokeRect(s.x - w / 2 - 4, s.y - item.fontSize, w + 8, item.fontSize * 1.6)
  }
  ctx.restore()
}

export function drawSelectionHighlight(
  ctx: CanvasRenderingContext2D,
  feature: NasFeature,
  vp: Viewport,
) {
  ctx.save()
  ctx.strokeStyle = '#e8a317'
  ctx.lineWidth = 2.5
  ctx.setLineDash([6, 4])
  for (const ring of feature.rings) {
    if (ring.length < 2) continue
    pathPoints(ctx, ring, vp, true)
    ctx.stroke()
  }
  for (const p of feature.points) {
    const s = worldToScreen(p, vp)
    ctx.beginPath()
    ctx.arc(s.x, s.y, 12, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.restore()
}

/** Plotbox / Export-Rahmen in Weltkoordinaten */
export function drawPlotBox(
  ctx: CanvasRenderingContext2D,
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  vp: Viewport,
  opts?: { draft?: boolean; viewW?: number; viewH?: number },
) {
  const a = worldToScreen({ x: bounds.minX, y: bounds.maxY }, vp)
  const b = worldToScreen({ x: bounds.maxX, y: bounds.minY }, vp)
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  const w = Math.abs(b.x - a.x)
  const h = Math.abs(b.y - a.y)
  if (w < 2 || h < 2) return

  const viewW = opts?.viewW ?? ctx.canvas.width
  const viewH = opts?.viewH ?? ctx.canvas.height

  ctx.save()
  // Abdunkeln außerhalb der Box
  if (!opts?.draft) {
    ctx.fillStyle = 'rgba(15, 20, 28, 0.18)'
    ctx.beginPath()
    ctx.rect(0, 0, viewW, viewH)
    ctx.rect(x, y, w, h)
    ctx.fill('evenodd')
  }

  ctx.strokeStyle = opts?.draft ? '#0369a1' : '#b45309'
  ctx.lineWidth = 2
  ctx.setLineDash(opts?.draft ? [6, 4] : [10, 5])
  ctx.strokeRect(x, y, w, h)
  ctx.setLineDash([])

  // Eckmarker
  const m = 8
  ctx.strokeStyle = opts?.draft ? '#0369a1' : '#b45309'
  ctx.lineWidth = 2.5
  const corners: Point[] = [
    { x, y },
    { x: x + w, y },
    { x, y: y + h },
    { x: x + w, y: y + h },
  ]
  for (const c of corners) {
    ctx.beginPath()
    ctx.moveTo(c.x - m, c.y)
    ctx.lineTo(c.x + m, c.y)
    ctx.moveTo(c.x, c.y - m)
    ctx.lineTo(c.x, c.y + m)
    ctx.stroke()
  }

  ctx.fillStyle = opts?.draft ? '#0369a1' : '#b45309'
  ctx.font = '600 11px "Segoe UI", Helvetica, Arial, sans-serif'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'bottom'
  ctx.fillText(opts?.draft ? 'Plotbox …' : 'Export-Plotbox', x + 4, y - 4)
  ctx.restore()
}

export function drawSnapHint(
  ctx: CanvasRenderingContext2D,
  world: Point | null,
  kind: 'grid' | 'point' | null,
  vp: Viewport,
) {
  if (!world || !kind) return
  const s = worldToScreen(world, vp)
  ctx.save()
  ctx.strokeStyle = kind === 'point' ? '#15803d' : '#0369a1'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.arc(s.x, s.y, 10, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()
}

export function drawNorthArrow(ctx: CanvasRenderingContext2D, x: number, y: number, scale = 1, color = '#111111') {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(0, -22)
  ctx.lineTo(7, 8)
  ctx.lineTo(0, 3)
  ctx.lineTo(-7, 8)
  ctx.closePath()
  ctx.fill()
  ctx.font = '700 14px "IBM Plex Sans", sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('N', 0, -28)
  ctx.restore()
}

export function drawScaleBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  pixelsPerMeter: number,
  color = '#111111',
) {
  const targetPx = 120
  const rawMeters = targetPx / pixelsPerMeter
  const nice = niceLength(rawMeters)
  const width = nice * pixelsPerMeter

  ctx.save()
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(x + width, y)
  ctx.moveTo(x, y - 6)
  ctx.lineTo(x, y + 6)
  ctx.moveTo(x + width, y - 6)
  ctx.lineTo(x + width, y + 6)
  ctx.stroke()
  ctx.font = '500 11px ui-monospace, monospace'
  ctx.textAlign = 'center'
  ctx.fillText(formatMeters(nice), x + width / 2, y - 10)
  ctx.textAlign = 'left'
  ctx.fillText(formatScale(pixelsPerMeter), x, y + 18)
  ctx.restore()
}

function niceLength(meters: number): number {
  const exp = Math.pow(10, Math.floor(Math.log10(Math.max(meters, 1e-6))))
  const f = meters / exp
  const niceF = f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10
  return niceF * exp
}

export function drawGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  vp: Viewport,
  gridMeters: number,
) {
  const step = gridMeters * vp.scale
  if (step < 18 || step > 400) return

  ctx.save()
  ctx.strokeStyle = 'rgba(60,60,60,0.12)'
  ctx.lineWidth = 1
  const origin = worldToScreen({ x: 0, y: 0 }, vp)
  const startX = ((origin.x % step) + step) % step
  const startY = ((origin.y % step) + step) % step
  for (let x = startX; x < width; x += step) {
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, height)
    ctx.stroke()
  }
  for (let y = startY; y < height; y += step) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(width, y)
    ctx.stroke()
  }
  ctx.restore()
}

/** Gebäude im Entstehen: gesetzte Ecken + Gummiband zur Stiftposition */
export function drawBuildingDraft(
  ctx: CanvasRenderingContext2D,
  corners: Point[],
  cursor: Point | null,
  color: string,
  vp: Viewport,
) {
  const pts = cursor ? [...corners, cursor] : corners
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = 2.5
  ctx.lineJoin = 'round'
  ctx.beginPath()
  pts.forEach((p, i) => {
    const s = worldToScreen(p, vp)
    if (i === 0) ctx.moveTo(s.x, s.y)
    else ctx.lineTo(s.x, s.y)
  })
  ctx.stroke()
  // Schließlinie gestrichelt als Hinweis, wo das Gebäude zugeht
  if (corners.length >= 2 && cursor) {
    const a = worldToScreen(cursor, vp)
    const b = worldToScreen(corners[0], vp)
    ctx.setLineDash([4, 4])
    ctx.globalAlpha = 0.5
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.globalAlpha = 1
  }
  ctx.fillStyle = color
  corners.forEach((p, i) => {
    const s = worldToScreen(p, vp)
    ctx.beginPath()
    ctx.arc(s.x, s.y, i === 0 ? 6 : 4, 0, Math.PI * 2)
    ctx.fill()
  })
  ctx.restore()
}
