import type { NasDocument, NasFeature, Point } from '../../types'
import { styleForTypeName } from './hatchCatalog'

export const ANTRAG_TYPE = 'Antragsgebiet'

/**
 * Begleitdatei zum NAS-Abruf (*.info.json): Geschäftszeichen, Antragsgebiet usw.
 * Personenbezogene Felder (Name, E-Mail, Benutzer) werden bewusst nicht übernommen.
 * Liefert null, wenn die Datei keine solche Begleitdatei ist.
 */
export function parseNasInfoJson(text: string): NasFeature | null {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let j: any
  try {
    j = JSON.parse(text)
  } catch {
    return null
  }
  if (!j || typeof j !== 'object' || !('GESCHÄFTSZEICHEN' in j || 'ANTRAGSGEBIET' in j)) return null

  const ring: Point[] = (j.ANTRAGSGEBIET?.geometry?.coordinates?.[0] ?? [])
    .map((c: unknown[]) => ({ x: Number(c[0]), y: Number(c[1]) }))
    .filter((p: Point) => Number.isFinite(p.x) && Number.isFinite(p.y))
  if (ring.length < 3) throw new Error('info.json enthält kein lesbares Antragsgebiet.')

  const properties: Record<string, string> = {}
  const take = (key: string, src: unknown) => {
    if (src !== undefined && src !== null && String(src).trim()) properties[key] = String(src).trim()
  }
  take('geschaeftszeichen', j['GESCHÄFTSZEICHEN'])
  take('verwendungszweck', j.VERWENDUNGSZWECK)
  take('betroffeneFlurstuecke', j['BETR_FLURSTÜCKE'])
  take('abrufzeitpunkt', j.ABRUFZEITPUNKT)
  take('saum', j.SAUM !== undefined ? `${j.SAUM} m` : undefined)

  const st = styleForTypeName(ANTRAG_TYPE)
  return {
    id: 'antragsgebiet',
    typeName: ANTRAG_TYPE,
    kind: st.kind,
    label: properties.geschaeftszeichen,
    owners: [],
    isMarker: false,
    rings: [],
    holes: [],
    points: [],
    // als Linie: Umring ohne Füllung über der Karte
    lines: [[...ring, ring[0]]],
    properties,
    fill: st.fill,
    stroke: st.stroke,
    hatch: st.hatch,
    hatchColor: st.hatchColor,
    hatchSpacing: st.hatchSpacing,
    lineWidth: st.lineWidth,
  }
}

/** Antragsgebiet in die NAS einhängen (ersetzt ein vorhandenes) */
export function withAntrag(doc: NasDocument, antrag: NasFeature): NasDocument {
  return { ...doc, features: [...doc.features.filter((f) => f.typeName !== ANTRAG_TYPE), antrag] }
}

export function antragOf(doc: NasDocument | null): NasFeature | undefined {
  return doc?.features.find((f) => f.typeName === ANTRAG_TYPE)
}
