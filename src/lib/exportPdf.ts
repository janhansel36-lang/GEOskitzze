import { jsPDF } from 'jspdf'
import type { NasDocument, NasLayerVisibility, ProjectMeta, SketchItem, Viewport, WorldBounds } from '../types'
import { fitBoundsToView, isValidBounds } from './geometry'
import { drawNasFeatures, drawSketchItems, drawNorthArrow, drawScaleBar } from './render'

export async function exportSketchPdf(options: {
  nas: NasDocument | null
  visibility: NasLayerVisibility
  items: SketchItem[]
  meta: ProjectMeta
  /** Weltausschnitt – Ansicht oder Plotbox */
  extent: WorldBounds
  extentLabel?: string
}): Promise<void> {
  const { nas, visibility, items, meta, extent, extentLabel = 'Ausschnitt' } = options
  if (!isValidBounds(extent) || extent.maxX - extent.minX < 0.05 || extent.maxY - extent.minY < 0.05) {
    throw new Error('Export-Ausschnitt ist zu klein oder ungültig.')
  }

  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const pageW = pdf.internal.pageSize.getWidth()
  const pageH = pdf.internal.pageSize.getHeight()
  const margin = 10
  const headerH = 14
  const mapW = pageW - margin * 2
  const mapH = pageH - margin * 2 - headerH

  const pxW = Math.round(mapW * 8)
  const pxH = Math.round(mapH * 8)
  const canvas = document.createElement('canvas')
  canvas.width = pxW
  canvas.height = pxH
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas nicht verfügbar')

  ctx.fillStyle = '#f4f1ea'
  ctx.fillRect(0, 0, pxW, pxH)

  const vp: Viewport = fitBoundsToView(extent, pxW, pxH, 24)
  if (nas) {
    drawNasFeatures(ctx, nas.features, visibility, vp, {
      paper: true,
      viewW: pxW,
      viewH: pxH,
    })
  }

  drawSketchItems(ctx, items, vp)
  drawNorthArrow(ctx, pxW - 72, 72, 1.4, '#111111')
  drawScaleBar(ctx, 48, pxH - 48, vp.scale, '#111111')

  // Rahmen des Ausschnitts (dünn)
  ctx.save()
  ctx.strokeStyle = '#111111'
  ctx.lineWidth = 1
  ctx.strokeRect(0.5, 0.5, pxW - 1, pxH - 1)
  ctx.restore()

  const dataUrl = canvas.toDataURL('image/jpeg', 0.92)

  const auftrag = meta.auftrag.trim() || 'GEOskizzen'
  const datum = formatDatumDe(meta.datum)
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(12)
  pdf.setTextColor(20)
  pdf.text(`Auftrag: ${auftrag}`, margin, 8)
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(9)
  pdf.setTextColor(60)
  // Karte liegt mit 8 px/mm im PDF → 1 m Natur = vp.scale/8 mm Papier
  const scaleDenominator = Math.round(8000 / vp.scale)
  pdf.text(`Datum: ${datum} · Maßstab ca. 1:${scaleDenominator.toLocaleString('de-DE')}`, margin, 13)
  const rightInfo = nas
    ? `${nas.fileName}${nas.crsHint ? ` · ${nas.crsHint}` : ''} · ${nas.features.length} Objekte`
    : 'Ohne NAS-Hintergrund'
  pdf.text(rightInfo, pageW - margin, 8, { align: 'right' })
  const measures = items.filter((i) => i.type === 'text' && i.role === 'measure').length
  const notes = items.filter((i) => i.type === 'text' && i.role === 'note').length
  pdf.text(
    `${extentLabel} · ${items.length} Elemente · ${measures} Maße · ${notes} Hinweise`,
    pageW - margin,
    13,
    { align: 'right' },
  )

  pdf.setDrawColor(180)
  pdf.setLineWidth(0.2)
  pdf.line(margin, margin + headerH - 2, pageW - margin, margin + headerH - 2)

  pdf.addImage(dataUrl, 'JPEG', margin, margin + headerH, mapW, mapH)

  const fileBase = sanitize(meta.auftrag.trim() || nas?.fileName || 'geoskizzen')
  pdf.save(`${fileBase}_${meta.datum || 'export'}.pdf`)
}

function formatDatumDe(iso: string): string {
  if (!iso) return '—'
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (m) return `${m[3]}.${m[2]}.${m[1]}`
  try {
    return new Date(iso).toLocaleDateString('de-DE')
  } catch {
    return iso
  }
}

function sanitize(name: string) {
  return name.replace(/[^\w\-äöüÄÖÜß]+/gi, '_').slice(0, 80) || 'geoskizzen'
}
