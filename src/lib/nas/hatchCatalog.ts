/** Kartensignaturen angelehnt an typische ALKIS-/Geograf-/Kiwi-Darstellung */

export type HatchPattern =
  | 'none'
  | 'solid'
  | 'diag'
  | 'diag-back'
  | 'cross'
  | 'horiz'
  | 'vert'
  | 'dots'

export type FeatureStyle = {
  kind:
    | 'parcel'
    | 'building'
    | 'landuse'
    | 'road'
    | 'water'
    | 'boundary'
    | 'buildingPoint'
    | 'surveyPoint'
    | 'label'
    | 'other'
  fill: string
  stroke: string
  hatch: HatchPattern
  hatchColor: string
  hatchSpacing: number
  lineWidth: number
  labelPriority: number
}

const PARCEL: FeatureStyle = {
  kind: 'parcel',
  fill: 'rgba(255,255,255,0.01)',
  stroke: '#1c1c1c',
  hatch: 'none',
  hatchColor: '#1c1c1c',
  hatchSpacing: 2.5,
  lineWidth: 1.4,
  labelPriority: 3,
}

const BUILDING: FeatureStyle = {
  kind: 'building',
  fill: '#d9a48a',
  stroke: '#3f2a22',
  hatch: 'solid',
  hatchColor: '#d9a48a',
  hatchSpacing: 2.5,
  lineWidth: 1.2,
  labelPriority: 4,
}

export function styleForTypeName(typeName: string): FeatureStyle {
  const t = typeName.replace(/^.*:/, '')

  if (/Flurstueck|Flurstück/i.test(t)) return PARCEL

  // Punkte vor Flächen-Gebäude (sonst matched „Gebaeudepunkt“ als Gebäude)
  if (/Grenzpunkt/i.test(t))
    return {
      kind: 'boundary',
      fill: '#111111',
      stroke: '#111111',
      hatch: 'none',
      hatchColor: '#111111',
      hatchSpacing: 2.5,
      lineWidth: 1.2,
      labelPriority: 8,
    }

  if (/Gebaeudepunkt|Bauwerkspunkt/i.test(t))
    return {
      kind: 'buildingPoint',
      fill: '#7a3410',
      stroke: '#7a3410',
      hatch: 'none',
      hatchColor: '#7a3410',
      hatchSpacing: 2.5,
      lineWidth: 1.2,
      labelPriority: 8,
    }

  if (/Aufnahmepunkt|Sicherungspunkt|Vermessungspunkt/i.test(t))
    return {
      kind: 'surveyPoint',
      fill: '#1d4ed8',
      stroke: '#1d4ed8',
      hatch: 'none',
      hatchColor: '#1d4ed8',
      hatchSpacing: 2.5,
      lineWidth: 1.2,
      labelPriority: 7,
    }

  if (/Gebaeude|Gebäude/i.test(t)) return BUILDING

  if (/Wohnbauflaeche|Wohnbaufläche/i.test(t))
    return {
      kind: 'landuse',
      fill: 'rgba(232, 140, 120, 0.18)',
      stroke: '#a14b3a',
      hatch: 'diag',
      hatchColor: '#c45c48',
      hatchSpacing: 2.5,
      lineWidth: 0.9,
      labelPriority: 2,
    }

  if (/IndustrieUndGewerbe|Halde|Bergbaubetrieb/i.test(t))
    return {
      kind: 'landuse',
      fill: 'rgba(90, 130, 180, 0.14)',
      stroke: '#3d5a80',
      hatch: 'diag-back',
      hatchColor: '#4a6fa5',
      hatchSpacing: 2.5,
      lineWidth: 0.9,
      labelPriority: 2,
    }

  if (/FlaecheGemischterNutzung|FlächeGemischterNutzung/i.test(t))
    return {
      kind: 'landuse',
      fill: 'rgba(180, 140, 90, 0.12)',
      stroke: '#7a5a30',
      hatch: 'cross',
      hatchColor: '#9a7040',
      hatchSpacing: 3,
      lineWidth: 0.9,
      labelPriority: 2,
    }

  if (/SportFreizeit|Erholung|Friedhof|Grünanlage/i.test(t))
    return {
      kind: 'landuse',
      fill: 'rgba(90, 160, 100, 0.12)',
      stroke: '#3d7a45',
      hatch: 'diag',
      hatchColor: '#4f9a58',
      hatchSpacing: 2.5,
      lineWidth: 0.9,
      labelPriority: 2,
    }

  if (/Fliessgewaesser|StehendesGewaesser|Meer|Hafen/i.test(t))
    return {
      kind: 'water',
      fill: 'rgba(120, 170, 210, 0.35)',
      stroke: '#2f6f9a',
      hatch: 'horiz',
      hatchColor: '#4a8ab5',
      hatchSpacing: 2,
      lineWidth: 1,
      labelPriority: 2,
    }

  if (/Strassenverkehr|Platz|Bahnverkehr/i.test(t))
    return {
      kind: 'road',
      fill: '#c8c8c8',
      stroke: '#666666',
      hatch: 'solid',
      hatchColor: '#c8c8c8',
      hatchSpacing: 2.5,
      lineWidth: 0.8,
      labelPriority: 1,
    }

  if (/^AX_Weg$|Fahrweg|Fußweg|Gehweg/i.test(t))
    return {
      kind: 'road',
      fill: '#d6d2c8',
      stroke: '#7a7568',
      hatch: 'solid',
      hatchColor: '#d6d2c8',
      hatchSpacing: 2.5,
      lineWidth: 0.8,
      labelPriority: 1,
    }

  if (/GeoreferenzierteGebaeudeadresse/i.test(t))
    return {
      kind: 'label',
      fill: '#111111',
      stroke: '#111111',
      hatch: 'none',
      hatchColor: '#111111',
      hatchSpacing: 2.5,
      lineWidth: 1,
      labelPriority: 7,
    }

  if (/^AP_PTO$|^AP_PPO$/i.test(t))
    return {
      kind: 'label',
      fill: '#111111',
      stroke: '#111111',
      hatch: 'none',
      hatchColor: '#111111',
      hatchSpacing: 2.5,
      lineWidth: 1,
      labelPriority: 6,
    }

  if (t === 'Antragsgebiet')
    return {
      kind: 'other',
      fill: 'none',
      stroke: '#c2410c',
      hatch: 'none',
      hatchColor: '#c2410c',
      hatchSpacing: 2.5,
      lineWidth: 2.5,
      labelPriority: 9,
    }

  if (/^AP_LPO$/i.test(t))
    return {
      kind: 'other',
      fill: '#111111',
      stroke: '#333333',
      hatch: 'none',
      hatchColor: '#333333',
      hatchSpacing: 2.5,
      lineWidth: 1.2,
      labelPriority: 1,
    }

  if (/Bauwerk|Einrichtung|Bauteil|BesondereGebaeudelinie|BesondereFlurstuecksgrenze/i.test(t))
    return {
      kind: 'other',
      fill: 'rgba(120,120,120,0.15)',
      stroke: '#555555',
      hatch: 'vert',
      hatchColor: '#777777',
      hatchSpacing: 2.5,
      lineWidth: 1,
      labelPriority: 1,
    }

  return {
    kind: 'other',
    fill: 'rgba(150,150,150,0.08)',
    stroke: '#888888',
    hatch: 'none',
    hatchColor: '#888888',
    hatchSpacing: 2.5,
    lineWidth: 1,
    labelPriority: 0,
  }
}

export function layerKindFromStyle(style: FeatureStyle): FeatureStyle['kind'] {
  return style.kind
}
