import {
  useEffect,
  useMemo,
  useRef,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react'
import type {
  NasDocument,
  NasFeature,
  NasLayerVisibility,
  Point,
  SketchItem,
  SnapSettings,
  StrokeStyle,
  Tool,
  Viewport,
  WorldBounds,
} from '../types'
import { distance, normalizeBounds, screenToWorld } from '../lib/geometry'
import { hitTestFeature } from '../lib/nas/parser'
import {
  drawBuildingDraft,
  drawGrid,
  drawNasFeatures,
  drawNorthArrow,
  drawPlotBox,
  drawScaleBar,
  drawSelectionHighlight,
  drawSketchItems,
  drawSketchSelection,
  drawSnapHint,
} from '../lib/render'
import { groupIdsFor, hitTestSketch, hitTestVertex, moveItemsByIds, moveVertex } from '../lib/sketchHit'
import { collectSnapPoints, snapPoint } from '../lib/snap'

export type MeasureRequest = {
  a: Point
  b: Point
  style: StrokeStyle
  suggestedMeters: number
}

type Props = {
  nas: NasDocument | null
  visibility: NasLayerVisibility
  items: SketchItem[]
  draft: SketchItem | null
  tool: Tool
  style: StrokeStyle
  viewport: Viewport
  snap: SnapSettings
  showGrid: boolean
  plotBox: WorldBounds | null
  plotBoxDraft: WorldBounds | null
  selectedSketchId: string | null
  selected: NasFeature | null
  /** Ecken des Gebäudes, das gerade gezeichnet wird */
  buildingPts: Point[]
  /** Neue Ecken (beim Loslassen; gezogener erster Strich liefert Anfang + Ende) */
  onBuildingTap: (corners: Point[]) => void
  onViewportChange: (vp: Viewport) => void
  onCursorWorld: (p: Point | null) => void
  onCommit: (item: SketchItem | SketchItem[]) => void
  onDraftChange: (item: SketchItem | null) => void
  onEraseAt: (world: Point) => void
  onSelectFeature: (feature: NasFeature | null) => void
  onSelectSketch: (id: string | null) => void
  onReplaceItems: (items: SketchItem[]) => void
  onCommitMove: (from: SketchItem[], to: SketchItem[]) => void
  onRequestNote: (world: Point) => void
  onRequestMeasure: (req: MeasureRequest) => void
  onRequestEditSketch: (item: SketchItem) => void
  onPlotBoxChange: (box: WorldBounds | null) => void
  onPlotBoxDraft: (box: WorldBounds | null) => void
}

function uid() {
  return `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

function canDrawWithPointer(e: ReactPointerEvent): boolean {
  if (e.pointerType === 'pen') return true
  if (e.pointerType === 'mouse' && e.button === 0) return true
  return false
}

export function SketchCanvas({
  nas,
  visibility,
  items,
  draft,
  tool,
  style,
  viewport,
  snap,
  showGrid,
  plotBox,
  plotBoxDraft,
  selectedSketchId,
  selected,
  buildingPts,
  onBuildingTap,
  onViewportChange,
  onCursorWorld,
  onCommit,
  onDraftChange,
  onEraseAt,
  onSelectFeature,
  onSelectSketch,
  onReplaceItems,
  onCommitMove,
  onRequestNote,
  onRequestMeasure,
  onRequestEditSketch,
  onPlotBoxChange,
  onPlotBoxDraft,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const vpRef = useRef(viewport)
  const toolRef = useRef(tool)
  const styleRef = useRef(style)
  const draftRef = useRef(draft)
  const snapRef = useRef(snap)
  const itemsRef = useRef(items)
  const nasRef = useRef(nas)
  const visibilityRef = useRef(visibility)
  const showGridRef = useRef(showGrid)
  const selectedRef = useRef(selected)
  const selectedSketchIdRef = useRef(selectedSketchId)
  const plotBoxRef = useRef(plotBox)
  const plotBoxDraftRef = useRef(plotBoxDraft)
  const buildingPtsRef = useRef(buildingPts)
  const paintScheduledRef = useRef(false)
  const drawingRef = useRef(false)
  const plotStartRef = useRef<Point | null>(null)
  const moveRef = useRef<{
    ids: Set<string>
    origin: SketchItem[]
    startWorld: Point
    /** gesetzt = nur diesen Eckpunkt verschieben, sonst ganzes Objekt */
    vertex?: Point
  } | null>(null)
  const buildingStartRef = useRef<Point | null>(null)
  const lastTapRef = useRef<{ id: string; t: number } | null>(null)
  const panRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null)
  const pinchRef = useRef<{
    dist: number
    scale: number
    mid: Point
    worldMid: Point
  } | null>(null)
  const pointersRef = useRef<Map<number, Point>>(new Map())
  const snapHintRef = useRef<{ point: Point; kind: 'grid' | 'point' | null } | null>(null)
  // Hintergrund (Raster + NAS) als fertiges Bild: Hover/Zeichnen/Ziehen kopiert es nur
  const staticRef = useRef<{ canvas: HTMLCanvasElement; key: unknown[]; vp: Viewport } | null>(null)
  // bis wann zuletzt per Mausrad gezoomt wurde – solange nur das Bild verschieben/skalieren
  const wheelUntilRef = useRef(0)

  // NAS-Fangpunkte nur bei neuer NAS sammeln, nicht bei jeder Bewegung beim Ziehen
  const nasCandidates = useMemo(() => collectSnapPoints(nas, []), [nas])
  const snapCandidates = useMemo(() => {
    const own = collectSnapPoints(null, items)
    return { survey: nasCandidates.survey, other: nasCandidates.other.concat(own.other) }
  }, [nasCandidates, items])
  const candidatesRef = useRef(snapCandidates)
  useEffect(() => {
    candidatesRef.current = snapCandidates
  }, [snapCandidates])

  // Alle Zeichen-Daten in Refs – ResizeObserver darf nie eine veraltete paint()-Closure treffen
  useEffect(() => {
    vpRef.current = viewport
  }, [viewport])
  useEffect(() => {
    toolRef.current = tool
  }, [tool])
  useEffect(() => {
    styleRef.current = style
  }, [style])
  useEffect(() => {
    draftRef.current = draft
  }, [draft])
  useEffect(() => {
    snapRef.current = snap
  }, [snap])
  useEffect(() => {
    itemsRef.current = items
  }, [items])
  useEffect(() => {
    nasRef.current = nas
  }, [nas])
  useEffect(() => {
    visibilityRef.current = visibility
  }, [visibility])
  useEffect(() => {
    showGridRef.current = showGrid
  }, [showGrid])
  useEffect(() => {
    selectedRef.current = selected
  }, [selected])
  useEffect(() => {
    selectedSketchIdRef.current = selectedSketchId
  }, [selectedSketchId])
  useEffect(() => {
    plotBoxRef.current = plotBox
  }, [plotBox])
  useEffect(() => {
    plotBoxDraftRef.current = plotBoxDraft
  }, [plotBoxDraft])
  useEffect(() => {
    buildingPtsRef.current = buildingPts
  }, [buildingPts])

  function paintNow() {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const width = canvas.width / dpr
    const height = canvas.height / dpr
    if (width < 2 || height < 2) return

    const vp = vpRef.current
    const nasDoc = nasRef.current
    const vis = visibilityRef.current
    const sketchItems = itemsRef.current
    const draftItem = draftRef.current
    const selFeature = selectedRef.current
    const selSketchId = selectedSketchIdRef.current
    const box = plotBoxDraftRef.current || plotBoxRef.current

    const key = [canvas.width, canvas.height, dpr, nasDoc, vis, showGridRef.current, snapRef.current.gridMeters]
    let layer = staticRef.current
    const sameData = !!layer && layer.key.every((v, i) => v === key[i])
    const sameView =
      sameData && layer!.vp.scale === vp.scale && layer!.vp.offsetX === vp.offsetX && layer!.vp.offsetY === vp.offsetY
    // Beim Schwenken/Zoomen nur das fertige Bild verschieben; scharf neu gezeichnet wird am Ende der Geste
    const interacting = !!panRef.current || !!pinchRef.current || performance.now() < wheelUntilRef.current
    const blit = sameData && !sameView && interacting
    if (!sameView && !blit) {
      const off = layer?.canvas ?? document.createElement('canvas')
      if (off.width !== canvas.width) off.width = canvas.width
      if (off.height !== canvas.height) off.height = canvas.height
      const octx = off.getContext('2d')
      if (!octx) return
      octx.setTransform(dpr, 0, 0, dpr, 0, 0)
      octx.fillStyle = '#f4f1ea'
      octx.fillRect(0, 0, width, height)
      if (showGridRef.current) drawGrid(octx, width, height, vp, snapRef.current.gridMeters)
      if (nasDoc) drawNasFeatures(octx, nasDoc.features, vis, vp, { paper: true, viewW: width, viewH: height })
      layer = staticRef.current = { canvas: off, key, vp: { ...vp } }
    }

    if (blit) {
      const k = vp.scale / layer!.vp.scale
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.fillStyle = '#f4f1ea'
      ctx.fillRect(0, 0, width, height)
      ctx.setTransform(k, 0, 0, k, (vp.offsetX - layer!.vp.offsetX * k) * dpr, (vp.offsetY - layer!.vp.offsetY * k) * dpr)
    } else {
      ctx.setTransform(1, 0, 0, 1, 0, 0)
    }
    ctx.drawImage(layer!.canvas, 0, 0)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    if (nasDoc && selFeature) drawSelectionHighlight(ctx, selFeature, vp)

    drawSketchItems(ctx, sketchItems, vp)
    if (draftItem) drawSketchItems(ctx, [draftItem], vp)
    const corners = buildingPtsRef.current.length
      ? buildingPtsRef.current
      : buildingStartRef.current
        ? [buildingStartRef.current]
        : []
    if (corners.length) {
      drawBuildingDraft(ctx, corners, snapHintRef.current?.point ?? null, styleRef.current.color, vp)
    }

    if (selSketchId) {
      const sel = sketchItems.find((i) => i.id === selSketchId)
      if (sel) drawSketchSelection(ctx, sel, vp)
      if (sel?.groupId) {
        for (const g of sketchItems) {
          if (g.groupId === sel.groupId && g.id !== sel.id) drawSketchSelection(ctx, g, vp)
        }
      }
    }

    if (box) {
      drawPlotBox(ctx, box, vp, {
        draft: !!plotBoxDraftRef.current,
        viewW: width,
        viewH: height,
      })
    }

    const hint = snapHintRef.current
    if (hint) drawSnapHint(ctx, hint.point, hint.kind, vp)

    drawNorthArrow(ctx, width - 36, 44, 1, '#111111')
    drawScaleBar(ctx, 16, height - 28, vp.scale, '#111111')
  }

  function paint() {
    if (paintScheduledRef.current) return
    paintScheduledRef.current = true
    requestAnimationFrame(() => {
      paintScheduledRef.current = false
      paintNow()
    })
  }

  useEffect(() => {
    const wrap = wrapRef.current
    const canvas = canvasRef.current
    if (!wrap || !canvas) return

    const resize = () => {
      const rect = wrap.getBoundingClientRect()
      if (rect.width < 2 || rect.height < 2) return
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const nextW = Math.max(1, Math.floor(rect.width * dpr))
      const nextH = Math.max(1, Math.floor(rect.height * dpr))
      const sizeChanged = canvas.width !== nextW || canvas.height !== nextH
      if (sizeChanged) {
        canvas.width = nextW
        canvas.height = nextH
        canvas.style.width = `${rect.width}px`
        canvas.style.height = `${rect.height}px`
      }
      // Nach Größenänderung sofort zeichnen (nicht nur schedulen), sonst weißer Frame
      paintNow()
    }

    const ro = new ResizeObserver(resize)
    ro.observe(wrap)
    resize()
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    paint()
  }, [
    nas,
    visibility,
    items,
    draft,
    viewport,
    showGrid,
    snap.gridMeters,
    selected,
    selectedSketchId,
    plotBox,
    plotBoxDraft,
    buildingPts,
  ])

  function localPoint(e: { clientX: number; clientY: number }): Point {
    const canvas = canvasRef.current!
    const rect = canvas.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  function applySnap(world: Point) {
    const result = snapPoint(world, snapRef.current, candidatesRef.current, vpRef.current)
    snapHintRef.current = { point: result.point, kind: result.snapped }
    return result.point
  }

  function zoomAt(screen: Point, nextScale: number) {
    const clamped = Math.min(500, Math.max(0.2, nextScale))
    const before = screenToWorld(screen, vpRef.current)
    onViewportChange({
      scale: clamped,
      offsetX: screen.x - before.x * clamped,
      offsetY: screen.y + before.y * clamped,
    })
  }

  function onPointerDown(e: ReactPointerEvent) {
    const canvas = canvasRef.current
    if (!canvas) return
    // Offenes Eingabefeld (Eigenschaften-Leiste) zuerst speichern, bevor die Auswahl wechselt
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur()
    canvas.setPointerCapture(e.pointerId)
    const screen = localPoint(e)
    pointersRef.current.set(e.pointerId, screen)

    if (pointersRef.current.size === 2) {
      const pts = [...pointersRef.current.values()]
      const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 }
      pinchRef.current = {
        dist: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y),
        scale: vpRef.current.scale,
        mid,
        worldMid: screenToWorld(mid, vpRef.current),
      }
      panRef.current = null
      drawingRef.current = false
      moveRef.current = null
      plotStartRef.current = null
      buildingStartRef.current = null
      onDraftChange(null)
      onPlotBoxDraft(null)
      return
    }

    const worldRaw = screenToWorld(screen, vpRef.current)
    const world = applySnap(worldRaw)
    onCursorWorld(world)
    paint()

    const t = toolRef.current
    const drawAllowed = canDrawWithPointer(e)

    if (!drawAllowed || t === 'pan' || e.button === 1) {
      panRef.current = {
        x: screen.x,
        y: screen.y,
        ox: vpRef.current.offsetX,
        oy: vpRef.current.offsetY,
      }
      wrapRef.current?.classList.add('is-panning')
      return
    }

    if (t === 'select') {
      const thr = 12 / vpRef.current.scale
      // Eckpunkt vor ganzem Objekt: Punkt ziehen ändert nur diese Ecke
      const vhit = hitTestVertex(itemsRef.current, worldRaw, 16 / vpRef.current.scale)
      if (vhit) {
        onSelectSketch(vhit.item.id)
        lastTapRef.current = null
        moveRef.current = {
          ids: new Set(groupIdsFor(vhit.item, itemsRef.current)),
          origin: itemsRef.current.map((it) => structuredClone(it)),
          startWorld: worldRaw,
          vertex: vhit.vertex,
        }
        drawingRef.current = true
        return
      }
      const hit = hitTestSketch(itemsRef.current, worldRaw, thr)
      if (hit) {
        const now = Date.now()
        const last = lastTapRef.current
        if (last && last.id === hit.id && now - last.t < 400) {
          onRequestEditSketch(hit)
          lastTapRef.current = null
          return
        }
        lastTapRef.current = { id: hit.id, t: now }
        onSelectSketch(hit.id)
        const ids = new Set(groupIdsFor(hit, itemsRef.current))
        moveRef.current = {
          ids,
          origin: itemsRef.current.map((it) => structuredClone(it)),
          startWorld: worldRaw,
        }
        drawingRef.current = true
      } else {
        onSelectSketch(null)
        lastTapRef.current = null
      }
      return
    }

    if (t === 'info' && nas) {
      const hit = hitTestFeature(nas, worldRaw, 12 / vpRef.current.scale)
      onSelectFeature(hit)
      return
    }

    if (t === 'note') {
      onRequestNote(world)
      return
    }

    if (t === 'building') {
      // Ecke erst beim Loslassen setzen: dort, wo die Vorschau hinzeigt
      buildingStartRef.current = world
      drawingRef.current = true
      return
    }

    if (t === 'plotbox') {
      drawingRef.current = true
      plotStartRef.current = world
      onPlotBoxDraft(normalizeBounds(world, world))
      return
    }

    if (t === 'eraser') {
      onEraseAt(world)
      drawingRef.current = true
      return
    }

    if (t === 'line' || t === 'measure') {
      drawingRef.current = true
      onDraftChange({
        id: uid(),
        type: 'line',
        a: world,
        b: world,
        style: { ...styleRef.current },
        role: t === 'measure' ? 'measure' : 'sketch',
      })
    }
  }

  function onPointerMove(e: ReactPointerEvent) {
    const screen = localPoint(e)
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, screen)
    }

    if (pointersRef.current.size === 2 && pinchRef.current) {
      const pts = [...pointersRef.current.values()]
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
      const ratio = dist / Math.max(pinchRef.current.dist, 1)
      const nextScale = Math.min(500, Math.max(0.2, pinchRef.current.scale * ratio))
      const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 }
      const worldMid = pinchRef.current.worldMid
      onViewportChange({
        scale: nextScale,
        offsetX: mid.x - worldMid.x * nextScale,
        offsetY: mid.y + worldMid.y * nextScale,
      })
      return
    }

    const worldRaw = screenToWorld(screen, vpRef.current)
    const world = applySnap(worldRaw)
    onCursorWorld(world)
    paint()

    if (panRef.current) {
      const dx = screen.x - panRef.current.x
      const dy = screen.y - panRef.current.y
      onViewportChange({
        ...vpRef.current,
        offsetX: panRef.current.ox + dx,
        offsetY: panRef.current.oy + dy,
      })
      return
    }

    if (!drawingRef.current) return
    const t = toolRef.current

    if (t === 'select' && moveRef.current?.vertex) {
      onReplaceItems(moveVertex(moveRef.current.origin, moveRef.current.ids, moveRef.current.vertex, world))
      return
    }

    if (t === 'select' && moveRef.current) {
      const dx = worldRaw.x - moveRef.current.startWorld.x
      const dy = worldRaw.y - moveRef.current.startWorld.y
      onReplaceItems(moveItemsByIds(moveRef.current.origin, moveRef.current.ids, dx, dy))
      return
    }

    if (t === 'eraser') {
      onEraseAt(world)
      return
    }

    if (t === 'plotbox' && plotStartRef.current) {
      onPlotBoxDraft(normalizeBounds(plotStartRef.current, world))
      return
    }

    const current = draftRef.current
    if (current?.type === 'line') {
      onDraftChange({ ...current, b: world })
    }
  }

  function onPointerUp(e: ReactPointerEvent) {
    pointersRef.current.delete(e.pointerId)
    if (pointersRef.current.size < 2 && pinchRef.current) {
      pinchRef.current = null
      paint()
    }

    if (panRef.current) {
      panRef.current = null
      wrapRef.current?.classList.remove('is-panning')
      paint()
      return
    }

    if (!drawingRef.current) return
    drawingRef.current = false

    if (toolRef.current === 'select' && moveRef.current) {
      const moved = itemsRef.current
      const before = moveRef.current.origin
      const changed = JSON.stringify(moved) !== JSON.stringify(before)
      moveRef.current = null
      if (changed) onCommitMove(before, moved)
      snapHintRef.current = null
      paint()
      return
    }

    if (toolRef.current === 'building' && buildingStartRef.current) {
      const start = buildingStartRef.current
      buildingStartRef.current = null
      snapHintRef.current = null
      if (e.type !== 'pointercancel') {
        const end = applySnap(screenToWorld(localPoint(e), vpRef.current))
        const dragged = distance(start, end) * vpRef.current.scale > 10
        // Erster Strich gezogen = erste Seite (Anfang + Ende); sonst zählt die Loslass-Stelle
        onBuildingTap(dragged && !buildingPtsRef.current.length ? [start, end] : [end])
      }
      snapHintRef.current = null
      paint()
      return
    }

    if (toolRef.current === 'plotbox' && plotStartRef.current) {
      const end = applySnap(screenToWorld(localPoint(e), vpRef.current))
      const box = normalizeBounds(plotStartRef.current, end)
      plotStartRef.current = null
      onPlotBoxDraft(null)
      if (box.maxX - box.minX > 0.5 && box.maxY - box.minY > 0.5) {
        onPlotBoxChange(box)
      }
      snapHintRef.current = null
      paint()
      return
    }

    const current = draftRef.current
    if (current?.type === 'line' && distance(current.a, current.b) > 0.01) {
      if (current.role === 'measure') {
        onRequestMeasure({
          a: current.a,
          b: current.b,
          style: current.style,
          suggestedMeters: distance(current.a, current.b),
        })
      } else {
        onCommit(current)
      }
    }
    onDraftChange(null)
    snapHintRef.current = null
    paint()
  }

  function onWheel(e: ReactWheelEvent) {
    e.preventDefault()
    wheelUntilRef.current = performance.now() + 200
    window.setTimeout(paint, 220)
    const screen = localPoint(e)
    const delta = Math.max(-80, Math.min(80, e.deltaY))
    const factor = Math.exp(-delta * 0.0012)
    zoomAt(screen, vpRef.current.scale * factor)
  }

  return (
    <div ref={wrapRef} className="canvas-stage relative h-full w-full" data-tool={tool}>
      <canvas
        ref={canvasRef}
        className="block h-full w-full"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
      />
    </div>
  )
}
