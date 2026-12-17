import assert from 'node:assert/strict'
import { readFileSync } from 'fs'
import { DOMParser } from 'linkedom'
;(globalThis as unknown as { DOMParser: typeof DOMParser }).DOMParser = DOMParser

const { parseNasXml } = await import('../src/lib/nas/parser.ts')

const sample = readFileSync('./scripts/sample.nas.xml', 'utf8')
const sdoc = parseNasXml(sample, 'sample.nas.xml')
console.log(
  'SAMPLE',
  sdoc.features.length,
  sdoc.people,
  sdoc.features.map((f) => ({
    t: f.typeName,
    k: f.kind,
    r: f.rings[0]?.length,
    p: f.points.length,
    o: f.owners,
    l: f.label,
  })),
)

// Snap: Vermessungspunkt im Radius schlägt einen näheren Gebäudeeckpunkt
const { snapPoint } = await import('../src/lib/snap.ts')
const { distToSegment } = await import('../src/lib/sketchHit.ts')
const vp = { offsetX: 0, offsetY: 0, scale: 10 } // Fangradius 16 px = 1,6 m
const snapped = snapPoint(
  { x: 0, y: 0 },
  { toGrid: false, toPoints: true, gridMeters: 1 },
  { survey: [{ x: 1, y: 0 }], other: [{ x: 0.2, y: 0 }] },
  vp,
)
assert.deepEqual(snapped.point, { x: 1, y: 0 }, 'Vermessungspunkt muss Vorrang haben')
assert.equal(distToSegment({ x: 5, y: 1 }, { x: 0, y: 0 }, { x: 10, y: 0 }), 1)
console.log('SNAP/ERASER OK')

// Gebäude: 4 Ecken → 4 Seiten + 4 Frontmaße, eine Gruppe; Gegenseiten-Probe
const { buildingItems, measureValue, oppositeSideCheck } = await import('../src/lib/building.ts')
let n = 0
const house = buildingItems(
  [{ x: 0, y: 0 }, { x: 12.5, y: 0 }, { x: 12.5, y: 8 }, { x: 0, y: 8 }],
  { color: '#dc2626', width: 2.5 },
  () => `id${n++}`,
)
assert.equal(house.filter((i) => i.type === 'line').length, 4)
const texts = house.filter((i) => i.type === 'text')
assert.deepEqual(texts.map((t) => t.type === 'text' && t.text), ['12,50 m', '8,00 m', '12,50 m', '8,00 m'])
assert.equal(new Set(house.map((i) => i.groupId)).size, 1)
// Unterkante eines Rechtecks gegen den Uhrzeigersinn: außen = Süden
assert.deepEqual(texts[0].type === 'text' && texts[0].outward, { x: 0, y: -1 })
assert.equal(measureValue('1.234,56 m'), 1234.56)
assert.equal(measureValue('12.34 m'), 12.34)
assert.equal(measureValue('ca.'), null)
const gid = house[0].groupId!
const edited = house.map((i) => (i.id === texts[2].id && i.type === 'text' ? { ...i, text: '12,46 m' } : i))
const probe = oppositeSideCheck(edited, gid)!
assert.ok(Math.abs(probe[0] - 0.04) < 1e-9 && probe[1] === 0)
// Eckpunkt verschieben: beide anliegenden Seiten gehen mit, Auto-Maße neu, Messwert bleibt
const { moveVertex, hitTestVertex } = await import('../src/lib/sketchHit.ts')
const ids = new Set(house.map((i) => i.id))
const measured = house.map((i) => (i.id === texts[0].id && i.type === 'text' ? { ...i, text: '12,48 m' } : i))
const v = hitTestVertex(measured, { x: 12.4, y: 0.1 }, 0.5)!
assert.deepEqual(v.vertex, { x: 12.5, y: 0 })
const moved = moveVertex(measured, ids, v.vertex, { x: 14, y: 0 })
const mLines = moved.filter((i) => i.type === 'line')
assert.equal(mLines.filter((l) => l.type === 'line' && (l.a.x === 14 || l.b.x === 14)).length, 2)
const mTexts = moved.filter((i) => i.type === 'text').map((t) => t.type === 'text' && t.text)
assert.equal(mTexts[0], '12,48 m') // von Hand eingetragen → bleibt
assert.equal(mTexts[1], '8,14 m') // automatisch → neu berechnet (Schräge 1,5 / 8)
console.log('GEBÄUDE OK')

