import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Brackets,
  Download,
  Eraser,
  FileJson,
  FilePlus2,
  Hand,
  Trash2,
  House,
  Check,
  X,
  Info,
  Magnet,
  Map,
  Minus,
  MousePointer2,
  Pencil,
  Ruler,
  SquareDashed,
  Type,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { IconButton } from './components/IconButton'
import { NasPanel } from './components/NasPanel'
import { SketchCanvas, type MeasureRequest } from './components/SketchCanvas'
import { exportSketchPdf } from './lib/exportPdf'
import { buildProjectPackage, downloadProjectJson, parseProjectPackage } from './lib/exportMeta'
import {
  distance,
  emptyBounds,
  expandBounds,
  fitBoundsToView,
  isValidBounds,
  formatMeters,
  formatScale,
  scaleToPixelsPerMeter,
  screenToWorld,
  viewportWorldBounds,
} from './lib/geometry'
import { parseNasXml } from './lib/nas/parser'
import { antragOf, parseNasInfoJson, withAntrag } from './lib/nas/antrag'
import { distToSegment, groupIdsFor } from './lib/sketchHit'
import { buildingItems, formatMeasureLabel, oppositeSideCheck } from './lib/building'
import { useSketchHistory } from './hooks/useSketchHistory'
import type {
  ExportExtentMode,
  NasDocument,
  NasFeature,
  NasLayerVisibility,
  Point,
  ProjectMeta,
  SketchItem,
  SnapSettings,
  StrokeStyle,
  Tool,
  Viewport,
  WorldBounds,
} from './types'

const DEFAULT_VISIBILITY: NasLayerVisibility = {
  parcel: true,
  building: true,
  landuse: true,
  road: true,
  water: true,
  boundary: true,
  buildingPoint: true,
  surveyPoint: true,
  label: true,
  other: true,
}

const COLORS = [
  { id: 'red', value: '#dc2626', label: 'Rot' },
  { id: 'black', value: '#111111', label: 'Schwarz' },
  { id: 'green', value: '#16a34a', label: 'Grün' },
] as const

const DEFAULT_COLOR = '#dc2626'

const NOTE_PRESETS = ['Wohnhaus', 'Garage', 'Carport', 'Anbau', 'GFK1000'] as const
const PLACEHOLDER_KEY = 'geoskizzen.notePlaceholders'

function loadPlaceholders(): [string, string] {
  try {
    const raw = localStorage.getItem(PLACEHOLDER_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as string[]
      return [parsed[0] || '', parsed[1] || '']
    }
  } catch {
    /* ignore */
  }
  return ['', '']
}

const AUTOSAVE_KEY = 'geoskizzen.autosave.v1'
const NAS_KEY = 'geoskizzen.nas.v1'

type Autosave = { meta: ProjectMeta; items: SketchItem[]; plotBox: WorldBounds | null }

function loadAutosave(): Autosave | null {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY)
    if (!raw) return null
    const data = JSON.parse(raw) as Partial<Autosave>
    if (!Array.isArray(data.items) || !data.meta) return null
    return { meta: data.meta, items: data.items, plotBox: data.plotBox ?? null }
  } catch {
    return null
  }
}

type SavedNas = { fileName: string; text: string; antrag?: NasFeature }

function loadSavedNas(): SavedNas | null {
  try {
    const raw = localStorage.getItem(NAS_KEY)
    return raw ? (JSON.parse(raw) as SavedNas) : null
  } catch {
    return null
  }
}

