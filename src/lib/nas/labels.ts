/** Menschenlesbare Bezeichnungen für typische ALKIS-Attribute */

const LABELS: Record<string, string> = {
  flurstueckskennzeichen: 'Flurstückskennzeichen',
  flurstuecksnummer: 'Flurstücksnummer',
  zaehler: 'Zähler',
  nenner: 'Nenner',
  amtlicheFlaeche: 'Amtliche Fläche (m²)',
  flurnummer: 'Flurnummer',
  zeitpunktDerEntstehung: 'Entstehung',
  eigentuemer: 'Eigentümer',
  nachnameOderFirma: 'Nachname / Firma',
  vorname: 'Vorname',
  geburtsdatum: 'Geburtsdatum',
  punktkennung: 'Punktkennung',
  abmarkung_Marke: 'Abmarkung',
  gebaeudefunktion: 'Gebäudefunktion',
  hausnummer: 'Hausnummer',
  lagebezeichnung: 'Lagebezeichnung',
  name: 'Name',
  buchungsblattkennzeichen: 'Buchungsblatt',
  laufendeNummer: 'Laufende Nummer',
  buchungsart: 'Buchungsart',
  art: 'Art',
  signaturnummer: 'Signaturnummer',
  skalierung: 'Skalierung',
  drehwinkel: 'Drehwinkel',
  geschaeftszeichen: 'Geschäftszeichen',
  verwendungszweck: 'Verwendungszweck',
  betroffeneFlurstuecke: 'Betroffene Flurstücke',
  abrufzeitpunkt: 'Abrufzeitpunkt',
  saum: 'Saum',
}

const TYPE_LABELS: Record<string, string> = {
  AX_Flurstueck: 'Flurstück',
  AX_Gebaeude: 'Gebäude',
  AX_Wohnbauflaeche: 'Wohnbaufläche',
  AX_IndustrieUndGewerbeflaeche: 'Industrie- / Gewerbefläche',
  AX_FlaecheGemischterNutzung: 'Gemischte Nutzung',
  AX_SportFreizeitUndErholungsflaeche: 'Sport / Freizeit / Erholung',
  AX_Strassenverkehr: 'Straßenverkehr',
  AX_Weg: 'Weg',
  AX_Fliessgewaesser: 'Fließgewässer',
  AX_Grenzpunkt: 'Grenzpunkt',
  AX_Gebaeudepunkt: 'Gebäudepunkt',
  AX_Bauwerkspunkt: 'Bauwerkspunkt',
  AX_Aufnahmepunkt: 'Aufnahmepunkt',
  AX_Sicherungspunkt: 'Sicherungspunkt',
  AX_SonstigerVermessungspunkt: 'Vermessungspunkt',
  AX_GeoreferenzierteGebaeudeadresse: 'Gebäudeadresse',
  AP_PTO: 'Textpräsentation',
  AP_PPO: 'Punktpräsentation',
  AP_LPO: 'Linienpräsentation',
}

export function labelForType(typeName: string): string {
  return TYPE_LABELS[typeName] || typeName.replace(/^AX_/, '').replace(/([a-z])([A-Z])/g, '$1 $2')
}

export function labelForProperty(key: string): string {
  return LABELS[key] || key.replace(/([a-z])([A-Z])/g, '$1 $2')
}

export function formatPropertyValue(key: string, value: string): string {
  if (key === 'amtlicheFlaeche' && !Number.isNaN(Number(value))) {
    return `${Number(value).toLocaleString('de-DE')} m²`
  }
  if (key === 'abmarkung_Marke') {
    const map: Record<string, string> = {
      '1000': 'Stein',
      '1100': 'Marke',
      '1200': 'Bolzen / Schraube',
      '1300': 'Rohr',
      '1400': 'Pfahl',
      '1500': 'sonstige Abmarkung',
      '9500': 'nicht abgemarkt',
    }
    return map[value] || value
  }
  return value
}

/** Reihenfolge wichtiger Felder in der Info-Ansicht */
export const PROPERTY_PRIORITY = [
  'flurstuecksnummer',
  'flurstueckskennzeichen',
  'eigentuemer',
  'amtlicheFlaeche',
  'flurnummer',
  'punktkennung',
  'abmarkung_Marke',
  'hausnummer',
  'lagebezeichnung',
  'gebaeudefunktion',
  'zaehler',
  'nenner',
  'zeitpunktDerEntstehung',
  'name',
  'art',
]
