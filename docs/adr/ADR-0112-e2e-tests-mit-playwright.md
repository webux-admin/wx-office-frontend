# ADR-0112 — End-to-End-Tests mit Playwright gegen das echte Backend auf einer Wegwerf-Datenbank

- **Status:** Angenommen
- **Datum:** 2026-12-10
- **Verhältnis:** Ergänzt die Tests mit Vitest (Abschnitt 7 der `CLAUDE.md`), ersetzt sie nicht.
  Die Szenarien stehen in [e2e-testszenarien.md](../e2e-testszenarien.md).

## Kontext

Die Vitest-Suite prüft Komponenten in jsdom und fängt das Netz auf `fetch`-Ebene ab. Zwei Fehler,
die beim Aufbau dieser Tests im echten Browser auffielen, sieht sie grundsätzlich nicht:

- **Der erste Tastendruck in jede Maske und jeden Dialog ging verloren.** `useChangeTracker` und
  `Dialog` merkten eine Änderung in der Capture-Phase (`onInputCapture`). Der Zustand, den sie
  setzten, renderte im Microtask zwischen Capture- und Bubble-Listener eines echten
  Tastaturereignisses; React setzte das kontrollierte Feld zurück, bevor dessen `onChange` lief.
  jsdom löst die Ereignisse anders aus, darum blieben alle Komponententests grün.
- **Der Preis im Katalogdialog kam nie an.** `useResolvedPrice` rief
  `…/partners/{id}/prices/{productId}` auf; das Backend hatte den Pfad auf
  `…/partners/{id}/products/{productId}/price` umgestellt und antwortete `405`. Der gemockte
  `fetch` der Komponententests passte zum alten Pfad.

Beides fällt erst auf, wenn ein echter Browser gegen das echte Backend arbeitet. Gewünscht ist eine
Testart, die genau das tut, für die wichtigsten Abläufe — Anmeldung, Stammdaten, die Rechnung vom
Entwurf bis zur Zahlung, Rechte.

## Entscheidung

### 1. Playwright mit Chromium, als eigene Testart neben Vitest

`@playwright/test` als `devDependency`, Tests unter `e2e/` mit der Endung `.e2e.ts`, damit Vitest
sie nie aufnimmt. Gestartet mit `npm run e2e`, Bericht mit `npm run e2e:report`. Ein Browser,
Chromium; Gebietsschema `de-CH`, Zeitzone `Europe/Zurich`.

### 2. Das echte Backend auf einer Datenbank, die nur dieser Lauf kennt

`e2e/support/start-backend.mjs` startet einen PostgreSQL-17-Container auf `tmpfs`
(`wx-office-e2e-postgres`, Port von Docker gewählt), baut das Backend als `bootJar` in ein eigenes
Build-Verzeichnis (`-PwxBuildDir=build-e2e/build`, `--project-cache-dir=.gradle-e2e`) und startet es
auf Port 8083 mit Flyway gegen diese Datenbank — ohne Docker Compose, ohne Postausgang. Vite läuft
auf Port 5174 und leitet `/api` dorthin. Die Entwicklungsdatenbank und der Entwicklungsserver auf
8082/5173 werden nie berührt.

Beide Server startet Playwright selbst, **ausser es antwortet schon einer** auf dem Port
(`reuseExistingServer`): wer `npm run e2e:backend` offen lässt, spart Bau und Start bei jedem Lauf.
Den Container räumt der Teardown nur weg, wenn der Lauf ihn selbst gestartet hat (Marke
`e2e/.state/database-owner` mit dem Token des Laufs).

### 3. Jeder Lauf legt seine Welt über die API an

Das Setup-Projekt `seed.setup.ts` meldet sich als Superuser an und legt über die REST-API an: einen
**eigenen Mandanten** `E2E-<runId>` mit MWST-Pflicht und QR-IBAN, die Nummernkreise des Jahres, drei
Benutzer (Administrator, «Nur lesen», einer nur für die Anmeldetests), einen Kunden und ein Produkt
mit Preis. Die Sitzungen von Administrator und Leser speichert es als `storageState`. Die Szenarien
lesen diese Welt aus `e2e/.state/world.json`.

Jedes Szenario legt an, was es ändert, mit einem Namen, den kein anderes trägt (`unique`). Darum
hängt kein Szenario von einem anderen ab, und ein Lauf gegen ein weiterlaufendes Backend findet nie
Daten eines früheren Laufs.

### 4. Gewählt wird wie ein Mensch, geprüft wird, was das Backend rechnet

Locators über Rolle und Beschriftung, mit `exact`, weil jedes Feld mit Tooltip einen Knopf
«Hinweis zu …» trägt. Wo ein Fehler nur beim echten Tippen auftritt, tippt der Test Taste für Taste
(`pressSequentially`). Beträge vergleicht er so, wie die Maske sie zeigt — 1'250.00 CHF zu 8.1 %
ergibt 303.75 MWST —, und nimmt beide Apostrophe an, weil die ICU-Daten des Browsers `’` oder `'`
setzen. Belegnummern prüft er als Muster (`RE-\d{4}-\d{4}`), nie als feste Nummer.

