import { emptyBounds, expandBounds, isValidBounds } from '../geometry'
import type { NasDocument, NasFeature, NasFeatureKind, Point } from '../../types'
import { styleForTypeName } from './hatchCatalog'

function localName(node: Element): string {
  const raw = node.localName || node.nodeName || ''
  return raw.includes(':') ? raw.replace(/^.*:/, '') : raw
}

function textOf(el: Element | null): string {
  return (el?.textContent || '').trim()
}

function findChildByLocalName(root: Element, name: string, deep = true): Element | null {
  const lower = name.toLowerCase()
  const list = deep ? (Array.from(root.querySelectorAll('*')) as Element[]) : (Array.from(root.children) as Element[])
  for (const el of list) {
    if (localName(el).toLowerCase() === lower) return el
  }
  return null
}

function oidOf(el: Element): string {
  const gmlId = el.getAttribute('gml:id') || el.getAttribute('id') || ''
  const ident = findChildByLocalName(el, 'identifier')
  const urn = textOf(ident)
  if (urn.includes('oid:')) return urn.split('oid:').pop() || gmlId
  return gmlId
}

function hrefOid(value: string | null): string | null {
  if (!value) return null
  const m = value.match(/oid:([^"'\s]+)/)
  return m ? m[1] : value.replace(/^urn:adv:oid:/, '')
}

function parseNums(text: string): number[] {
  return text
    .trim()
    .split(/[\s,]+/)
    .map(Number)
    .filter((n) => Number.isFinite(n))
}

function parsePosList(text: string): Point[] {
  const nums = parseNums(text)
  const points: Point[] = []
  if (nums.length >= 4 && nums.length % 3 === 0 && looksLike3d(nums)) {
    for (let i = 0; i + 2 < nums.length; i += 3) points.push({ x: nums[i], y: nums[i + 1] })
  } else {
    for (let i = 0; i + 1 < nums.length; i += 2) points.push({ x: nums[i], y: nums[i + 1] })
  }
  return points
}

function looksLike3d(nums: number[]): boolean {
  let elevLike = 0
  for (let i = 2; i < Math.min(nums.length, 30); i += 3) {
    if (Math.abs(nums[i]) < 5000) elevLike += 1
  }
  return elevLike >= 2
}

function pushUnique(points: Point[], p: Point) {
  const last = points[points.length - 1]
  if (last && Math.hypot(last.x - p.x, last.y - p.y) < 1e-6) return
  points.push(p)
}

/** ALKIS: Surface/Ring aus vielen 2-Punkt-Segmenten zusammensetzen */
function collectRingFromElement(ringEl: Element): Point[] {
  const points: Point[] = []
  const walk = (el: Element) => {
    const name = localName(el).toLowerCase()
    if (name === 'poslist' || name === 'coordinates') {
      for (const p of parsePosList(textOf(el))) pushUnique(points, p)
      return
    }
    if (name === 'pos') {
      for (const p of parsePosList(textOf(el))) pushUnique(points, p)
      return
    }
    for (const child of Array.from(el.children)) walk(child as Element)
  }
  walk(ringEl)
  return points
}

function collectGeometry(root: Element): {
  rings: Point[][]
  holes: Point[][]
  lines: Point[][]
  points: Point[]
} {
  const rings: Point[][] = []
  const holes: Point[][] = []
  const lines: Point[][] = []
  const points: Point[] = []

  const walk = (el: Element) => {
    const name = localName(el)

    if (/^(Ring|LinearRing)$/i.test(name)) {
      const pts = collectRingFromElement(el)
      if (pts.length >= 2) {
        const parent = el.parentElement ? localName(el.parentElement) : ''
        if (/interior/i.test(parent)) holes.push(pts)
        else rings.push(pts)
      }
      return
    }

    if (/^(LineString|Curve)$/i.test(name) && !el.querySelector('Ring, LinearRing')) {
      // standalone curves (e.g. AP_LPO) – only if not inside a Ring (already handled)
      let insideRing = false
      let p: Element | null = el.parentElement
      while (p) {
        if (/^(Ring|LinearRing)$/i.test(localName(p))) {
          insideRing = true
          break
        }
        p = p.parentElement
      }
      if (!insideRing) {
        const pts = collectRingFromElement(el)
        if (pts.length >= 2) lines.push(pts)
      }
      return
    }

    if (/^Point$/i.test(name)) {
      const pts = collectRingFromElement(el)
      points.push(...pts)
      return
    }

    // Direct pos under feature without Point wrapper
    if (name.toLowerCase() === 'pos' && el.parentElement && localName(el.parentElement) === 'position') {
      points.push(...parsePosList(textOf(el)))
      return
    }

    for (const child of Array.from(el.children)) walk(child as Element)
  }

  walk(root)

  // Fallback: any leftover posLists not captured as rings (simple polygons)
  if (!rings.length && !lines.length && !points.length) {
    for (const el of Array.from(root.querySelectorAll('*')) as Element[]) {
      if (!/^(posList|coordinates|pos)$/i.test(localName(el))) continue
      const pts = parsePosList(textOf(el))
      if (pts.length === 1) points.push(pts[0])
      else if (pts.length > 2) rings.push(pts)
      else if (pts.length === 2) lines.push(pts)
    }
  }

  return { rings, holes, lines, points }
}

function collectProperties(el: Element, depth = 0): Record<string, string> {
  const out: Record<string, string> = {}
  if (depth > 6) return out
  for (const child of Array.from(el.children)) {
    const c = child as Element
    const name = localName(c)
    if (
      /^(Multi|Polygon|Surface|Curve|Point|Line|Ring|LinearRing|pos|coordinates|patches|PolygonPatch|exterior|interior|segments|LineStringSegment|curveMember|identifier|lebenszeitintervall|modellart|qualitaetsangaben|herkunft)/i.test(
        name,
      )
    ) {
      continue
    }
    if (c.children.length && depth < 4) {
      // flurstuecksnummer zaehler/nenner specially
      if (/flurstuecksnummer/i.test(name)) {
        const z = textOf(findChildByLocalName(c, 'zaehler'))
        const n = textOf(findChildByLocalName(c, 'nenner'))
        if (z) out.zaehler = z
        if (n) out.nenner = n
        if (z) out.flurstuecksnummer = n ? `${z}/${n}` : z
      }
      Object.assign(out, collectProperties(c, depth + 1))
      continue
    }
    const value = textOf(c)
    if (value && value.length < 200 && !value.includes('\n')) out[name] = value
  }

  // xlink attributes of interest
  for (const child of Array.from(el.children)) {
    const c = child as Element
    const name = localName(c)
    const href = c.getAttribute('xlink:href') || c.getAttributeNS('http://www.w3.org/1999/xlink', 'href')
    if (href && /^(istGebucht|benennt|istBestandteilVon|istTeilVon|weistAuf|hat|dientZurDarstellungVon)$/i.test(name)) {
      const oid = hrefOid(href)
      if (oid) out[`xlink:${name}`] = oid
    }
  }

  return out
}

function collectXlinks(el: Element): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const child of Array.from(el.querySelectorAll('*'))) {
    const c = child as Element
    const href = c.getAttribute('xlink:href') || c.getAttributeNS('http://www.w3.org/1999/xlink', 'href')
    if (!href) continue
    const oid = hrefOid(href)
    if (!oid) continue
    const name = localName(c)
    if (!out[name]) out[name] = []
    out[name].push(oid)
  }
  return out
}

function isFeatureElement(el: Element): boolean {
  const name = localName(el)
  return /^(AX_|AP_|AA_)/.test(name) && !/^(AA_Modellart|AA_Lebenszeitintervall|AA_Fachdaten|AX_DQ|AX_Datenerhebung|AX_Anteil|AX_Flurstuecksnummer|AX_Gemeindekennzeichen|AX_Gemarkung_Schluessel|AX_Dienststelle_Schluessel|AX_Buchungsblattbezirk_Schluessel|AX_Post|AX_FOLGEVA|AA_Empfaenger|AA_Koordinaten)/.test(name)
}

function allElements(root: ParentNode): Element[] {
  return Array.from(root.querySelectorAll('*')) as Element[]
}

function unwrapMembers(doc: Document): Element[] {
  const out: Element[] = []
  for (const el of allElements(doc)) {
    const name = localName(el)
    if (name === 'member' || name === 'featureMember') {
      for (const child of Array.from(el.children)) {
        if (isFeatureElement(child as Element)) out.push(child as Element)
      }
    }
  }
  if (out.length) return out

  // Fallback: scan for AX_/AP_
  for (const el of allElements(doc)) {
    if (!isFeatureElement(el)) continue
    if (el.parentElement && /member/i.test(localName(el.parentElement))) continue
    out.push(el)
  }
  return out
}

function detectCrs(doc: Document): string | undefined {
  const hrefs: string[] = []
  for (const el of allElements(doc)) {
    if (localName(el) !== 'crs') continue
    const href =
      el.getAttribute('xlink:href') ||
      el.getAttributeNS('http://www.w3.org/1999/xlink', 'href')
    if (href) hrefs.push(href)
  }
  const preferred =
    hrefs.find((h) => /UTM|25832|25833|EPSG/i.test(h)) || hrefs[0]
  if (preferred) return preferred.replace(/^urn:adv:crs:/, '')
  for (const el of allElements(doc)) {
    const srs = el.getAttribute('srsName')
    if (srs) return srs
  }
  return undefined
}

type RawFeature = {
  el: Element
  id: string
  typeName: string
  props: Record<string, string>
  xlinks: Record<string, string[]>
  rings: Point[][]
  holes: Point[][]
  lines: Point[][]
  points: Point[]
}

function personName(props: Record<string, string>): string | null {
  const nach = props.nachnameOderFirma || props.nachname
  const vor = props.vorname
  if (nach && vor) return `${vor} ${nach}`
  if (nach) return nach
  return null
}

export function parseNasXml(xmlText: string, fileName: string): NasDocument {
  const parser = new DOMParser()
  const doc = parser.parseFromString(xmlText, 'application/xml')
  if (doc.querySelector('parsererror')) {
    throw new Error('NAS/XML konnte nicht gelesen werden. Bitte eine gültige NAS-Datei wählen.')
  }

  const members = unwrapMembers(doc)
  const rawById = new Map<string, RawFeature>()
  const stats: Record<string, number> = {}

  for (const el of members) {
    const typeName = localName(el)
    stats[typeName] = (stats[typeName] || 0) + 1
    const id = oidOf(el) || `${typeName}-${rawById.size}`
    const props = collectProperties(el)
    const xlinks = collectXlinks(el)
    const { rings, holes, lines, points } = collectGeometry(el)
    rawById.set(id, { el, id, typeName, props, xlinks, rings, holes, lines, points })
  }

  // Punktorte an Grenz-/Vermessungspunkte hängen
  for (const raw of rawById.values()) {
    if (!/^AX_Punktort/i.test(raw.typeName)) continue
    const targets = raw.xlinks.istTeilVon || []
    for (const tid of targets) {
      const target = rawById.get(tid)
      if (!target) continue
      target.points.push(...raw.points)
    }
  }

  // Eigentümer-Kette: Person <- Namensnummer <- Buchungsblatt <- Buchungsstelle <- Flurstueck
  const personById = new Map<string, string>()
  for (const raw of rawById.values()) {
    if (raw.typeName !== 'AX_Person') continue
    const name = personName(raw.props)
    if (name) personById.set(raw.id, name)
  }

  const ownersByBlatt = new Map<string, string[]>()
  for (const raw of rawById.values()) {
    if (raw.typeName !== 'AX_Namensnummer') continue
    const blattIds = raw.xlinks.istBestandteilVon || []
    const personIds = raw.xlinks.benennt || []
    for (const blatt of blattIds) {
      if (!ownersByBlatt.has(blatt)) ownersByBlatt.set(blatt, [])
      const list = ownersByBlatt.get(blatt)!
      for (const pid of personIds) {
        const n = personById.get(pid)
        if (n && !list.includes(n)) list.push(n)
      }
    }
  }

  const blattByStelle = new Map<string, string>()
  for (const raw of rawById.values()) {
    if (raw.typeName !== 'AX_Buchungsstelle') continue
    const blatt = raw.xlinks.istBestandteilVon?.[0]
    if (blatt) blattByStelle.set(raw.id, blatt)
  }

  const ownersByFlurstueck = new Map<string, string[]>()
  for (const raw of rawById.values()) {
    if (raw.typeName !== 'AX_Flurstueck') continue
    const stelle = raw.xlinks.istGebucht?.[0]
    const blatt = stelle ? blattByStelle.get(stelle) : undefined
    const owners = blatt ? ownersByBlatt.get(blatt) || [] : []
    ownersByFlurstueck.set(raw.id, owners)
  }

  // Hausnummern aus LagebezeichnungMitHausnummer (für Gebäude.zeigtAuf)
  const hausByLageId = new Map<string, string>()
  for (const raw of rawById.values()) {
    if (raw.typeName !== 'AX_LagebezeichnungMitHausnummer') continue
    if (raw.props.hausnummer) hausByLageId.set(raw.id, raw.props.hausnummer)
  }

  const features: NasFeature[] = []
  const people: string[] = [...personById.values()]
  const bounds = emptyBounds()

  for (const raw of rawById.values()) {
    // Hilfsobjekte ohne Kartenbedeutung überspringen
    // GeoreferenzierteGebaeudeadresse behalten wir (Punkt + Hausnummer)
    if (
      /^(AX_Person|AX_Namensnummer|AX_Buchungsstelle|AX_Buchungsblatt|AX_Anschrift|AX_Punktort|AX_Dienststelle|AX_Gemarkung|AX_Bundesland|AX_Buchungsblattbezirk|AX_Bestandsdatenauszug|AX_Lagebezeichnung|AX_LagebezeichnungMitHausnummer|AX_LagebezeichnungOhneHausnummer|AX_LagebezeichnungKatalogeintrag|AX_Bewertung|AX_Klassifizierung)/i.test(
        raw.typeName,
      )
    ) {
      continue
    }

    let { rings, holes, lines, points } = raw

    if (!rings.length && !holes.length && !lines.length && !points.length) continue

    for (const ring of rings) expandBounds(bounds, ring)
    for (const ring of holes) expandBounds(bounds, ring)
    for (const line of lines) expandBounds(bounds, line)
    expandBounds(bounds, points)

    const style = styleForTypeName(raw.typeName)
    const owners =
      raw.typeName === 'AX_Flurstueck' ? ownersByFlurstueck.get(raw.id) || [] : []

    const isPointKind =
      style.kind === 'boundary' ||
      style.kind === 'buildingPoint' ||
      style.kind === 'surveyPoint'

    let label: string | undefined
    // Vermessungspunkte: Punktkennung hat Vorrang
    if (isPointKind && raw.props.punktkennung) {
      label = shortPunktkennung(raw.props.punktkennung)
    } else if (raw.typeName === 'AX_GeoreferenzierteGebaeudeadresse' && raw.props.hausnummer) {
      label = raw.props.hausnummer
    } else if (raw.props.flurstuecksnummer) label = raw.props.flurstuecksnummer
    else if (raw.props.zaehler)
      label = raw.props.nenner ? `${raw.props.zaehler}/${raw.props.nenner}` : raw.props.zaehler
    else if (raw.props.punktkennung) label = shortPunktkennung(raw.props.punktkennung)
    else if (raw.props.hausnummer) label = raw.props.hausnummer
    else if (raw.typeName === 'AP_PTO' && raw.props.art) label = raw.props.art
    else if (raw.props.name) label = raw.props.name

    // Gebäude: Hausnummer über zeigtAuf → LagebezeichnungMitHausnummer
    if (raw.typeName === 'AX_Gebaeude') {
      const lageIds = raw.xlinks.zeigtAuf || []
      for (const lid of lageIds) {
        const hn = hausByLageId.get(lid)
        if (hn) {
          label = hn
          raw.props.hausnummer = hn
          break
        }
      }
    }

    features.push({
      id: raw.id,
      typeName: raw.typeName,
      kind: style.kind as NasFeatureKind,
      label,
      owners,
      isMarker: isPointKind,
      rings,
      holes,
      points,
      lines,
      properties: {
        ...raw.props,
        ...(owners.length ? { eigentuemer: owners.join(', ') } : {}),
      },
      fill: style.fill,
      stroke: style.stroke,
      hatch: style.hatch,
      hatchColor: style.hatchColor,
      hatchSpacing: style.hatchSpacing,
      lineWidth: style.lineWidth,
    })
  }

  if (!features.length || !isValidBounds(bounds)) {
    throw new Error(
      'Keine darstellbaren Geometrien gefunden. Erwartet wird ein ALKIS-NAS-Bestandsdatenauszug mit Surface/Point-Geometrie.',
    )
  }

  if (bounds.maxX - bounds.minX < 1e-3) {
    bounds.minX -= 1
    bounds.maxX += 1
  }
  if (bounds.maxY - bounds.minY < 1e-3) {
    bounds.minY -= 1
    bounds.maxY += 1
  }

  return {
    fileName,
    features,
    people,
    bounds,
    crsHint: detectCrs(doc),
    stats,
  }
}

/** Lange Punktkennungen kürzen (Ende behalten – oft laufende Nr.) */
function shortPunktkennung(raw: string): string {
  const t = raw.trim()
  if (t.length <= 10) return t
  // typisch: führende Nullen / Gebietscode → letzte sinnvollen Zeichen
  const trimmed = t.replace(/^0+/, '')
  if (trimmed.length <= 10) return trimmed || t
  return `…${t.slice(-8)}`
}

export function summarizeNas(doc: NasDocument) {
  const counts: Record<NasFeatureKind, number> = {
    parcel: 0,
    building: 0,
    landuse: 0,
    road: 0,
    water: 0,
    boundary: 0,
    buildingPoint: 0,
    surveyPoint: 0,
    label: 0,
    other: 0,
  }
  for (const f of doc.features) counts[f.kind] += 1
  return counts
}

export function hitTestFeature(doc: NasDocument, world: Point, maxDist: number): NasFeature | null {
  let bestPoint: NasFeature | null = null
  let bestDist = maxDist

  // Vermessungspunkte zuerst (Grenz-, Gebäude-, Aufnahme…)
  const pointOrder: NasFeatureKind[] = ['boundary', 'buildingPoint', 'surveyPoint', 'label']
  for (const kind of pointOrder) {
    for (const f of doc.features) {
      if (f.kind !== kind) continue
      for (const p of f.points) {
        const d = Math.hypot(p.x - world.x, p.y - world.y)
        if (d < bestDist) {
          bestDist = d
          bestPoint = f
        }
      }
    }
  }
  if (bestPoint) return bestPoint

  const ringPriority: NasFeatureKind[] = [
    'building',
    'parcel',
    'water',
    'road',
    'landuse',
    'other',
    'label',
  ]
  for (const kind of ringPriority) {
    for (const f of doc.features) {
      if (f.kind !== kind) continue
      for (const ring of f.rings) {
        if (pointInRing(world, ring)) return f
      }
    }
  }
  return null
}

function pointInRing(p: Point, ring: Point[]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x
    const yi = ring[i].y
    const xj = ring[j].x
    const yj = ring[j].y
    const intersect =
      yi > p.y !== yj > p.y && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi + 1e-12) + xi
    if (intersect) inside = !inside
  }
  return inside
}
