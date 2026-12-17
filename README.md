# GEOskizzen (NAS)

Skizzen-App für die Gebäudeeinmessung im Kataster. ALKIS-NAS als Hintergrund, Zeichnen mit Stift auf dem iPad, am PC oder auf dem Smartphone. Läuft im Browser und lässt sich als App installieren (PWA, offline nutzbar).

## Starten

```bash
npm install
npm run dev     # http://127.0.0.1:3847
npm test        # Prüft NAS-Parser, Fangen, Gebäude, Projekt speichern/öffnen
npm run build   # fertige App in dist/
```

## So geht's

1. Die App startet mit **leerem Rasterpapier**. Optional: **NAS oder Projekt öffnen** (Karten-Symbol → Datei); „Karte entfernen“ führt zurück zum leeren Raster. Eine NAS-Datei (.xml) zeigt Flurstücke, Gebäude, Grenz-, Gebäude- und Vermessungspunkte. Eine gespeicherte Projektdatei (.json) öffnet Skizze und Karte zusammen. Die zur NAS gelieferte `.info.json` kann man zusammen mit der NAS auswählen (oder danach öffnen): Das ist optional. Mit info.json wird das Antragsgebiet orange umrandet, das Geschäftszeichen als Auftrag eingetragen, und im NAS-Panel (Datei) springt „Beauftragtes Flurstück ansehen“ dorthin. Name und E-Mail aus der Datei werden nicht übernommen.
2. **Gebäude (G)** – das Standard-Werkzeug: Ecken nacheinander setzen: aufsetzen, bei Bedarf zur Ecke rutschen, loslassen – die Ecke kommt dorthin, wo die Vorschau zeigt. Die erste Seite kann man auch als Strich ziehen. Ecken springen auf Vermessungspunkte (Vorrang), Eckpunkte oder das Raster. Zum Schließen auf den ersten Punkt tippen oder **Fertig**. Jede Seite bekommt automatisch ihr Frontmaß, außen am Gebäude.
3. **Bearbeiten:** Auswählen (V), Objekt antippen → oben erscheint die Eigenschaften-Leiste: Maß bzw. Hinweistext ändern (Enter oder woanders tippen speichert), Farbe, Löschen. Ziehen am Objekt verschiebt es; Ziehen an einem Eckpunkt (weißer Griff) verschiebt nur diese Ecke – anliegende Gebäudeseiten gehen mit, automatische Maße rechnen sich neu, eingetragene Messwerte bleiben.
4. **Probe:** Bei viereckigen Gebäuden vergleicht die App nach jeder Eingabe die gegenüberliegenden Seiten und zeigt die Differenz unten in der Statuszeile (✓ bis 3 cm, sonst ⚠ prüfen).
5. **Ergänzen:** Linie (L), Maß (M), Hinweis/Nutzung (T, z. B. „Wohnhaus“, „Garage“).
6. **Export:** PDF (A4 quer, mit Auftrag, Datum und Maßstab) und **Projekt speichern** (JSON, lässt sich wieder öffnen und maschinell auswerten).

Die Skizze wird laufend im Browser gesichert. Nach dem Neuladen ist alles wieder da. Wichtige Skizzen trotzdem als Projekt speichern: Wer die Browserdaten löscht, verliert die Sicherung.

## Bedienung

| Aktion | Stift / Maus | Tastatur |
| --- | --- | --- |
| Gebäude zeichnen | Ecken antippen, ersten Punkt oder „Fertig“ | G, Enter = fertig, ⌫ = letzte Ecke, Esc = abbrechen |
| Auswählen / verschieben / bearbeiten | antippen (Leiste oben), ziehen | V, Entf |
| Linie / Maß / Hinweis | ziehen / ziehen / tippen | L / M / T |
| Radierer | über Objekt fahren (löscht ganzes Gebäude bzw. Maß samt Text) | E |
| Schwenken / Zoomen | Finger, Mausrad | H, Leertaste gedrückt halten |
| Info / Eigentümer | Objekt antippen | I |
| Export-Ausschnitt | „Aktuelle Ansicht“ oder Plotbox aufziehen | B |
| Rückgängig / Wiederholen | Pfeile oben | Strg+Z / Strg+Y |

Mit dem Finger wird nur geschwenkt und gezoomt, gezeichnet wird nur mit Stift oder Maus. So entstehen keine Striche durch die aufgelegte Hand.

## Projektdatei (JSON)

`schema: geoskizzen.project.v1`, unter anderem:

- `project.auftrag`, `project.datum`
- `map.exportExtent` (Ansicht oder Plotbox), `map.crs`
- `nas.features[]` mit Typ, Label, Eigentümer, Eigenschaften, Geometrie
- `sketch.items[]` mit `role`: `building` (Gebäudeseite, gleiche `groupId` = ein Gebäude), `measure` (Maß), `note` (Hinweis), `sketch` (freie Linie)