// Projekt speichern → öffnen: Skizze, Gruppen, Ausrichtung und Karte bleiben erhalten
const { buildProjectPackage, parseProjectPackage } = await import('../src/lib/exportMeta.ts')
const vis = Object.fromEntries(['parcel', 'building', 'landuse', 'road', 'water', 'boundary', 'buildingPoint', 'surveyPoint', 'label', 'other'].map((k) => [k, true]))
const ext = { minX: -5, minY: -5, maxX: 20, maxY: 15 }
const pkg = buildProjectPackage({
  meta: { auftrag: 'Test 1', datum: '2026-12-16' },
  nas: sdoc,
  visibility: vis as never,
  items: house,
  viewport: { offsetX: 0, offsetY: 0, scale: 5 },
  extent: ext,
  extentMode: 'plotbox',
  extentLabel: 'Plotbox',
})
const back = parseProjectPackage(JSON.stringify(pkg))
assert.deepEqual(back.items, JSON.parse(JSON.stringify(house)))
assert.equal(back.meta.auftrag, 'Test 1')
assert.deepEqual(back.plotBox, ext)
assert.equal(back.nas!.features.length, sdoc.features.length)
assert.throws(() => parseProjectPackage('{"schema":"x"}'), /Keine GEOskizzen/)
console.log('PROJEKT-ROUNDTRIP OK')

// NAS-Begleitdatei (*.info.json): Antragsgebiet + Geschäftszeichen, keine Personendaten
const { parseNasInfoJson, withAntrag, antragOf } = await import('../src/lib/nas/antrag.ts')
const info = parseNasInfoJson(
  JSON.stringify({
    USERNAME: 'x',
    EMAIL: 'x@example.org',
    FIRSTNAME: 'Erika',
    GESCHÄFTSZEICHEN: '000-00-0000',
    VERWENDUNGSZWECK: 'GVR',
    BETR_FLURSTÜCKE: '000000-000-00001/0001',
    ABRUFZEITPUNKT: '2026-01-01 10:00:00',
    ANTRAGSGEBIET: { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[['0', '0'], ['10', '0'], ['10', '5'], ['0', '0']]] } },
  }),
)!
assert.equal(info.label, '000-00-0000')
assert.equal(info.lines[0].length, 5)
assert.deepEqual(info.lines[0][1], { x: 10, y: 0 })
assert.ok(!JSON.stringify(info).includes('example.org') && !JSON.stringify(info).includes('Erika'))
assert.equal(parseNasInfoJson('{"schema":"geoskizzen.project.v1"}'), null)
const withA = withAntrag(withAntrag(sdoc, info), info)
assert.equal(withA.features.filter((f) => f.typeName === 'Antragsgebiet').length, 1)
assert.equal(antragOf(withA)?.properties.verwendungszweck, 'GVR')
console.log('INFO.JSON OK')

// Optional echte NAS-Datei: npx tsx scripts/test-nas.mts pfad/zur/datei.xml
const realPath = process.argv[2]
if (!realPath) process.exit(0)
const real = readFileSync(realPath, 'utf8')
console.time('parse-real')
const rdoc = parseNasXml(real, 'GLL-NOM.xml')
console.timeEnd('parse-real')
const kinds = rdoc.features.reduce<Record<string, number>>((a, f) => {
  a[f.kind] = (a[f.kind] || 0) + 1
  return a
}, {})
console.log('REAL', {
  features: rdoc.features.length,
  people: rdoc.people.length,
  kinds,
  withOwners: rdoc.features.filter((f) => f.owners.length).length,
  pointsWithGeom: rdoc.features.filter((f) => f.kind === 'point' && f.points.length).length,
  landuse: rdoc.features.filter((f) => f.kind === 'landuse').map((f) => f.typeName),
  bounds: rdoc.bounds,
  crs: rdoc.crsHint,
  sampleOwner: rdoc.features.filter((f) => f.owners.length).slice(0, 3),
})

