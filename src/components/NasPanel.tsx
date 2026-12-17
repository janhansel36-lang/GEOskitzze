import {
  Building2,
  Droplets,
  Eye,
  EyeOff,
  FileUp,
  Focus,
  Info,
  LandPlot,
  MapPinned,
  Route,
  Shapes,
  Square,
  Triangle,
  Type,
} from 'lucide-react'
import { Fragment, useEffect, useState } from 'react'
import type { NasDocument, NasFeature, NasFeatureKind, NasLayerVisibility } from '../types'
import { summarizeNas } from '../lib/nas/parser'
import { antragOf } from '../lib/nas/antrag'
import {
  formatPropertyValue,
  labelForProperty,
  labelForType,
  PROPERTY_PRIORITY,
} from '../lib/nas/labels'
import { IconButton } from './IconButton'

const KIND_META: Record<
  NasFeatureKind,
  { label: string; icon: typeof LandPlot; color: string; group: 'points' | 'map' }
> = {
  boundary: { label: 'Grenzpunkte', icon: MapPinned, color: '#111111', group: 'points' },
  buildingPoint: { label: 'Gebäudepunkte', icon: Square, color: '#7a3410', group: 'points' },
  surveyPoint: { label: 'Vermessungspunkte', icon: Triangle, color: '#1d4ed8', group: 'points' },
  parcel: { label: 'Flurstücke', icon: LandPlot, color: '#1c1c1c', group: 'map' },
  building: { label: 'Gebäude', icon: Building2, color: '#d9a48a', group: 'map' },
  landuse: { label: 'Nutzung / Schraffur', icon: Shapes, color: '#c45c48', group: 'map' },
  road: { label: 'Verkehr / Wege', icon: Route, color: '#888888', group: 'map' },
  water: { label: 'Gewässer', icon: Droplets, color: '#4a8ab5', group: 'map' },
  label: { label: 'Hausnr. / Beschriftung', icon: Type, color: '#444444', group: 'map' },
  other: { label: 'Sonstige', icon: Shapes, color: '#777777', group: 'map' },
}

const POINT_KINDS: NasFeatureKind[] = ['boundary', 'buildingPoint', 'surveyPoint']
const MAP_KINDS: NasFeatureKind[] = [
  'parcel',
  'building',
  'landuse',
  'road',
  'water',
  'label',
  'other',
]

function sortedProperties(feature: NasFeature): Array<[string, string]> {
  const entries = Object.entries(feature.properties).filter(([k]) => !k.startsWith('xlink:'))
  entries.sort(([a], [b]) => {
    const ia = PROPERTY_PRIORITY.indexOf(a)
    const ib = PROPERTY_PRIORITY.indexOf(b)
    if (ia === -1 && ib === -1) return a.localeCompare(b, 'de')
    if (ia === -1) return 1
    if (ib === -1) return -1
    return ia - ib
  })
  return entries
}

type Tab = 'info' | 'layers' | 'file'

type Props = {
  nas: NasDocument | null
  visibility: NasLayerVisibility
  selected: NasFeature | null
  scaleDenominator: number
  busy: boolean
  error: string | null
  onClose: () => void
  onImportFiles: (files: File[]) => void
  onClearNas: () => void
  onVisibilityChange: (next: NasLayerVisibility) => void
  onFit: () => void
  onFitAntrag: () => void
  onScaleDenominator: (n: number) => void
  onApplyScale: () => void
  onClearSelection: () => void
}

