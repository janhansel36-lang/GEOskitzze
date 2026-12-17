export type Point = { x: number; y: number }

export type Tool =
  | 'pan'
  | 'select'
  | 'line'
  | 'measure'
  | 'note'
  | 'eraser'
  | 'info'
  | 'plotbox'
  | 'building'

/** Weltkoordinaten-Ausschnitt für PDF/JSON-Export */
export type WorldBounds = {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export type ExportExtentMode = 'view' | 'plotbox'

export type TextRole = 'measure' | 'note'

export type NasFeatureKind =
  | 'parcel'
  | 'building'
  | 'landuse'
  | 'road'
  | 'water'
  | 'boundary' // Grenzpunkte
  | 'buildingPoint' // Gebäude- / Bauwerkspunkte
  | 'surveyPoint' // Aufnahme- / Sicherungs- / Vermessungspunkte
  | 'label'
  | 'other'

export const SURVEY_POINT_KINDS: NasFeatureKind[] = [
  'boundary',
  'buildingPoint',
  'surveyPoint',
]

export function isSurveyPointKind(kind: NasFeatureKind): boolean {
  return kind === 'boundary' || kind === 'buildingPoint' || kind === 'surveyPoint'
}

export type HatchPattern =
  | 'none'
  | 'solid'
  | 'diag'
  | 'diag-back'
  | 'cross'
  | 'horiz'
  | 'vert'
  | 'dots'

export type NasRing = Point[]

export type NasFeature = {
  id: string
  typeName: string
  kind: NasFeatureKind
  label?: string
  owners: string[]
  isMarker: boolean
  rings: NasRing[]
  holes: NasRing[]
  points: Point[]
  lines: Point[][]
  properties: Record<string, string>
  fill: string
  stroke: string
  hatch: HatchPattern
  hatchColor: string
  hatchSpacing: number
  lineWidth: number
}

export type NasLayerVisibility = Record<NasFeatureKind, boolean>

export type NasDocument = {
  fileName: string
  features: NasFeature[]
  people: string[]
  bounds: { minX: number; minY: number; maxX: number; maxY: number }
  crsHint?: string
  stats: Record<string, number>
}

export type StrokeStyle = {
  color: string
  width: number
}

export type LineStroke = {
  id: string
  type: 'line'
  a: Point
  b: Point
  style: StrokeStyle
  /** Messlinie (gestrichelt), Gebäudeseite oder normale Zeichnung */
  role?: 'measure' | 'sketch' | 'building'
  /** Verknüpft Maßlinie + Maßtext beim Verschieben */
  groupId?: string
}

export type TextStroke = {
  id: string
  type: 'text'
  at: Point
  text: string
  fontSize: number
  style: StrokeStyle
  role: TextRole
  /** Maß: Text folgt der Richtung dieser Linie (Weltkoordinaten) */
  along?: { a: Point; b: Point }
  /** Gebäudemaß: Richtung nach außen (Welt), damit der Text außerhalb steht */
  outward?: Point
  groupId?: string
}

export type SketchItem = LineStroke | TextStroke

export type ProjectMeta = {
  auftrag: string
  datum: string
}

export type SnapSettings = {
  toGrid: boolean
  toPoints: boolean
  gridMeters: number
}

export type Viewport = {
  offsetX: number
  offsetY: number
  /** screen pixels per world meter */
  scale: number
}