### 5. Ein Worker als Vorgabe

Backend, Datenbank, Vite und Browser teilen sich eine Maschine. Mit zwei Workern wurde jede Antwort
langsamer statt der Lauf kürzer — eine Anmeldung dauerte am Server zwölf Sekunden, und drei
Szenarien liefen in ihre Zeitgrenze. Ein Worker braucht für das Anlegen und die fünfzehn
Szenarien anderthalb Minuten, unter derselben Last dreieinhalb, alle grün. Weil jedes Szenario seine eigenen Daten
anlegt, bleibt `--workers=2` auf einer grösseren Maschine sicher.

### 6. Nicht Teil von `npm run check`

`npm run check` bleibt schnell und braucht weder Docker noch Java. Die E2E-Dateien sind dort aber
**typgeprüft und gelintet**: `tsconfig.e2e.json` hängt als Referenz an `tsconfig.json`, und ESLint
liest `e2e/` mit. Wer eine Maske oder einen Ablauf ändert, den ein Szenario abdeckt, lässt
`npm run e2e` vor dem Commit laufen.

## Begründung

- Die beiden Fehler oben haben gezeigt, dass die Grenze zwischen Maske und Backend und das echte
  Ereignismodell des Browsers ungetestet waren. Nur ein echter Browser gegen ein echtes Backend
  deckt beides ab.
- Ein eigener Mandant je Lauf ist die Grenze, die die Anwendung ohnehin zieht (ADR-0003 im Backend):
  jede Eindeutigkeit gilt je Mandant. So sind Läufe voneinander getrennt, ohne die Datenbank
  zwischen Szenarien zu leeren.
- Daten über die API anzulegen statt über SQL hält die Tests an den Regeln des Backends — ein Test,
  der Zeilen direkt schreibt, kann einen Zustand erzeugen, den es nie geben dürfte.
- Playwright bringt Start der Server, Sitzungen als `storageState`, Setup-Projekte, Trace und
  Bildschirmfoto bei Fehlern mit; nichts davon muss selbst gebaut werden.

## Verworfene Alternativen

- **Gemocktes Backend (MSW oder `page.route`)**: schnell und ohne Docker, aber es hätte den
  `405` auf dem Preispfad nicht gezeigt — genau die Lücke, die die Vitest-Suite schon hat.
- **Gegen die Entwicklungsdatenbank**: zufällige Daten, Konflikte mit dem, was ein Entwickler gerade
  bearbeitet, und Testdaten, die dort liegen bleiben. Eine Wegwerf-Datenbank auf `tmpfs` kostet
  rund zwanzig Sekunden Start.
- **Testcontainers aus Node**: eine weitere Abhängigkeit für das, was zwei `docker`-Aufrufe tun.
- **Feste Ports für die Datenbank** (zuerst 55432): Windows reserviert wechselnde Portbereiche für
  Hyper-V, der Port war belegt. Docker wählt ihn jetzt selbst, das Skript liest ihn mit
  `docker port`.
- **`globalSetup` statt Setup-Projekt**: läuft ausserhalb des Testberichts, ohne Trace und ohne
  Bildschirmfoto, wenn das Anlegen scheitert. Das Setup-Projekt erscheint im Bericht wie ein Test.
- **Fixtures für die Welt**: ESLint weist das leere Muster `({}, use)` ab, und die React-Hooks-Regeln
  halten `use` für den React-Hook. Eine einfache Funktion `world()` tut dasselbe ohne Ausnahme in
  der Lint-Konfiguration.
- **Firefox und WebKit zusätzlich**: verdreifacht die Laufzeit auf einer schon ausgelasteten
  Maschine; die Anwendung zielt auf aktuelle Browser, und die gefundenen Fehler lagen nicht an der
  Engine.
- **E2E in `npm run check`**: macht jeden Check abhängig von Docker, Java und einem Gradle-Bau und
  verlängert ihn um Minuten.

## Konsequenzen

- Für `npm run e2e` braucht die Maschine Docker und Java 25; das Backend-Repository liegt unter
  `../../wx-office` (sonst `E2E_BACKEND_DIR`). Der erste Lauf baut das Backend.
- Ein Gradle-Bau des Backends für E2E läuft in eigenem Build- und Cache-Verzeichnis, aber nie
  gleichzeitig mit einem anderen Gradle-Lauf.
- `e2e/.state/` (Sitzungen, Welt, Backend-Log), `e2e/.results/` und `e2e/.report/` stehen unter
  `.gitignore`. Die gespeicherten Sitzungen gelten nur für die Wegwerf-Datenbank des Laufs.
- Die Passwörter der E2E-Benutzer stehen im Code. Sie gelten nur in dieser Datenbank, die mit dem
  Container verschwindet.
- Ein neues Szenario gehört zuerst in [e2e-testszenarien.md](../e2e-testszenarien.md), dann in den
  Code.