export function NasPanel({
  nas,
  visibility,
  selected,
  scaleDenominator,
  busy,
  error,
  onClose,
  onImportFiles,
  onClearNas,
  onVisibilityChange,
  onFit,
  onFitAntrag,
  onScaleDenominator,
  onApplyScale,
  onClearSelection,
}: Props) {
  const counts = nas ? summarizeNas(nas) : null
  const antrag = antragOf(nas)
  const [tab, setTab] = useState<Tab>(selected ? 'info' : nas ? 'layers' : 'file')
  const pointTotal =
    (counts?.boundary ?? 0) + (counts?.buildingPoint ?? 0) + (counts?.surveyPoint ?? 0)

  useEffect(() => {
    if (selected) setTab('info')
  }, [selected])

  function renderLayerRow(kind: NasFeatureKind) {
    const meta = KIND_META[kind]
    const Icon = meta.icon
    const count = counts?.[kind] ?? 0
    if (!count) return null
    return (
      <li
        key={kind}
        className="flex items-center justify-between rounded-md px-2 py-1.5 hover:bg-[var(--bg-panel)]"
      >
        <div className="flex items-center gap-2 text-sm">
          <Icon size={15} style={{ color: meta.color }} />
          <span>{meta.label}</span>
          <span className="font-mono text-[11px] text-[var(--text-muted)]">{count}</span>
        </div>
        <button
          type="button"
          aria-label={`${meta.label} ${visibility[kind] ? 'ausblenden' : 'einblenden'}`}
          className="rounded-md p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text)]"
          onClick={() => onVisibilityChange({ ...visibility, [kind]: !visibility[kind] })}
        >
          {visibility[kind] ? <Eye size={15} /> : <EyeOff size={15} />}
        </button>
      </li>
    )
  }

  return (
    <aside className="panel-enter flex h-full w-full max-w-[320px] flex-col border-l border-[var(--border)] bg-[var(--bg-elevated)]">
      <div className="flex items-center justify-between border-b border-[var(--border)] px-3 py-2">
        <h2 className="text-sm font-semibold text-[var(--text)]">NAS</h2>
        <button
          type="button"
          className="rounded-md px-2 py-1 text-xs text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
          onClick={onClose}
        >
          Schließen
        </button>
      </div>

      <div className="flex border-b border-[var(--border)] text-xs">
        {(
          [
            ['info', 'Info'],
            ['layers', 'Layer'],
            ['file', 'Datei'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={[
              'flex-1 px-2 py-2 font-medium',
              tab === id
                ? 'border-b-2 border-[var(--accent)] text-[var(--accent)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text)]',
            ].join(' ')}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto px-3 py-3">
        {tab === 'info' && (
          <section className="space-y-2">
            {!selected && (
              <p className="text-sm leading-relaxed text-[var(--text-muted)]">
                Info-Werkzeug (I) wählen und Grenzpunkt, Gebäudepunkt oder Flurstück antippen.
              </p>
            )}
            {selected && (
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-base font-semibold text-[var(--text)]">
                      {selected.label || labelForType(selected.typeName)}
                    </div>
                    <div className="text-xs text-[var(--text-muted)]">
                      {labelForType(selected.typeName)}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="text-xs text-[var(--text-muted)] hover:text-[var(--text)]"
                    onClick={onClearSelection}
                  >
                    ×
                  </button>
                </div>

                {selected.owners.length > 0 && (
                  <div className="rounded-md bg-[var(--accent-soft)] px-3 py-2">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                      Eigentümer
                    </div>
                    <ul className="mt-1 space-y-0.5">
                      {selected.owners.map((name) => (
                        <li key={name} className="text-sm font-medium">
                          {name}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <dl className="space-y-2 text-sm">
                  {sortedProperties(selected).map(([k, v]) => (
                    <div key={k} className="border-b border-[var(--border)]/50 pb-1.5">
                      <dt className="text-[11px] text-[var(--text-muted)]">{labelForProperty(k)}</dt>
                      <dd className="break-words font-mono text-[13px]">{formatPropertyValue(k, v)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </section>
        )}

        {tab === 'layers' && nas && (
          <>
            <section className="space-y-1">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
                  <Info size={11} /> Vermessungspunkte
                </h3>
                <span className="font-mono text-[11px] text-[var(--text-muted)]">{pointTotal}</span>
              </div>
              <ul className="space-y-0.5">{POINT_KINDS.map(renderLayerRow)}</ul>
              {pointTotal === 0 && (
                <p className="text-xs text-[var(--text-muted)]">Keine Punkte in dieser NAS.</p>
              )}
            </section>

            <section className="space-y-1">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Karte
              </h3>
              <ul className="space-y-0.5">{MAP_KINDS.map(renderLayerRow)}</ul>
            </section>

            <section className="space-y-2 border-t border-[var(--border)] pt-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Maßstab
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {[500, 1000, 2500, 5000].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => {
                      onScaleDenominator(n)
                      onApplyScale()
                    }}
                    className={[
                      'rounded-md px-2 py-1 text-xs font-medium',
                      scaleDenominator === n
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'bg-[var(--bg-panel)] text-[var(--text-muted)]',
                    ].join(' ')}
                  >
                    1:{n.toLocaleString('de-DE')}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-[var(--text-muted)]">1:</span>
                <input
                  type="number"
                  min={50}
                  max={100000}
                  value={scaleDenominator}
                  onChange={(e) => onScaleDenominator(Number(e.target.value) || 1000)}
                  className="w-24 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2 py-1 font-mono text-sm outline-none focus:border-[var(--accent)]"
                />
                <button
                  type="button"
                  onClick={onApplyScale}
                  className="rounded-md bg-[var(--accent)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-text)]"
                >
                  OK
                </button>
              </div>
            </section>
          </>
        )}

        {tab === 'layers' && !nas && (
          <p className="text-sm text-[var(--text-muted)]">Zuerst eine NAS-Datei laden (Tab Datei).</p>
        )}

        {tab === 'file' && (
          <section className="space-y-3">
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-panel)] px-3 py-5 text-sm font-medium hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]">
              <FileUp size={18} />
              NAS (+ info.json) oder Projekt öffnen
              <input
                type="file"
                multiple
                accept=".xml,.nas,.gml,.json,text/xml,application/xml,application/json"
                className="hidden"
                disabled={busy}
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? [])
                  if (files.length) {
                    onImportFiles(files)
                    setTab('layers')
                  }
                  e.currentTarget.value = ''
                }}
              />
            </label>
            {nas && (
              <button
                type="button"
                onClick={onClearNas}
                disabled={busy}
                className="w-full rounded-lg bg-[var(--bg-panel)] px-3 py-2 text-sm text-[var(--text-muted)] hover:text-[var(--text)]"
              >
                Karte entfernen (leeres Raster)
              </button>
            )}
            {busy && <p className="text-xs text-[var(--accent)]">NAS wird eingelesen…</p>}
            {error && (
              <p className="rounded-md border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-3 py-2 text-xs text-[var(--danger)]">
                {error}
              </p>
            )}
            {nas && (
              <div className="space-y-2 rounded-lg bg-[var(--bg-panel)] p-3 text-xs text-[var(--text-muted)]">
                <div className="truncate text-sm font-medium text-[var(--text)]">{nas.fileName}</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <span>Objekte: {nas.features.length}</span>
                  <span>CRS: {nas.crsHint || '—'}</span>
                  <span>Grenzpkt.: {counts?.boundary ?? 0}</span>
                  <span>Gebäudepkt.: {counts?.buildingPoint ?? 0}</span>
                  <span>Verm.pkt.: {counts?.surveyPoint ?? 0}</span>
                  <span>Schraffur: {counts?.landuse ?? 0}</span>
                </div>
                {antrag && (
                  <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 border-t border-[var(--border)] pt-2">
                    {Object.entries(antrag.properties).map(([k, v]) => (
                      <Fragment key={k}>
                        <dt>{labelForProperty(k)}</dt>
                        <dd className="truncate text-[var(--text)]">{v}</dd>
                      </Fragment>
                    ))}
                  </dl>
                )}
                <div className="flex items-center gap-2 pt-1">
                  <IconButton label="Einpassen" onClick={onFit}>
                    <Focus size={16} />
                  </IconButton>
                  <span>Ansicht einpassen</span>
                </div>
                {antrag && (
                  <div className="flex items-center gap-2">
                    <IconButton label="Beauftragtes Flurstück ansehen" onClick={onFitAntrag}>
                      <LandPlot size={16} />
                    </IconButton>
                    <span>Beauftragtes Flurstück ansehen</span>
                  </div>
                )}
              </div>
            )}
          </section>
        )}
      </div>
    </aside>
  )
}