function todayIso(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function parseMeasureInput(raw: string): string {
  const t = raw.trim()
  if (!t) return ''
  if (/m\s*$/i.test(t)) return t.replace(/\s+/g, ' ')
  const num = Number(t.replace(',', '.').replace(/[^\d.-]/g, ''))
  if (Number.isFinite(num) && t.match(/[\d]/)) {
    return formatMeasureLabel(num)
  }
  return t
}

export default function App() {
  const [tool, setTool] = useState<Tool>('building')
  const [style, setStyle] = useState<StrokeStyle>({ color: DEFAULT_COLOR, width: 2.5 })
  const [nas, setNas] = useState<NasDocument | null>(null)
  const [visibility, setVisibility] = useState<NasLayerVisibility>(DEFAULT_VISIBILITY)
  // Auf dem Handy würde das Panel die Karte verdecken → nur auf breiten Bildschirmen offen
  const [panelOpen, setPanelOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState('Bereit – Gebäude: Ecken antippen · Finger = verschieben/zoomen')
  const [cursor, setCursor] = useState<Point | null>(null)
  const [viewport, setViewport] = useState<Viewport>({ offsetX: 0, offsetY: 0, scale: 8 })
  const [draft, setDraft] = useState<SketchItem | null>(null)
  const [showGrid, setShowGrid] = useState(true)
  const [scaleDenominator, setScaleDenominator] = useState(1000)
  const [selected, setSelected] = useState<NasFeature | null>(null)
  const [selectedSketchId, setSelectedSketchId] = useState<string | null>(null)
  const [noteDialog, setNoteDialog] = useState<{
    at: Point
    value: string
    editId?: string
  } | null>(null)
  const [measureDialog, setMeasureDialog] = useState<
    | (MeasureRequest & { editId?: string; groupId?: string })
    | null
  >(null)
  const [measureValue, setMeasureValue] = useState('')
  const [placeholders, setPlaceholders] = useState<[string, string]>(() => loadPlaceholders())
  const [saved] = useState(loadAutosave)
  const [meta, setMeta] = useState<ProjectMeta>(saved?.meta ?? { auftrag: '', datum: todayIso() })
  const [exportMode, setExportMode] = useState<ExportExtentMode>('view')
  const [plotBox, setPlotBox] = useState<WorldBounds | null>(saved?.plotBox ?? null)
  const [plotBoxDraft, setPlotBoxDraft] = useState<WorldBounds | null>(null)
  const [snap, setSnap] = useState<SnapSettings>({
    toGrid: true,
    toPoints: true,
    gridMeters: 1,
  })
  const stageRef = useRef<HTMLDivElement>(null)
  const spacePrevTool = useRef<Tool | null>(null)
  const [buildingPts, setBuildingPts] = useState<Point[]>([])

  function selectTool(t: Tool) {
    setTool(t)
    setBuildingPts([])
  }

  function uid() {
    return `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
  }

  const history = useSketchHistory(saved?.items)

  function finishBuilding(corners = buildingPts) {
    setBuildingPts([])
    if (corners.length < 3) {
      setStatus('Gebäude braucht mindestens 3 Ecken')
      return
    }
    history.setItems((prev) => [...prev, ...buildingItems(corners, style, uid)])
    setStatus(`Gebäude mit ${corners.length} Seiten gesetzt – Maß antippen (Auswahl, Doppeltipp) und gemessenen Wert eintragen`)
  }

  /** Zum gewählten Objekt gehörender Maßtext (Maß selbst, Maßlinie oder Gebäudeseite) */
  function measureTextFor(item: SketchItem): (SketchItem & { type: 'text' }) | null {
    if (item.type === 'text') return item.role === 'measure' ? item : null
    if (!item.groupId) return null
    const t = history.items.find(
      (i) =>
        i.type === 'text' &&
        i.role === 'measure' &&
        i.groupId === item.groupId &&
        (item.role !== 'building' ||
          (!!i.along && distance(i.along.a, item.a) < 1e-6 && distance(i.along.b, item.b) < 1e-6)),
    )
    return t?.type === 'text' ? t : null
  }

  function setMeasureText(textId: string, label: string) {
    const after = history.items.map((it) => (it.id === textId && it.type === 'text' ? { ...it, text: label } : it))
    history.setItems(after)
    const groupId = after.find((i) => i.id === textId)?.groupId
    const probe = groupId ? oppositeSideCheck(after, groupId) : null
    setStatus(
      probe
        ? `Maß ${label} · Probe Gegenseiten: Δ ${formatMeasureLabel(probe[0])} / ${formatMeasureLabel(probe[1])}${Math.max(...probe) > 0.03 ? ' ⚠ prüfen' : ' ✓'}`
        : `Maß geändert: ${label}`,
    )
  }

  function deleteSelected() {
    const item = history.items.find((i) => i.id === selectedSketchId)
    if (!item) return
    const ids = new Set(groupIdsFor(item, history.items))
    history.setItems((prev) => prev.filter((i) => !ids.has(i.id)))
    setSelectedSketchId(null)
    setStatus('Objekt gelöscht')
  }

  function setSelectedColor(color: string) {
    const item = history.items.find((i) => i.id === selectedSketchId)
    if (!item) return
    const ids = new Set(groupIdsFor(item, history.items))
    history.setItems((prev) => prev.map((i) => (ids.has(i.id) ? { ...i, style: { ...i.style, color } } : i)))
  }

  function onBuildingTap(worlds: Point[]) {
    const closeRadius = 14 / viewport.scale
    let next = buildingPts
    for (const world of worlds) {
      if (next.length >= 3 && distance(world, next[0]) < closeRadius) {
        finishBuilding(next)
        return
      }
      const last = next[next.length - 1]
      if (!last || distance(world, last) > 1e-6) next = [...next, world]
    }
    if (next === buildingPts) return
    setBuildingPts(next)
    setStatus(
      next.length < 3
        ? `Ecke ${next.length} gesetzt – nächste Ecke antippen`
        : `Ecke ${next.length} – auf ersten Punkt tippen oder „Fertig“ zum Schließen`,
    )
  }

  useEffect(() => {
    try {
      localStorage.setItem(PLACEHOLDER_KEY, JSON.stringify(placeholders))
    } catch {
      /* ignore */
    }
  }, [placeholders])

  // Autosave: Skizze geht bei Neuladen, Absturz oder leerem Akku nicht verloren
  useEffect(() => {
    try {
      localStorage.setItem(AUTOSAVE_KEY, JSON.stringify({ meta, items: history.items, plotBox }))
    } catch {
      setError('Automatisches Speichern fehlgeschlagen (Speicher voll?). Bitte JSON exportieren.')
    }
  }, [meta, history.items, plotBox])

  const applyNas = useCallback((doc: NasDocument) => {
    setNas(doc)
    setSelected(null)
    setError(null)
    const gp = doc.features.filter((f) => f.kind === 'boundary').length
    const gbp = doc.features.filter((f) => f.kind === 'buildingPoint').length
    const vp = doc.features.filter((f) => f.kind === 'surveyPoint').length
    setStatus(
      `NAS: ${doc.features.length} Obj. · GP ${gp} · Gebäudepkt. ${gbp} · Verm.pkt. ${vp} · ${doc.people.length} Eigentümer`,
    )
    requestAnimationFrame(() => {
      const el = stageRef.current
      if (!el) return
      const { width, height } = el.getBoundingClientRect()
      setViewport(fitBoundsToView(doc.bounds, width, height))
    })
    if (window.innerWidth >= 768) setPanelOpen(true)
  }, [])

  const importNasText = useCallback(
    async (text: string, fileName: string, antrag?: NasFeature) => {
      setBusy(true)
      setError(null)
      try {
        const parsed = parseNasXml(text, fileName)
        const doc = antrag ? withAntrag(parsed, antrag) : parsed
        applyNas(doc)
        try {
          localStorage.setItem(NAS_KEY, JSON.stringify({ fileName, text, antrag } satisfies SavedNas))
        } catch {
          // Zu groß für localStorage: lieber keine als eine veraltete NAS wiederherstellen
          localStorage.removeItem(NAS_KEY)
          setStatus(`NAS geladen (${fileName}) – zu groß zum Zwischenspeichern, nach Neustart erneut öffnen`)
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'NAS konnte nicht gelesen werden.')
      } finally {
        setBusy(false)
      }
    },
    [applyNas],
  )

  /** Begleitdatei (*.info.json) an die schon geladene NAS hängen */
  const attachAntrag = useCallback(
    (antrag: NasFeature) => {
      if (!nas) {
        setError('Zuerst die NAS-Datei (.xml) öffnen – oder NAS und info.json zusammen auswählen.')
        return
      }
      applyNas(withAntrag(nas, antrag))
      const saved = loadSavedNas()
      if (saved) {
        try {
          localStorage.setItem(NAS_KEY, JSON.stringify({ ...saved, antrag } satisfies SavedNas))
        } catch {
          // NAS-Text passt nicht mehr: Antragsgebiet gilt nur bis zum Neustart
        }
      }
    },
    [nas, applyNas],
  )

  const onImportFiles = useCallback(
    async (files: File[]) => {
      const texts = await Promise.all(files.map((f) => f.text()))
      let antrag: NasFeature | undefined
      let rest: Array<{ file: File; text: string }> = []
      try {
        files.forEach((file, i) => {
          const a = texts[i].trimStart().startsWith('{') ? parseNasInfoJson(texts[i]) : null
          if (a) antrag = a
          else rest.push({ file, text: texts[i] })
        })
      } catch (err) {
        setError(err instanceof Error ? err.message : 'info.json konnte nicht gelesen werden.')
        return
      }
      if (antrag?.label) setMeta((m) => (m.auftrag.trim() ? m : { ...m, auftrag: antrag!.label! }))
      if (!rest.length) {
        if (antrag) attachAntrag(antrag)
        return
      }
      // shortcut: bei Mehrfachauswahl zählt nur die erste NAS/Projektdatei
      rest = rest.slice(0, 1)
      const { file, text } = rest[0]
      if (!text.trimStart().startsWith('{')) {
        await importNasText(text, file.name, antrag)
        return
      }
      try {
        const project = parseProjectPackage(text)
        if (history.items.length && !window.confirm('Aktuelle Skizze durch das geöffnete Projekt ersetzen?')) return
        history.reset(project.items)
        setMeta(project.meta)
        setPlotBox(project.plotBox)
        setExportMode(project.plotBox ? 'plotbox' : 'view')
        if (project.nas) {
          applyNas(project.nas)
          try {
            localStorage.setItem(NAS_KEY, JSON.stringify({ fileName: file.name, text }))
          } catch {
            localStorage.removeItem(NAS_KEY)
          }
        }
        setStatus(`Projekt geöffnet: ${project.meta.auftrag || file.name} · ${project.items.length} Elemente`)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Projekt konnte nicht geöffnet werden.')
      }
    },
    [importNasText, history, applyNas, attachAntrag],
  )

  const clearNas = useCallback(() => {
    setNas(null)
    setSelected(null)
    localStorage.removeItem(NAS_KEY)
    setStatus('Karte entfernt – leeres Rasterpapier')
  }, [])

  // Start: zuletzt geöffnete Karte, sonst leeres Rasterpapier (zentriert auf vorhandene Skizze)
  useEffect(() => {
    try {
      const savedNas = loadSavedNas()
      const doc = !savedNas
        ? null
        : savedNas.text.trimStart().startsWith('{')
          ? parseProjectPackage(savedNas.text).nas
          : parseNasXml(savedNas.text, savedNas.fileName)
      if (doc) {
        applyNas(savedNas?.antrag ? withAntrag(doc, savedNas.antrag) : doc)
        return
      }
    } catch {
      localStorage.removeItem(NAS_KEY)
    }
    const id = requestAnimationFrame(() => {
      const el = stageRef.current
      if (!el) return
      const { width, height } = el.getBoundingClientRect()
      const b = emptyBounds()
      for (const it of saved?.items ?? []) expandBounds(b, it.type === 'line' ? [it.a, it.b] : [it.at])
      setViewport(
        isValidBounds(b)
          ? fitBoundsToView({ minX: b.minX - 10, minY: b.minY - 10, maxX: b.maxX + 10, maxY: b.maxY + 10 }, width, height)
          : { scale: 20, offsetX: width / 2, offsetY: height / 2 },
      )
    })
    return () => cancelAnimationFrame(id)
  }, [applyNas, saved])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      const metaKey = e.metaKey || e.ctrlKey
      if (metaKey && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) history.redo()
        else history.undo()
      } else if (metaKey && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        history.redo()
      } else if (e.key === ' ') {
        e.preventDefault()
        setTool((t) => {
          if (t !== 'pan' && !spacePrevTool.current) spacePrevTool.current = t
          return 'pan'
        })
      } else if (e.key === 'v') selectTool('select')
      else if (e.key === 'l') selectTool('line')
      else if (e.key === 'm') selectTool('measure')
      else if (e.key === 't') selectTool('note')
      else if (e.key === 'e') selectTool('eraser')
      else if (e.key === 'h') selectTool('pan')
      else if (e.key === 'i') selectTool('info')
      else if (e.key === 'b') selectTool('plotbox')
      else if (e.key === 'g') selectTool('building')
      else if (buildingPts.length && e.key === 'Enter') finishBuilding()
      else if (buildingPts.length && e.key === 'Backspace') {
        e.preventDefault()
        setBuildingPts((pts) => pts.slice(0, -1))
      }
      else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedSketchId) {
          e.preventDefault()
          deleteSelected()
        }
      } else if (e.key === 'Enter' && selectedSketchId) {
        const item = history.items.find((i) => i.id === selectedSketchId)
        if (item) openEditSketch(item)
      } else if (e.key === 'Escape') {
        setDraft(null)
        setSelected(null)
        setSelectedSketchId(null)
        setNoteDialog(null)
        setMeasureDialog(null)
        setPlotBoxDraft(null)
        setBuildingPts([])
      }
    }
    // Leertaste = Schwenken nur solange gedrückt, danach zurück zum vorigen Werkzeug
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key !== ' ' || !spacePrevTool.current) return
      setTool(spacePrevTool.current)
      spacePrevTool.current = null
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [history, selectedSketchId, buildingPts])

  function openEditSketch(item: SketchItem) {
    if (item.type === 'line' && item.role === 'building') {
      // Doppeltipp auf Gebäudeseite → deren Frontmaß bearbeiten
      const text = measureTextFor(item)
      if (text) openEditSketch(text)
      return
    }
    if (item.type === 'text' && item.role === 'note') {
      setNoteDialog({ at: item.at, value: item.text, editId: item.id })
      return
    }
    if (item.type === 'text' && item.role === 'measure') {
      setMeasureDialog({
        a: item.along?.a || item.at,
        b: item.along?.b || item.at,
        style: item.style,
        suggestedMeters: item.along ? distance(item.along.a, item.along.b) : 0,
        editId: item.id,
        groupId: item.groupId,
      })
      // value filled via measureValue state from item.text
      setMeasureValue(item.text.replace(/\s*m\s*$/i, '').trim())
      return
    }
    if (item.type === 'line' && item.role === 'measure') {
      const text = history.items.find(
        (i) => i.type === 'text' && i.role === 'measure' && i.groupId && i.groupId === item.groupId,
      )
      const label =
        text && text.type === 'text'
          ? text.text.replace(/\s*m\s*$/i, '').trim()
          : Math.hypot(item.b.x - item.a.x, item.b.y - item.a.y).toFixed(2)
      setMeasureValue(label)
      setMeasureDialog({
        a: item.a,
        b: item.b,
        style: item.style,
        suggestedMeters: Math.hypot(item.b.x - item.a.x, item.b.y - item.a.y),
        editId: text?.id,
        groupId: item.groupId,
      })
    }
  }

  const fitView = useCallback(() => {
    if (!nas || !stageRef.current) return
    const { width, height } = stageRef.current.getBoundingClientRect()
    setViewport(fitBoundsToView(nas.bounds, width, height))
  }, [nas])

  /** Optional: auf das beauftragte Gebiet aus der info.json zoomen */
  const fitAntrag = useCallback(() => {
    const ring = antragOf(nas)?.lines[0]
    if (!ring || !stageRef.current) return
    const { width, height } = stageRef.current.getBoundingClientRect()
    const b = emptyBounds()
    expandBounds(b, ring)
    const pad = Math.max(b.maxX - b.minX, b.maxY - b.minY) * 0.15
    setViewport(fitBoundsToView({ minX: b.minX - pad, minY: b.minY - pad, maxX: b.maxX + pad, maxY: b.maxY + pad }, width, height))
  }, [nas])

  const applyScale = useCallback(() => {
    if (!stageRef.current) return
    const { width, height } = stageRef.current.getBoundingClientRect()
    const ppm = scaleToPixelsPerMeter(scaleDenominator)
    const center =
      cursor ||
      (nas
        ? {
            x: (nas.bounds.minX + nas.bounds.maxX) / 2,
            y: (nas.bounds.minY + nas.bounds.maxY) / 2,
          }
        : { x: 0, y: 0 })
    setViewport({
      scale: ppm,
      offsetX: width / 2 - center.x * ppm,
      offsetY: height / 2 + center.y * ppm,
    })
    setStatus(`Maßstab 1:${scaleDenominator.toLocaleString('de-DE')} gesetzt`)
  }, [cursor, nas, scaleDenominator])

  const zoomBy = useCallback((factor: number) => {
    const el = stageRef.current
    if (!el) return
    const { width, height } = el.getBoundingClientRect()
    const screen = { x: width / 2, y: height / 2 }
    setViewport((vp) => {
      const next = Math.min(500, Math.max(0.2, vp.scale * factor))
      const before = screenToWorld(screen, vp)
      return {
        scale: next,
        offsetX: screen.x - before.x * next,
        offsetY: screen.y + before.y * next,
      }
    })
  }, [])

  const eraseAt = useCallback(
    (world: Point) => {
      const threshold = 10 / viewport.scale
      const hits = history.items.filter((item) =>
        item.type === 'text'
          ? Math.hypot(item.at.x - world.x, item.at.y - world.y) < threshold
          : distToSegment(world, item.a, item.b) < threshold,
      )
      if (!hits.length) return // kein leerer Undo-Schritt pro Mausbewegung
      const ids = new Set(hits.flatMap((h) => groupIdsFor(h, history.items)))
      history.setItems((prev) => prev.filter((item) => !ids.has(item.id)))
    },
    [history, viewport.scale],
  )

  const resolveExportExtent = useCallback((): { extent: WorldBounds; label: string } => {
    if (exportMode === 'plotbox') {
      if (!plotBox) {
        throw new Error('Keine Plotbox gesetzt. Werkzeug „Plotbox“ wählen und Rechteck ziehen.')
      }
      return { extent: plotBox, label: 'Plotbox' }
    }
    const el = stageRef.current
    if (!el) throw new Error('Kartenansicht nicht bereit.')
    const { width, height } = el.getBoundingClientRect()
    return {
      extent: viewportWorldBounds(viewport, width, height),
      label: 'Aktuelle Ansicht',
    }
  }, [exportMode, plotBox, viewport])

  const runExportPdf = useCallback(async () => {
    try {
      const { extent, label } = resolveExportExtent()
      await exportSketchPdf({
        nas,
        visibility,
        items: history.items,
        meta,
        extent,
        extentLabel: label,
      })
      setStatus(`PDF exportiert (${label})`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF-Export fehlgeschlagen')
    }
  }, [history.items, meta, nas, resolveExportExtent, visibility])

  const runExportJson = useCallback(() => {
    try {
      const { extent, label } = resolveExportExtent()
      const pkg = buildProjectPackage({
        meta,
        nas,
        visibility,
        items: history.items,
        viewport,
        extent,
        extentMode: exportMode,
        extentLabel: label,
      })
      const base = (meta.auftrag.trim() || nas?.fileName || 'geoskizzen').replace(
        /[^\w\-äöüÄÖÜß]+/gi,
        '_',
      )
      downloadProjectJson(pkg, `${base}_${meta.datum || 'export'}.json`)
      setStatus(`Projekt gespeichert (${label}) – über „NAS oder Projekt öffnen“ wieder ladbar`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'JSON-Export fehlgeschlagen')
    }
  }, [exportMode, history.items, meta, nas, resolveExportExtent, viewport, visibility])

  const selItem = history.items.find((i) => i.id === selectedSketchId) ?? null
  const selMeasure = selItem ? measureTextFor(selItem) : null
  const selNote = selItem?.type === 'text' && selItem.role === 'note' ? selItem : null

  return (
    <div className="flex h-full flex-col bg-[var(--bg)] pt-[var(--safe-top)]">
      <header className="flex shrink-0 flex-col gap-1.5 border-b border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2.5 pr-2">
            <img src="favicon.svg" alt="" className="h-8 w-8 rounded-md" />
            <div className="hidden leading-tight sm:block">
              <div className="text-sm font-bold tracking-wide text-[var(--accent)]">GEOskizzen</div>
              <div className="hidden text-[10px] text-[var(--text-muted)] sm:block">
                Kataster-Skizze
              </div>
            </div>
          </div>

          <div className="order-last flex min-w-0 basis-full flex-wrap items-center gap-2 sm:order-none sm:basis-0 sm:flex-1">
            <label className="flex min-w-[9rem] max-w-xs flex-1 items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
              Auftrag
              <input
                value={meta.auftrag}
                onChange={(e) => setMeta((m) => ({ ...m, auftrag: e.target.value }))}
                placeholder="z. B. Grenzfeststellung Nr. 42"
                className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--text)] outline-none focus:border-[var(--accent)]"
              />
            </label>
            <label className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
              Datum
              <input
                type="date"
                value={meta.datum}
                onChange={(e) => setMeta((m) => ({ ...m, datum: e.target.value }))}
                className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs text-[var(--text)] outline-none focus:border-[var(--accent)]"
              />
            </label>
          </div>

          <div className="ml-auto flex items-center gap-1">
            <IconButton label="NAS-Panel" active={panelOpen} onClick={() => setPanelOpen((v) => !v)}>
              <Map size={18} />
            </IconButton>
            <IconButton
              label="Neue Skizze"
              onClick={() => {
                if (history.items.length && !window.confirm('Skizze wirklich leeren? Das kann nicht rückgängig gemacht werden.')) return
                history.reset()
                setDraft(null)
                setPlotBox(null)
                setStatus('Skizze geleert')
              }}
            >
              <FilePlus2 size={18} />
            </IconButton>
            <IconButton label="PDF exportieren" onClick={runExportPdf}>
              <Download size={18} />
            </IconButton>
            <IconButton label="Projekt speichern (JSON)" onClick={runExportJson}>
              <FileJson size={18} />
            </IconButton>
            <IconButton label="Rückgängig" disabled={!history.canUndo} onClick={history.undo}>
              <Undo2 size={18} />
            </IconButton>
            <IconButton label="Wiederholen" disabled={!history.canRedo} onClick={history.redo}>
              <Redo2 size={18} />
            </IconButton>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="text-[var(--text-muted)]">Export-Ausschnitt:</span>
          <button
            type="button"
            onClick={() => setExportMode('view')}
            className={[
              'rounded-md px-2 py-1 font-medium',
              exportMode === 'view'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)]',
            ].join(' ')}
          >
            Aktuelle Ansicht
          </button>
          <button
            type="button"
            onClick={() => {
              setExportMode('plotbox')
              if (!plotBox) selectTool('plotbox')
            }}
            className={[
              'rounded-md px-2 py-1 font-medium',
              exportMode === 'plotbox'
                ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)]',
            ].join(' ')}
          >
            Plotbox{plotBox ? ' ✓' : ''}
          </button>
          {plotBox && (
            <button
              type="button"
              className="rounded-md px-2 py-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
              onClick={() => {
                setPlotBox(null)
                if (exportMode === 'plotbox') setExportMode('view')
                setStatus('Plotbox entfernt')
              }}
            >
              Plotbox löschen
            </button>
          )}
          <div className="ml-auto flex items-center gap-1">
            <IconButton label="Verkleinern" onClick={() => zoomBy(0.85)}>
              <ZoomOut size={18} />
            </IconButton>
            <IconButton label="Vergrößern" onClick={() => zoomBy(1.15)}>
              <ZoomIn size={18} />
            </IconButton>
            <button
              type="button"
              onClick={() => setShowGrid((v) => !v)}
              className={[
                'hidden rounded-lg px-2.5 py-1.5 text-xs font-medium sm:inline',
                showGrid
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)]',
              ].join(' ')}
            >
              Raster
            </button>
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <nav className="hidden h-full min-h-0 w-[4.25rem] shrink-0 flex-col items-center gap-1 overflow-y-auto overflow-x-hidden overscroll-contain border-r border-[var(--border)] bg-[var(--bg-elevated)] py-2 md:flex">
          <IconButton label="Karte schwenken (H)" active={tool === 'pan'} onClick={() => selectTool('pan')}>
            <Hand size={18} />
          </IconButton>
          <IconButton
            label="Auswählen / verschieben (V)"
            active={tool === 'select'}
            onClick={() => selectTool('select')}
          >
            <MousePointer2 size={18} />
          </IconButton>
          <IconButton label="Gebäude (G)" active={tool === 'building'} onClick={() => selectTool('building')}>
            <House size={18} />
          </IconButton>
          <IconButton label="Linie (L)" active={tool === 'line'} onClick={() => selectTool('line')}>
            <Minus size={18} />
          </IconButton>
          <IconButton
            label="Maß (M)"
            active={tool === 'measure'}
            onClick={() => selectTool('measure')}
          >
            <Ruler size={18} />
          </IconButton>
          <IconButton
            label="Hinweis / Nutzung (T)"
            active={tool === 'note'}
            onClick={() => selectTool('note')}
          >
            <Type size={18} />
          </IconButton>
          {selectedSketchId && (
            <IconButton
              label="Bearbeiten (Enter)"
              onClick={() => {
                const item = history.items.find((i) => i.id === selectedSketchId)
                if (item) openEditSketch(item)
              }}
            >
              <Pencil size={18} />
            </IconButton>
          )}
          <IconButton
            label="Plotbox (B)"
            active={tool === 'plotbox'}
            onClick={() => {
              selectTool('plotbox')
              setExportMode('plotbox')
            }}
          >
            <SquareDashed size={18} />
          </IconButton>
          <IconButton
            label="Info / Eigentümer (I)"
            active={tool === 'info'}
            onClick={() => selectTool('info')}
          >
            <Info size={18} />
          </IconButton>
          <IconButton
            label="Radierer (E)"
            active={tool === 'eraser'}
            onClick={() => selectTool('eraser')}
          >
            <Eraser size={18} />
          </IconButton>

          <div className="my-2 h-px w-8 bg-[var(--border)]" />

          <div className="flex flex-col items-center gap-2 px-1">
            {COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-label={c.label}
                title={c.label}
                onClick={() => setStyle((s) => ({ ...s, color: c.value }))}
                className="h-7 w-7 rounded-full border border-white/20"
                style={{
                  background: c.value,
                  outline: style.color === c.value ? '2px solid var(--accent)' : undefined,
                  outlineOffset: 2,
                }}
              />
            ))}
            <input
              type="range"
              min={1}
              max={8}
              step={0.5}
              value={style.width}
              aria-label="Strichstärke"
              onChange={(e) => setStyle((s) => ({ ...s, width: Number(e.target.value) }))}
              className="mt-2 w-10 accent-[var(--accent)]"
            />
          </div>

          <div className="my-2 h-px w-8 bg-[var(--border)]" />

          <button
            type="button"
            title="An Raster snappen"
            aria-pressed={snap.toGrid}
            onClick={() => setSnap((s) => ({ ...s, toGrid: !s.toGrid }))}
            className={[
              'flex h-12 w-14 flex-col items-center justify-center rounded-lg text-[10px] leading-tight',
              snap.toGrid ? 'tool-active' : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)]',
            ].join(' ')}
          >
            <Magnet size={16} />
            Raster
          </button>
          <button
            type="button"
            title="An Punkte snappen"
            aria-pressed={snap.toPoints}
            onClick={() => setSnap((s) => ({ ...s, toPoints: !s.toPoints }))}
            className={[
              'flex h-12 w-14 flex-col items-center justify-center rounded-lg text-[10px] leading-tight',
              snap.toPoints ? 'tool-active' : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)]',
            ].join(' ')}
          >
            <Brackets size={16} />
            Punkte
          </button>
          <label className="mt-1 flex flex-col items-center gap-0.5 text-[10px] text-[var(--text-muted)]">
            m
            <input
              type="number"
              min={0.1}
              max={50}
              step={0.5}
              value={snap.gridMeters}
              aria-label="Rasterweite in Metern"
              onChange={(e) =>
                setSnap((s) => ({ ...s, gridMeters: Math.max(0.1, Number(e.target.value) || 1) }))
              }
              className="w-12 rounded border border-[var(--border)] bg-[var(--bg)] px-1 py-0.5 text-center font-mono text-xs"
            />
          </label>
        </nav>

        <main className="relative min-w-0 flex-1">
          <div ref={stageRef} className="absolute inset-0">
            <SketchCanvas
              nas={nas}
              visibility={visibility}
              items={history.items}
              draft={draft}
              tool={tool}
              style={style}
              viewport={viewport}
              snap={snap}
              showGrid={showGrid}
              plotBox={plotBox}
              plotBoxDraft={plotBoxDraft}
              selectedSketchId={selectedSketchId}
              selected={selected}
              buildingPts={buildingPts}
              onBuildingTap={onBuildingTap}
              onViewportChange={setViewport}
              onCursorWorld={setCursor}
              onCommit={(item) =>
                history.setItems((prev) => [
                  ...prev,
                  ...(Array.isArray(item) ? item : [item]),
                ])
              }
              onDraftChange={setDraft}
              onEraseAt={eraseAt}
              onSelectSketch={(id) => {
                setSelectedSketchId(id)
                if (id) setStatus('Objekt gewählt – ziehen = verschieben, Werte oben in der Leiste ändern')
              }}
              onReplaceItems={history.replaceItems}
              onCommitMove={history.commitFrom}
              onRequestNote={(at) => setNoteDialog({ at, value: '' })}
              onRequestMeasure={(req) => {
                setMeasureValue(
                  req.suggestedMeters.toLocaleString('de-DE', { maximumFractionDigits: 2 }),
                )
                setMeasureDialog(req)
              }}
              onRequestEditSketch={openEditSketch}
              onPlotBoxChange={(box) => {
                setPlotBox(box)
                if (box) {
                  setExportMode('plotbox')
                  setStatus(
                    `Plotbox gesetzt: ${(box.maxX - box.minX).toFixed(1)} × ${(box.maxY - box.minY).toFixed(1)} m`,
                  )
                }
              }}
              onPlotBoxDraft={setPlotBoxDraft}
              onSelectFeature={(f) => {
                setSelected(f)
                setPanelOpen(true)
                if (f) {
                  setStatus(
                    f.owners.length
                      ? `${f.label || f.typeName}: ${f.owners.join(', ')}`
                      : f.label || f.typeName,
                  )
                } else {
                  setStatus('Kein Objekt an dieser Stelle')
                }
              }}
            />
          </div>
          {tool === 'select' && selItem && (
            <div className="absolute left-1/2 top-3 z-10 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-1.5 shadow-lg">
              <span className="px-1 text-xs text-[var(--text-muted)]">
                {selItem.groupId && history.items.some((i) => i.groupId === selItem.groupId && i.type === 'line' && i.role === 'building')
                  ? 'Gebäudeseite'
                  : selMeasure
                    ? 'Maß'
                    : selNote
                      ? 'Hinweis'
                      : 'Linie'}
              </span>
              {selMeasure && (
                <label className="flex items-center gap-1 text-sm text-[var(--text-muted)]">
                  <input
                    key={selMeasure.id}
                    defaultValue={selMeasure.text.replace(/\s*m\s*$/i, '')}
                    inputMode="decimal"
                    aria-label="Maß in Metern"
                    onFocus={(e) => e.target.select()}
                    onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                    onBlur={(e) => {
                      const label = parseMeasureInput(e.currentTarget.value)
                      if (label && label !== selMeasure.text) setMeasureText(selMeasure.id, label)
                    }}
                    className="w-24 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 font-mono text-base text-[var(--text)] outline-none focus:border-[var(--accent)]"
                  />
                  m
                </label>
              )}
              {selNote && (
                <input
                  key={selNote.id}
                  defaultValue={selNote.text}
                  aria-label="Hinweistext"
                  onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                  onBlur={(e) => {
                    const text = e.currentTarget.value.trim()
                    if (text && text !== selNote.text) {
                      history.setItems((prev) => prev.map((i) => (i.id === selNote.id && i.type === 'text' ? { ...i, text } : i)))
                      setStatus(`Hinweis geändert: ${text}`)
                    }
                  }}
                  className="w-44 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-1.5 text-base text-[var(--text)] outline-none focus:border-[var(--accent)]"
                />
              )}
              {COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-label={`Farbe ${c.label}`}
                  title={c.label}
                  onClick={() => setSelectedColor(c.value)}
                  className="h-8 w-8 shrink-0 rounded-full border border-white/20"
                  style={{
                    background: c.value,
                    outline: selItem.style.color === c.value ? '2px solid var(--accent)' : undefined,
                    outlineOffset: 2,
                  }}
                />
              ))}
              <IconButton label="Löschen (Entf)" onClick={deleteSelected}>
                <Trash2 size={18} />
              </IconButton>
            </div>
          )}
          {tool === 'building' && buildingPts.length > 0 && (
            <div className="absolute left-1/2 top-3 z-10 flex -translate-x-1/2 items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-1 shadow-lg">
              <span className="px-2 text-xs text-[var(--text-muted)]">{buildingPts.length} Ecken</span>
              <IconButton label="Letzte Ecke zurück" onClick={() => setBuildingPts((pts) => pts.slice(0, -1))}>
                <Undo2 size={18} />
              </IconButton>
              <IconButton label="Abbrechen" onClick={() => setBuildingPts([])}>
                <X size={18} />
              </IconButton>
              <button
                type="button"
                disabled={buildingPts.length < 3}
                onClick={() => finishBuilding()}
                className="flex h-11 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-sm font-semibold text-[var(--accent-text)] disabled:opacity-40"
              >
                <Check size={18} /> Fertig
              </button>
            </div>
          )}
        </main>

        {panelOpen && (
          <div className="absolute inset-y-0 right-0 z-20 w-[min(100%,340px)] md:static md:z-0 md:w-auto">
            <NasPanel
              nas={nas}
              visibility={visibility}
              selected={selected}
              scaleDenominator={scaleDenominator}
              busy={busy}
              error={error}
              onClose={() => setPanelOpen(false)}
              onImportFiles={onImportFiles}
              onClearNas={clearNas}
              onVisibilityChange={setVisibility}
              onFit={fitView}
              onFitAntrag={fitAntrag}
              onScaleDenominator={setScaleDenominator}
              onApplyScale={applyScale}
              onClearSelection={() => setSelected(null)}
            />
          </div>
        )}
      </div>

      <nav className="flex shrink-0 items-center gap-1 overflow-x-auto border-t border-[var(--border)] bg-[var(--bg-elevated)] px-2 py-1.5 md:hidden pb-[calc(0.35rem+var(--safe-bottom))]">
        <IconButton label="Schwenken" active={tool === 'pan'} onClick={() => selectTool('pan')}>
          <Hand size={18} />
        </IconButton>
        <IconButton label="Auswählen" active={tool === 'select'} onClick={() => selectTool('select')}>
          <MousePointer2 size={18} />
        </IconButton>
        <IconButton label="Gebäude" active={tool === 'building'} onClick={() => selectTool('building')}>
          <House size={18} />
        </IconButton>
        <IconButton label="Linie" active={tool === 'line'} onClick={() => selectTool('line')}>
          <Minus size={18} />
        </IconButton>
        <IconButton label="Maß" active={tool === 'measure'} onClick={() => selectTool('measure')}>
          <Ruler size={18} />
        </IconButton>
        <IconButton label="Hinweis" active={tool === 'note'} onClick={() => selectTool('note')}>
          <Type size={18} />
        </IconButton>
        <IconButton
          label="Plotbox"
          active={tool === 'plotbox'}
          onClick={() => {
            selectTool('plotbox')
            setExportMode('plotbox')
          }}
        >
          <SquareDashed size={18} />
        </IconButton>
        <IconButton label="Info" active={tool === 'info'} onClick={() => selectTool('info')}>
          <Info size={18} />
        </IconButton>
        <IconButton label="Radierer" active={tool === 'eraser'} onClick={() => selectTool('eraser')}>
          <Eraser size={18} />
        </IconButton>
        {COLORS.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-label={c.label}
            onClick={() => setStyle((s) => ({ ...s, color: c.value }))}
            className="h-8 w-8 shrink-0 rounded-full border border-white/20"
            style={{
              background: c.value,
              outline: style.color === c.value ? '2px solid var(--accent)' : undefined,
              outlineOffset: 2,
            }}
          />
        ))}
      </nav>

      <footer className="flex h-8 shrink-0 items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--bg)] px-3 text-[11px] text-[var(--text-muted)]">
        <span className="truncate">{status}</span>
        <span className="hidden font-mono sm:inline">
          {cursor ? `X ${cursor.x.toFixed(2)} · Y ${cursor.y.toFixed(2)}` : 'Koordinaten —'}
        </span>
        <span className="font-mono">{formatScale(viewport.scale)}</span>
        {draft?.type === 'line' && (
          <span className="text-[var(--accent)]">
            {formatMeters(Math.hypot(draft.b.x - draft.a.x, draft.b.y - draft.a.y))}
          </span>
        )}
      </footer>

      {noteDialog && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/45 p-4">
          <form
            className="w-full max-w-sm rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-4 shadow-xl"
            onSubmit={(e) => {
              e.preventDefault()
              const value = noteDialog.value.trim()
              if (!value) {
                setNoteDialog(null)
                return
              }
              if (noteDialog.editId) {
                history.setItems((prev) =>
                  prev.map((it) =>
                    it.id === noteDialog.editId && it.type === 'text'
                      ? { ...it, text: value }
                      : it,
                  ),
                )
                setStatus(`Hinweis geändert: ${value}`)
              } else {
                history.setItems((prev) => [
                  ...prev,
                  {
                    id: uid(),
                    type: 'text',
                    at: noteDialog.at,
                    text: value,
                    fontSize: 13,
                    style: { ...style },
                    role: 'note',
                  },
                ])
                setStatus(`Hinweis gesetzt: ${value}`)
              }
              setNoteDialog(null)
            }}
          >
            <h3 className="mb-2 text-sm font-semibold">
              {noteDialog.editId ? 'Hinweis bearbeiten' : 'Hinweis / Nutzung'}
            </h3>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {NOTE_PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  className="rounded-md bg-[var(--bg-panel)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                  onClick={() => setNoteDialog({ ...noteDialog, value: p })}
                >
                  {p}
                </button>
              ))}
              {placeholders.map((ph, idx) =>
                ph ? (
                  <button
                    key={`ph-${idx}`}
                    type="button"
                    className="rounded-md border border-dashed border-[var(--border-strong)] px-2.5 py-1 text-xs hover:border-[var(--accent)]"
                    onClick={() => setNoteDialog({ ...noteDialog, value: ph })}
                  >
                    {ph}
                  </button>
                ) : null,
              )}
            </div>
            <details className="mb-3 text-xs text-[var(--text-muted)]">
              <summary className="cursor-pointer select-none">Eigene Vorlagen</summary>
              <div className="mt-2 grid grid-cols-2 gap-2">
              <input
                value={placeholders[0]}
                onChange={(e) => setPlaceholders([e.target.value, placeholders[1]])}
                placeholder="Platzhalter 1"
                className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs outline-none focus:border-[var(--accent)]"
              />
              <input
                value={placeholders[1]}
                onChange={(e) => setPlaceholders([placeholders[0], e.target.value])}
                placeholder="Platzhalter 2"
                className="rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-1 text-xs outline-none focus:border-[var(--accent)]"
              />
              </div>
            </details>
            <textarea
              autoFocus
              rows={2}
              value={noteDialog.value}
              onChange={(e) => setNoteDialog({ ...noteDialog, value: e.target.value })}
              className="mb-3 w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
              placeholder="Text wählen oder eintippen…"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="rounded-md px-3 py-1.5 text-sm text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
                onClick={() => setNoteDialog(null)}
              >
                Abbrechen
              </button>
              <button
                type="submit"
                className="rounded-md bg-[var(--accent)] px-3 py-1.5 text-sm font-semibold text-[var(--accent-text)]"
              >
                {noteDialog.editId ? 'Speichern' : 'Setzen'}
              </button>
            </div>
          </form>
        </div>
      )}

      {measureDialog && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/45 p-4">
          <form
            className="w-full max-w-xs rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-4 shadow-xl"
            onSubmit={(e) => {
              e.preventDefault()
              const label = parseMeasureInput(measureValue) || formatMeasureLabel(measureDialog.suggestedMeters)
              if (measureDialog.editId) {
                setMeasureText(measureDialog.editId, label)
              } else {
                const groupId = uid()
                const mid = {
                  x: (measureDialog.a.x + measureDialog.b.x) / 2,
                  y: (measureDialog.a.y + measureDialog.b.y) / 2,
                }
                history.setItems((prev) => [
                  ...prev,
                  {
                    id: uid(),
                    type: 'line',
                    a: measureDialog.a,
                    b: measureDialog.b,
                    style: { ...measureDialog.style },
                    role: 'measure',
                    groupId,
                  },
                  {
                    id: uid(),
                    type: 'text',
                    at: mid,
                    text: label,
                    fontSize: 13,
                    style: { ...measureDialog.style },
                    role: 'measure',
                    along: { a: measureDialog.a, b: measureDialog.b },
                    groupId,
                  },
                ])
                setStatus(`Maß gesetzt: ${label}`)
              }
              setMeasureDialog(null)
            }}
          >
            <h3 className="mb-1 text-sm font-semibold">
              {measureDialog.editId ? 'Maß bearbeiten' : 'Maß eingeben'}
            </h3>
            <p className="mb-3 text-xs text-[var(--text-muted)]">
              Vorschlag:{' '}
              {formatMeasureLabel(measureDialog.suggestedMeters)} – Wert anpassen und bestätigen.
            </p>
            <div className="mb-3 flex items-center gap-2">
              <input
                autoFocus
                value={measureValue}
                onChange={(e) => setMeasureValue(e.target.value)}
                onFocus={(e) => e.target.select()}
                className="w-full rounded-md border border-[var(--border)] bg-[var(--bg)] px-3 py-2 font-mono text-lg outline-none focus:border-[var(--accent)]"
                inputMode="decimal"
                placeholder="z. B. 12,34"
              />
              <span className="text-sm text-[var(--text-muted)]">m</span>
            </div>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {[
                measureDialog.suggestedMeters,
                Math.round(measureDialog.suggestedMeters * 10) / 10,
                Math.round(measureDialog.suggestedMeters),
              ]
                .filter((v, i, arr) => arr.indexOf(v) === i && v > 0)
                .map((v) => (
                  <button
                    key={v}
                    type="button"
                    className="rounded-md bg-[var(--bg-panel)] px-2 py-1 font-mono text-xs hover:bg-[var(--accent-soft)]"
                    onClick={() =>
                      setMeasureValue(v.toLocaleString('de-DE', { maximumFractionDigits: 2 }))
                    }
                  >
                    {v.toLocaleString('de-DE', { maximumFractionDigits: 2 })}
                  </button>
                ))}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="rounded-md px-3 py-1.5 text-sm text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
                onClick={() => setMeasureDialog(null)}
              >
                Abbrechen
              </button>
              <button
                type="submit"
                className="rounded-md bg-[var(--accent)] px-3 py-1.5 text-sm font-semibold text-[var(--accent-text)]"
              >
                {measureDialog.editId ? 'Speichern' : 'Übernehmen'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
